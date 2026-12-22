import "server-only";
import type { AgentRef, RefusalReason, RefusedRequest } from "@/lib/agents";
import { callChatApi } from "./chat-api";
import { config } from "./config";
import { getSessionState, type Member } from "./session";

export { DEFAULT_TIME_ZONE } from "@/lib/agents";
export type { RefusedRequest } from "@/lib/agents";

/** Quanto o disparo espera o Serviço de agentes aceitar o pedido antes de desistir e recusá-lo como `nao_recebido`. */
export const DISPATCH_TIMEOUT_MS = 3000;

/** Um item de `pedidos` da resposta do envio (`POST /v1/conversas/:id/mensagens`). */
export interface OpenedRequest {
  id: string;
  agente: AgentRef & { catalogo_id: string };
}

/** Pede o atendimento ao Serviço de agentes (`POST /v1/pedidos`): 202 é aceito, 429 é o limite e o resto não chegou. */
async function dispatch(request: OpenedRequest, member: Member, texto: string, fuso: string): Promise<RefusalReason | null> {
  try {
    const response = await fetch(`${config.AGENTS_URL}/v1/pedidos`, {
      method: "POST",
      cache: "no-store",
      signal: AbortSignal.timeout(DISPATCH_TIMEOUT_MS),
      headers: { Authorization: `Bearer ${config.SERVICE_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        id: request.id,
        agente: request.agente.catalogo_id,
        texto,
        solicitante: { id: member.id, nome: member.nome, administrador: member.administrador, permissao_dados: member.permissao_dados },
        fuso,
      }),
    });
    if (response.status === 202) return null;
    return response.status === 429 ? "limite" : "nao_recebido";
  } catch {
    // Falha de rede ou tempo esgotado.
    return "nao_recebido";
  }
}

/**
 * Recusa o pedido na API do chat, com a sessão de quem pediu. O pedido já fechado por outro caminho (`pedido_encerrado`)
 * não vira aviso; qualquer outra falha da recusa vira, porque o agente de fato não vai responder.
 */
async function refuse(request: OpenedRequest, motivo: RefusalReason): Promise<RefusedRequest | null> {
  const result = await callChatApi(`/v1/pedidos/${encodeURIComponent(request.id)}/recusa`, { method: "POST", body: { motivo } });
  if (result.kind === "error" && result.code === "pedido_encerrado") return null;
  const { id, nome, usuario } = request.agente;
  return { id: request.id, agente: { id, nome, usuario }, motivo };
}

/**
 * Dispara ao Serviço de agentes, em paralelo, um pedido por item que o envio abriu, com o membro da sessão e o fuso, e
 * recusa na API do chat os que não foram aceitos. Devolve os recusados, que viram o aviso ao lado da mensagem. Sem
 * membro na sessão, recusa todos como `nao_recebido` sem disparar.
 */
export async function dispatchRequests(
  pedidos: OpenedRequest[],
  { texto, fuso }: { texto: string; fuso: string },
): Promise<RefusedRequest[]> {
  const session = await getSessionState();
  const member = session.kind === "member" ? session.member : null;
  const refused = await Promise.all(
    pedidos.map(async (request) => {
      const motivo = member ? await dispatch(request, member, texto, fuso) : "nao_recebido";
      return motivo ? refuse(request, motivo) : null;
    }),
  );
  return refused.filter((item): item is RefusedRequest => item !== null);
}
