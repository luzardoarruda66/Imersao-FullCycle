"use client";

import { useSyncExternalStore } from "react";
import {
  NO_ACTIVITY,
  pruneResponding,
  replaceResponding,
  respondingText,
  startResponding,
  stopAgent,
  stopResponding,
  unconfirmResponding,
  type AgentActivityState,
  type RespondingAgent,
} from "@/lib/agent-activity";
import type { RealtimeClient } from "@/lib/realtime/realtime-client";

/**
 * Os pedidos a agentes abertos em todas as conversas, guardados na aba e alimentados pelos eventos enquanto a casca está
 * montada: o que chega entre a leitura da conversa no servidor e a abertura dela na tela não se perde.
 */
let state = NO_ACTIVITY;
/** As leituras já aplicadas: a página guardada pelo roteador volta com a mesma lista, que a essa altura está velha. */
let applied = new WeakSet<RespondingAgent[]>();
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** Toda mudança descarta antes o que venceu: é o que limita a memória, também sem nenhuma conversa aberta. */
function update(change: (current: AgentActivityState, now: number) => AgentActivityState) {
  const now = Date.now();
  const next = change(pruneResponding(state, now), now);
  if (next === state) return;
  state = next;
  listeners.forEach((listener) => listener());
}

export const pruneAgentActivity = () => update((current) => current);

/** Aplica uma leitura da conversa (`agentes_respondendo`), uma vez só. */
export function applyResponding(conversationId: string, reading: RespondingAgent[]) {
  if (applied.has(reading)) return pruneAgentActivity();
  applied.add(reading);
  update((current, now) => replaceResponding(current, conversationId, reading, now));
}

/** Acompanha os agentes de todas as conversas; devolve quem para de acompanhar e esquece tudo. */
export function trackAgentActivity(client: Pick<RealtimeClient, "subscribe" | "subscribeState" | "getState">) {
  const offResponding = client.subscribe("agente_respondendo", ({ dados: { conversa_id, pedido_id, agente, respondendo } }) =>
    update((current, now) =>
      respondendo ? startResponding(current, conversa_id, { pedido_id, agente }, now) : stopResponding(current, conversa_id, pedido_id, now),
    ),
  );
  const offMessages = client.subscribe("mensagem_criada", ({ dados: { conversa_id, mensagem } }) => {
    if (mensagem.autor.bot) update((current, now) => stopAgent(current, conversa_id, mensagem.autor.id, now));
  });
  // A cada conexão a casca relê a página (`RealtimeConnection`): essa leitura corrige o que se perdeu na queda.
  const offState = client.subscribeState(() => {
    if (client.getState() === "connected") update(unconfirmResponding);
  });
  return () => {
    offResponding();
    offMessages();
    offState();
    applied = new WeakSet();
    state = NO_ACTIVITY;
    listeners.forEach((listener) => listener());
  };
}

/** O aviso dos agentes que respondem na conversa, ou nulo. */
export function useRespondingText(conversationId: string): string | null {
  return useSyncExternalStore(
    subscribe,
    () => respondingText(state, conversationId),
    () => null,
  );
}
