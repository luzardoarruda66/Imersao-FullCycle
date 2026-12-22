import type { Presence } from "chat-events";
import type { RespondingAgent } from "@/lib/agent-activity";

/** O que a API do chat devolve das conversas (snapshot OpenAPI, tag `conversas`); só o que a tela usa. */
export type ConversationType = "canal_publico" | "canal_privado" | "direta";

export interface ConversationSummary {
  id: string;
  tipo: ConversationType;
  /** O nome do canal; na conversa direta, o nome da outra pessoa. */
  nome: string;
  /** Só na conversa direta: a outra pessoa. */
  pessoa_id?: string;
  emoji?: string | null;
  presenca?: Presence;
}

/** Um item da lista da lateral: a conversa com as contagens da pessoa. */
export interface ConversationListItem extends ConversationSummary {
  nao_lidas: number;
  mencoes: number;
}

export interface Participant {
  id: string;
  nome: string;
}

export interface ConversationDetail extends ConversationSummary {
  /** Só o canal privado traz os participantes. */
  participantes?: Participant[];
  /** Os pedidos a agentes abertos na conversa, do mais antigo ao mais novo; vazia quando nenhum responde. */
  agentes_respondendo: RespondingAgent[];
}

export interface ConversationList {
  canais_publicos: ConversationListItem[];
  canais_privados: ConversationListItem[];
  diretas: ConversationListItem[];
}

export interface MemberOption {
  id: string;
  nome: string;
}

/** O endereço de uma conversa. */
export const conversationPath = (id: string) => `/conversas/${id}`;
