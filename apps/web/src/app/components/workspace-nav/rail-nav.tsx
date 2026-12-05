"use client";

import { Bell, House, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { useSWRConfig } from "swr";
import { useUnreadNotifications } from "@/app/components/activity/use-unread-notifications";
import { CountBadge } from "@/app/components/ui/count-badge";
import { cn } from "@/app/utils/cn";
import { UNREAD_NOTIFICATIONS_URL, unreadSuffix, type UnreadNotifications } from "@/lib/notifications";
import { getRealtimeClient } from "@/lib/realtime/realtime";

function RailLink({ href, icon: Icon, label, active, unread = 0 }: { href: string; icon: LucideIcon; label: string; active: boolean; unread?: number }) {
  return (
    <li className="w-full">
      <Link href={href} aria-current={active ? "page" : undefined} className="group relative flex w-full flex-col items-center gap-1 py-1">
        <span
          className={cn(
            "flex size-9 items-center justify-center rounded-card transition-colors duration-100",
            active ? "bg-sidebar-field text-sidebar-fg-strong" : "text-sidebar-fg group-hover:bg-sidebar-field",
          )}
        >
          <Icon size={20} aria-hidden />
        </span>
        <span className="text-caption font-bold text-sidebar-fg">
          {label}
          {/* No texto, e não em `aria-label`, que contrariaria o que se vê (WCAG 2.5.3). */}
          <span className="sr-only">{unreadSuffix(unread)}</span>
        </span>
        {/* Depois do rótulo no documento, sobre o canto do quadro na tela: o texto visível segue a ordem do nome acessível. */}
        {unread > 0 && (
          <span className="absolute top-0 left-1/2 ml-1.5 rounded-pill ring-2 ring-chrome">
            <CountBadge count={unread} />
          </span>
        )}
      </Link>
    </li>
  );
}

/** As seções do trilho: Início (as conversas e o resto) e Atividade, com as notificações não lidas. */
export function RailNav() {
  const activity = usePathname() === "/atividade";
  const unread = useUnreadNotifications();
  const { mutate } = useSWRConfig();
  // O trilho está sempre na tela: é aqui que o total e as abas acompanham o tempo real, sem pedir de novo.
  useEffect(() => {
    const client = getRealtimeClient();
    const apply = (event: { dados: { nao_lidas: UnreadNotifications } }) =>
      void mutate(UNREAD_NOTIFICATIONS_URL, event.dados.nao_lidas, { revalidate: false });
    const offs = (["notificacao_criada", "notificacao_atualizada", "notificacao_removida", "notificacoes_lidas"] as const).map((type) =>
      client.subscribe(type, apply),
    );
    return () => offs.forEach((off) => off());
  }, [mutate]);
  return (
    <ul className="flex w-full flex-col gap-2 pt-4">
      <RailLink href="/" icon={House} label="Início" active={!activity} />
      <RailLink href="/atividade" icon={Bell} label="Atividade" active={activity} unread={unread?.todas} />
    </ul>
  );
}
