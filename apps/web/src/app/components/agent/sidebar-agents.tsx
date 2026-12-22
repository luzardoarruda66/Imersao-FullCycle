"use client";

import { usePathname } from "next/navigation";
import { useState } from "react";
import { SidebarAction } from "@/app/components/workspace-nav/sidebar-action";
import { SIDEBAR_ROW, SidebarSection } from "@/app/components/workspace-nav/sidebar-section";
import { cn } from "@/app/utils/cn";
import { sidebarAction, type AgentList } from "@/lib/agents";
import { AgentAvatar } from "./agent-avatar";
import { useAgentList } from "./agent-list";
import { AgentsDialog } from "./agents-dialog";

/**
 * Seção "Agentes" da lateral: os agentes conectados e o `SidebarAction` nos quatro estados, que abre o diálogo
 * "Agentes". Sem a lista ("Lista indisponível"), mostra só a ação, com o papel da sessão.
 */
export function SidebarAgents({ initial, memberId, sessionAdmin }: { initial: AgentList | null; memberId: string; sessionAdmin: boolean }) {
  const list = useAgentList(initial);
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [lastPath, setLastPath] = useState(pathname);
  // Abrir o Perfil ou a conversa direta de um administrador fecha o diálogo.
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setOpen(false);
  }

  const connected = list?.agentes.filter((agent) => agent.conectado) ?? [];
  const disconnected = list ? list.agentes.length - connected.length : 0;

  return (
    <>
      <SidebarSection title="Agentes">
        {connected.map((agent) => (
          <li key={agent.id} className={cn(SIDEBAR_ROW, "text-sidebar-fg")}>
            <AgentAvatar size="xs" surface="field" />
            <span className="truncate">{agent.nome}</span>
          </li>
        ))}
        <li>
          <SidebarAction mode={sidebarAction(list, memberId, sessionAdmin)} count={disconnected} opensDialog onClick={() => setOpen(true)} />
        </li>
      </SidebarSection>
      <AgentsDialog open={open} onOpenChange={setOpen} memberId={memberId} sessionAdmin={sessionAdmin} />
    </>
  );
}
