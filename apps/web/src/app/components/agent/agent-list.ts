"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect } from "react";
import useSWR from "swr";
import { AGENTS_KEY, applyAgentUpdate, type AgentList } from "@/lib/agents";
import { getRealtimeClient } from "@/lib/realtime/realtime";

/** A sessão não vale mais: o BFF já apagou o cookie; reler a casca leva a "Entrar" (LLD, seção 8). */
export class SessionEndedError extends Error {}

/** O `onError` do SWR da lista, o mesmo na lateral e no diálogo: com a sessão encerrada, relê a casca. */
export function useOnSessionEnded(): (failure: unknown) => void {
  const router = useRouter();
  return useCallback(
    (failure: unknown) => {
      if (failure instanceof SessionEndedError) router.refresh();
    },
    [router],
  );
}

/** A leitura da lista pelo BFF (`GET /api/agentes`). */
export async function fetchAgents(): Promise<AgentList> {
  const response = await fetch("/api/agentes");
  if (response.status === 401) throw new SessionEndedError();
  if (!response.ok) throw new Error("A leitura dos agentes falhou.");
  return (await response.json()) as AgentList;
}

/**
 * A lista de agentes no cache do SWR (chave `agentes`), para a lateral, que fica montada na casca inteira: nasce da
 * leitura do servidor, sem nova requisição na carga, e o `agente_atualizado` troca o estado do agente direto no cache.
 * Um agente que a lista não tem (o catálogo mudou) faz a lista ser relida.
 */
export function useAgentList(initial: AgentList | null): AgentList | null {
  const onError = useOnSessionEnded();
  const { data, mutate } = useSWR<AgentList | null>(AGENTS_KEY, fetchAgents, {
    fallbackData: initial,
    revalidateOnMount: false,
    revalidateIfStale: false,
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    shouldRetryOnError: false,
    onError,
  });
  useEffect(() => {
    // Uma lista nova do servidor (a casca foi relida) substitui a do cache.
    void mutate(initial, { revalidate: false });
  }, [initial, mutate]);
  useEffect(
    () =>
      getRealtimeClient().subscribe("agente_atualizado", (event) => {
        let reread = false;
        void mutate(
          (current) => {
            const next = current ? applyAgentUpdate(current, event.dados) : null;
            if (!next) {
              reread = true;
              return current;
            }
            return next;
          },
          { revalidate: false },
        ).then(() => {
          if (reread) void mutate();
        });
      }),
    [mutate],
  );
  return data ?? null;
}
