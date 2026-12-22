"use client";

import { CircleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { useCachedAgentList } from "@/app/components/agent/agent-list";
import { disconnectedNoticeText, type AgentRef } from "@/lib/agents";

/**
 * O aviso, abaixo da mensagem e só para quem enviou, de que um agente mencionado não está conectado (frame
 * "Conversa / Agente / Agente desconectado"). Os administradores vêm da lista de agentes do SWR, sem leitura própria;
 * não é gravado e some ao recarregar. É anunciado de forma educada: como no `TypingIndicator`, a região viva nasce
 * vazia e o texto entra depois, porque uma região que já nasce preenchida muitas vezes não é lida.
 */
export function AgentDisconnectedNotice({ agent, memberId }: { agent: AgentRef; memberId?: string }) {
  const list = useCachedAgentList();
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setShown(true), 0);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div role="status" aria-live="polite" aria-atomic className="pt-1 text-small text-danger-fg">
      {shown && (
        <p className="flex flex-wrap items-center gap-x-2">
          <CircleAlert size={16} aria-hidden className="shrink-0" />
          {disconnectedNoticeText(agent.nome, list, memberId)}
        </p>
      )}
    </div>
  );
}
