import type { eventDataSchemas, Presence } from "chat-events";
import type { z } from "zod";

/** Um agente do catálogo, como `GET /v1/agentes` o devolve; o `id` é o da linha do bot (o mesmo do `autor` e das menções). */
export interface Agent {
  id: string;
  nome: string;
  usuario: string;
  descricao: string;
  conectado: boolean;
}

/** Um agente citado por id, nome e @usuário, como em `agentes_desconectados` do envio. */
export type AgentRef = Pick<Agent, "id" | "nome" | "usuario">;

/** Um administrador do workspace, a quem quem não administra pede para conectar. */
export interface AgentAdmin {
  id: string;
  nome: string;
  usuario: string;
  cargo: string | null;
  presenca: Presence;
}

export interface AgentList {
  agentes: Agent[];
  administradores: AgentAdmin[];
}

/** O item de Agentes da lateral (component `SidebarAction`), que muda com o papel e com quantos estão conectados. */
export type SidebarAgentsAction = "connect" | "add" | "manage" | "view";

/** A chave da lista no cache do SWR: a lateral, o diálogo e (fatia 3) a lista de `@` leem a mesma. */
export const AGENTS_KEY = "agentes";

/** Os dados de `agente_atualizado`. */
export type AgentUpdate = z.infer<typeof eventDataSchemas.agente_atualizado>;

/** O papel na tela vem da lista, e não da sessão: muda junto quando ela é relida. */
export function isAdmin(list: AgentList, memberId: string): boolean {
  return list.administradores.some((admin) => admin.id === memberId);
}

/**
 * O estado do item de Agentes. Com a lista, o papel vem de `administradores`; sem ela ("Lista indisponível"), da sessão,
 * e o administrador vê "Gerenciar agentes".
 */
export function sidebarAction(list: AgentList | null, memberId: string, sessionAdmin: boolean): SidebarAgentsAction {
  if (!list) return sessionAdmin ? "manage" : "view";
  if (!isAdmin(list, memberId)) return "view";
  const connected = list.agentes.filter((agent) => agent.conectado).length;
  if (connected === 0) return "connect";
  return connected === list.agentes.length ? "manage" : "add";
}

/** Grava o estado novo do agente; o mesmo estado devolve a mesma lista, e um agente que a lista não tem devolve `null`. */
export function applyAgentUpdate(list: AgentList, update: AgentUpdate): AgentList | null {
  const current = list.agentes.find((agent) => agent.id === update.id);
  if (!current) return null;
  if (current.conectado === update.conectado && current.nome === update.nome && current.usuario === update.usuario) return list;
  return {
    ...list,
    agentes: list.agentes.map((agent) =>
      agent.id === update.id ? { ...agent, nome: update.nome, usuario: update.usuario, conectado: update.conectado } : agent,
    ),
  };
}

const OPERATION = "Fale com quem opera a instalação para conectar um agente.";
const orList = new Intl.ListFormat("pt-BR", { type: "disjunction" });

/**
 * O aviso ao lado da mensagem que mencionou um agente desconectado, só para quem enviou (LLD, "Agentes no cliente"):
 * pede aos administradores pelo nome, sem quem enviou; sem administrador no workspace, fala na operação; com quem
 * enviou como único administrador, ou sem a lista, diz só que o agente não está conectado, para não indicar ninguém errado.
 */
export function disconnectedNoticeText(agentName: string, list: AgentList | null | undefined, memberId: string | undefined): string {
  const first = `O ${agentName} não está conectado.`;
  if (!list) return first;
  if (list.administradores.length === 0) return `${first} ${OPERATION}`;
  const others = list.administradores.filter((admin) => admin.id !== memberId).map((admin) => admin.nome);
  return others.length === 0 ? first : `${first} Peça a ${orList.format(others)}.`;
}
