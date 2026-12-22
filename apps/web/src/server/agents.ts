import "server-only";
import { cache } from "react";
import type { Agent, AgentList } from "@/lib/agents";
import type { ApiResult } from "@/lib/chat-api-response";
import { callChatApi } from "./chat-api";

/** Os agentes do catálogo e os administradores, só com os campos da tela; a mesma chamada serve à casca na mesma requisição. */
export const getAgents = cache(async (): Promise<ApiResult<AgentList>> => {
  const result = await callChatApi<AgentList>("/v1/agentes");
  if (result.kind !== "ok") return result;
  return {
    ...result,
    data: {
      agentes: result.data.agentes.map(({ id, nome, usuario, descricao, conectado }) => ({ id, nome, usuario, descricao, conectado })),
      administradores: result.data.administradores.map(({ id, nome, usuario, cargo, presenca }) => ({ id, nome, usuario, cargo, presenca })),
    },
  };
});

/** Conecta ou desconecta um agente (só administrador; a API confere o papel a cada pedido). Devolve o agente no estado novo. */
export async function setAgentConnection(id: string, conectado: boolean): Promise<ApiResult<Agent>> {
  return callChatApi<Agent>(`/v1/agentes/${encodeURIComponent(id)}/conexao`, { method: "PUT", body: { conectado } });
}
