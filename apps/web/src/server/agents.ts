import "server-only";
import { cache } from "react";
import type { Agent, AgentAdmin, AgentList } from "@/lib/agents";
import type { ApiResult } from "@/lib/chat-api-response";
import { callChatApi } from "./chat-api";

/** Só os campos que a tela usa (a API pode trazer mais). */
const toAgent = ({ id, nome, usuario, descricao, conectado }: Agent): Agent => ({ id, nome, usuario, descricao, conectado });
const toAdmin = ({ id, nome, usuario, cargo, presenca }: AgentAdmin): AgentAdmin => ({ id, nome, usuario, cargo, presenca });

/** Os agentes do catálogo e os administradores, só com os campos da tela; a mesma chamada serve à casca na mesma requisição. */
export const getAgents = cache(async (): Promise<ApiResult<AgentList>> => {
  const result = await callChatApi<AgentList>("/v1/agentes");
  if (result.kind !== "ok") return result;
  return {
    ...result,
    data: {
      agentes: result.data.agentes.map(toAgent),
      administradores: result.data.administradores.map(toAdmin),
    },
  };
});

/** Conecta ou desconecta um agente (só administrador; a API confere o papel a cada pedido). Devolve o agente no estado novo. */
export async function setAgentConnection(id: string, conectado: boolean): Promise<ApiResult<Agent>> {
  const result = await callChatApi<Agent>(`/v1/agentes/${encodeURIComponent(id)}/conexao`, { method: "PUT", body: { conectado } });
  return result.kind === "ok" ? { ...result, data: toAgent(result.data) } : result;
}
