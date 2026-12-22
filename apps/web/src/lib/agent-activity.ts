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

/** `live`: o evento desta conexão disse que está aberto, e por ela chega também o fim; uma leitura sem ele é mais velha. */
type OpenRequests = Record<string, { agente: AgentRef; until: number; live: boolean }>;

export interface AgentActivityState {
  /** Os pedidos abertos de cada conversa, pelo `pedido_id`, com o fim da validade contada desde que o cliente soube dele. */
  open: Record<string, OpenRequests>;
  /** Os pedidos encerrados e até quando lembrar deles: um pedido encerrado não reabre, diga o que disser uma leitura atrasada. */
  closed: Record<string, number>;
}

export const NO_ACTIVITY: AgentActivityState = { open: {}, closed: {} };

/**
 * A leitura da conversa troca os pedidos dela. Ficam de fora os que já se encerraram, e continuam os abertos por evento
 * desta conexão, que ela não viu. O pedido que o cliente já conhecia mantém o prazo.
 */
export function replaceResponding(state: AgentActivityState, conversationId: string, items: RespondingAgent[], now: number): AgentActivityState {
  const current = state.open[conversationId] ?? {};
  const next: OpenRequests = {};
  for (const { pedido_id, agente } of items) {
    if (pedido_id in state.closed) continue;
    next[pedido_id] = current[pedido_id] ?? { agente, until: now + AGENT_REQUEST_VALIDITY_MS, live: false };
  }
  for (const [id, request] of Object.entries(current)) {
    if (request.live) next[id] ??= request;
  }
  if (Object.keys(next).length === 0 && Object.keys(current).length === 0) return state;
  return { ...state, open: { ...state.open, [conversationId]: next } };
}

/** O agente começou a responder um pedido; o mesmo pedido de novo, ou um já encerrado, devolve o mesmo estado. */
export function startResponding(state: AgentActivityState, conversationId: string, item: RespondingAgent, now: number): AgentActivityState {
  const known = state.open[conversationId]?.[item.pedido_id];
  if (known?.live || item.pedido_id in state.closed) return state;
  const entry = { agente: item.agente, until: known?.until ?? now + AGENT_REQUEST_VALIDITY_MS, live: true };
  return { ...state, open: { ...state.open, [conversationId]: { ...state.open[conversationId], [item.pedido_id]: entry } } };
}

/** Encerra os pedidos da conversa que passam no teste, e lembra deles; sem nenhum, devolve o mesmo estado. */
function close(state: AgentActivityState, conversationId: string, now: number, test: (request: OpenRequests[string]) => boolean): AgentActivityState {
  const entries = Object.entries(state.open[conversationId] ?? {});
  const ended = entries.filter(([, request]) => test(request));
  if (ended.length === 0) return state;
  const open = { ...state.open };
  if (ended.length === entries.length) delete open[conversationId];
  else open[conversationId] = Object.fromEntries(entries.filter(([, request]) => !test(request)));
  const closed = Object.fromEntries(ended.map(([id]) => [id, now + AGENT_REQUEST_VALIDITY_MS]));
  return { open, closed: { ...state.closed, ...closed } };
}

/** O pedido fechou. É lembrado mesmo sem estar na conversa: a leitura que o traz pode ainda estar a caminho. */
export function stopResponding(state: AgentActivityState, conversationId: string, pedidoId: string, now: number): AgentActivityState {
  const request = state.open[conversationId]?.[pedidoId];
  if (request) return close(state, conversationId, now, (other) => other === request);
  if (pedidoId in state.closed) return state;
  return { ...state, closed: { ...state.closed, [pedidoId]: now + AGENT_REQUEST_VALIDITY_MS } };
}

/** A mensagem do bot chegou: ela não diz qual pedido responde, então saem todos os daquele agente na conversa. */
export function stopAgent(state: AgentActivityState, conversationId: string, agentId: string, now: number): AgentActivityState {
  return close(state, conversationId, now, (request) => request.agente.id === agentId);
}

/** A conexão voltou: o fim dos pedidos de antes pode ter se perdido na queda, então a próxima leitura decide sobre eles. */
export function unconfirmResponding(state: AgentActivityState): AgentActivityState {
  const open = Object.entries(state.open).map(([conversationId, requests]) => [
    conversationId,
    Object.fromEntries(Object.entries(requests).map(([id, request]) => [id, { ...request, live: false }])),
  ]);
  return { ...state, open: Object.fromEntries(open) };
}

/** Encerra os pedidos que passaram da validade e esquece os encerrados há mais tempo que ela. */
export function pruneResponding(state: AgentActivityState, now: number): AgentActivityState {
  const remembered = Object.entries(state.closed).filter(([, until]) => now < until);
  const kept = remembered.length === Object.keys(state.closed).length ? state : { ...state, closed: Object.fromEntries(remembered) };
  return Object.keys(kept.open).reduce((next, conversationId) => close(next, conversationId, now, (request) => now >= request.until), kept);
}

/** O aviso da conversa: "Assistente está digitando…", "A e B estão digitando…" ou "Há N agentes digitando…". */
export function respondingText(state: AgentActivityState, conversationId: string): string | null {
  const names = [...new Map(Object.values(state.open[conversationId] ?? {}).map(({ agente }) => [agente.id, agente.nome])).values()];
  if (names.length === 0) return null;
  if (names.length === 1) return `${names[0]} está digitando…`;
  if (names.length === 2) return `${names[0]} e ${names[1]} estão digitando…`;
  return `Há ${names.length} agentes digitando…`;
}
