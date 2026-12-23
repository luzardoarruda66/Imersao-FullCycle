"use client";

import { AgentNoticeRegion } from "@/app/components/agent/agent-notice-region";
import type { AgentRef, RefusalReason } from "@/lib/agents";

const TEXTS: Record<RefusalReason, (agent: AgentRef) => string> = {
  nao_recebido: (agent) => `O ${agent.nome} não recebeu o pedido. Mencione de novo.`,
  limite: () => "Muitos pedidos em pouco tempo. Tente de novo em um minuto.",
};

/**
 * O erro, abaixo da mensagem e só para quem enviou, de um pedido que o BFF recusou (frames "Erro do agente: não
 * recebeu" e "Erro do agente: limite de pedidos"). Não é gravado e some ao recarregar.
 */
export function AgentRequestError({ tipo, agent }: { tipo: RefusalReason; agent: AgentRef }) {
  return <AgentNoticeRegion>{TEXTS[tipo](agent)}</AgentNoticeRegion>;
}
