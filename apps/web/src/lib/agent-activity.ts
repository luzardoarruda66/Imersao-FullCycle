import type { AgentRef } from "@/lib/agents";

/**
 * A `validade do identificador de pedido` (LLD, "Valores e configuração"), copiada da API do chat: sem o fim do pedido,
 * o indicador some sozinho neste prazo.
 */
export const AGENT_REQUEST_VALIDITY_MS = 120_000;

/** Um pedido aberto na conversa e o agente que o atende, como em `agentes_respondendo` da leitura da conversa. */
export interface RespondingAgent {
  pedido_id: string;
  agente: AgentRef;
}

type OpenRequests = Record<string, { agente: AgentRef; until: number }>;

/** Os pedidos abertos de cada conversa, pelo `pedido_id`, com o fim da validade contada desde que o cliente soube dele. */
export type AgentActivityState = Record<string, OpenRequests>;

/** A leitura da conversa troca os pedidos dela; o pedido que o cliente já conhecia mantém o prazo. */
export function replaceResponding(state: AgentActivityState, conversationId: string, items: RespondingAgent[], now: number): AgentActivityState {
  const current = state[conversationId] ?? {};
  if (items.length === 0 && Object.keys(current).length === 0) return state;
  const next: OpenRequests = {};
  for (const { pedido_id, agente } of items) {
    next[pedido_id] = { agente, until: current[pedido_id]?.until ?? now + AGENT_REQUEST_VALIDITY_MS };
  }
  return { ...state, [conversationId]: next };
}

/** O agente começou a responder um pedido; o mesmo pedido de novo devolve o mesmo estado. */
export function startResponding(state: AgentActivityState, conversationId: string, item: RespondingAgent, now: number): AgentActivityState {
  if (state[conversationId]?.[item.pedido_id]) return state;
  const entry = { agente: item.agente, until: now + AGENT_REQUEST_VALIDITY_MS };
  return { ...state, [conversationId]: { ...state[conversationId], [item.pedido_id]: entry } };
}

/** Deixa na conversa só os pedidos que passam no teste; sem mudança, devolve o mesmo estado. */
function keep(state: AgentActivityState, conversationId: string, test: (id: string, request: OpenRequests[string]) => boolean): AgentActivityState {
  const entries = Object.entries(state[conversationId] ?? {});
  const kept = entries.filter(([id, request]) => test(id, request));
  return kept.length === entries.length ? state : { ...state, [conversationId]: Object.fromEntries(kept) };
}

/** O pedido fechou. */
export function stopResponding(state: AgentActivityState, conversationId: string, pedidoId: string): AgentActivityState {
  return keep(state, conversationId, (id) => id !== pedidoId);
}

/** A mensagem do bot chegou: ela não diz qual pedido responde, então saem todos os daquele agente na conversa. */
export function stopAgent(state: AgentActivityState, conversationId: string, agentId: string): AgentActivityState {
  return keep(state, conversationId, (_, request) => request.agente.id !== agentId);
}

/** Descarta os pedidos que passaram da validade. */
export function pruneResponding(state: AgentActivityState, now: number): AgentActivityState {
  return Object.keys(state).reduce((next, conversationId) => keep(next, conversationId, (_, request) => now < request.until), state);
}

/** O aviso da conversa: "Assistente está digitando…", "A e B estão digitando…" ou "Há N agentes digitando…". */
export function respondingText(state: AgentActivityState, conversationId: string): string | null {
  const names = [...new Map(Object.values(state[conversationId] ?? {}).map(({ agente }) => [agente.id, agente.nome])).values()];
  if (names.length === 0) return null;
  if (names.length === 1) return `${names[0]} está digitando…`;
  if (names.length === 2) return `${names[0]} e ${names[1]} estão digitando…`;
  return `Há ${names.length} agentes digitando…`;
}
