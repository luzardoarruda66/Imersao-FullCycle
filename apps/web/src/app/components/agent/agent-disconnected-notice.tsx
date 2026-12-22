"use client";

import { AgentNoticeRegion } from "@/app/components/agent/agent-notice-region";
import { useCachedAgentList } from "@/app/components/agent/agent-list";
import { disconnectedNoticeText, type AgentRef } from "@/lib/agents";

/**
 * O aviso, abaixo da mensagem e só para quem enviou, de que um agente mencionado não está conectado (frame
 * "Conversa / Agente / Agente desconectado"). Os administradores vêm da lista de agentes do SWR, sem leitura própria;
 * não é gravado e some ao recarregar.
 */
export function AgentDisconnectedNotice({ agent, memberId }: { agent: AgentRef; memberId?: string }) {
  const list = useCachedAgentList();
  return <AgentNoticeRegion>{disconnectedNoticeText(agent.nome, list, memberId)}</AgentNoticeRegion>;
}
