"use client";

import { CircleAlert } from "lucide-react";
import { useCachedAgentList } from "@/app/components/agent/agent-list";
import { disconnectedNoticeText, type AgentRef } from "@/lib/agents";

/**
 * O aviso, abaixo da mensagem e só para quem enviou, de que um agente mencionado não está conectado (frame
 * "Conversa / Agente / Agente desconectado"). Os administradores vêm da lista de agentes do SWR, sem leitura própria;
 * não é gravado e some ao recarregar. É anunciado de forma educada.
 */
export function AgentDisconnectedNotice({ agent, memberId }: { agent: AgentRef; memberId?: string }) {
  const list = useCachedAgentList();
  return (
    <p role="status" className="flex flex-wrap items-center gap-x-2 pt-1 text-small text-danger-fg">
      <CircleAlert size={16} aria-hidden className="shrink-0" />
      {disconnectedNoticeText(agent.nome, list, memberId)}
    </p>
  );
}
