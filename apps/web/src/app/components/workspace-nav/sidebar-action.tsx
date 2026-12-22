import { Bot, Plug, Plus, Settings2, type LucideIcon } from "lucide-react";
import { CountBadge } from "@/app/components/ui/count-badge";
import { cn } from "@/app/utils/cn";
import { SIDEBAR_ROW } from "./sidebar-section";

export type SidebarActionMode = "add_channel" | "new_dm" | "connect" | "add" | "manage" | "view";

const MODES: Record<SidebarActionMode, { label: string; icon: LucideIcon }> = {
  add_channel: { label: "Adicionar canal", icon: Plus },
  new_dm: { label: "Nova conversa", icon: Plus },
  connect: { label: "Conectar agentes", icon: Plug },
  add: { label: "Adicionar agente", icon: Plus },
  manage: { label: "Gerenciar agentes", icon: Settings2 },
  view: { label: "Ver agentes", icon: Bot },
};

/**
 * Ação da lateral (component `SidebarAction`). O item de Agentes muda com o papel: `connect` (admin, nenhum conectado),
 * `add` (admin, parte conectada), `manage` (admin, todos conectados) e `view` (quem não administra). Em `connect`, o
 * selo conta os agentes desconectados, com o número por extenso para o leitor de tela.
 */
export function SidebarAction({
  mode,
  onClick,
  count = 0,
  opensDialog = false,
}: {
  mode: SidebarActionMode;
  onClick: () => void;
  count?: number;
  opensDialog?: boolean;
}) {
  const { label, icon: Icon } = MODES[mode];
  const strong = mode === "connect";
  return (
    <button
      type="button"
      onClick={onClick}
      aria-haspopup={opensDialog ? "dialog" : undefined}
      className={cn(SIDEBAR_ROW, "hover:bg-sidebar-hover", strong ? "font-black text-sidebar-fg-strong" : "text-sidebar-fg")}
    >
      <span
        aria-hidden
        className={cn("flex shrink-0 items-center justify-center rounded-control bg-sidebar-field", mode === "add_channel" ? "size-4" : "size-5")}
      >
        <Icon size={12} />
      </span>
      <span className="flex-1 truncate text-left">
        {label}
        {strong && count > 0 && <span className="sr-only">, {count === 1 ? "1 agente desconectado" : `${count} agentes desconectados`}</span>}
      </span>
      {strong && <CountBadge count={count} />}
    </button>
  );
}
