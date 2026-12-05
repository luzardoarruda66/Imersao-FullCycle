"use client";

import Link from "next/link";
import { markNotificationReadAction } from "@/app/actions/notifications";
import { Avatar } from "@/app/components/ui/avatar";
import { cn } from "@/app/utils/cn";
import { useMember } from "@/lib/live-profiles";
import { notificationPath, notificationTitle, type Notification } from "@/lib/notifications";
import { relativeTime } from "@/lib/relative-time";

/**
 * Component `NotificationItem`: a linha inteira leva à mensagem. Não lida tem fundo `highlight-bg`, título bold e
 * ponto `badge`, e o leitor de tela ouve "Não lida": a diferença não depende de cor.
 */
export function NotificationItem({ notification, now }: { notification: Notification; now: number }) {
  const { nome } = useMember(notification.autor.id, notification.autor.nome, notification.autor.emoji);
  const unread = !notification.lida;
  return (
    <li className="border-b border-border-subtle">
      <Link
        href={notificationPath(notification)}
        // A leitura não segura a navegação; se falhar, a notificação continua não lida.
        onClick={() => {
          if (unread) void markNotificationReadAction(notification.id);
        }}
        className={cn("flex items-start gap-3 px-5 py-3", unread ? "bg-highlight-bg" : "hover:bg-surface-subtle")}
      >
        <Avatar name={nome} />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="flex items-center gap-3">
            <span className={cn("min-w-0 flex-1 truncate text-body text-fg", unread && "font-bold")}>
              {unread && <span className="sr-only">Não lida: </span>}
              {notificationTitle(notification, nome)}
            </span>
            <time dateTime={notification.criada_em} className="shrink-0 text-caption text-fg-muted">
              {relativeTime(notification.criada_em, now)}
            </time>
          </span>
          <span className="line-clamp-2 text-body break-words text-fg-muted">{notification.trecho}</span>
        </span>
        <span className="flex w-2 shrink-0 pt-2">{unread && <span aria-hidden className="size-2 rounded-pill bg-badge" />}</span>
      </Link>
    </li>
  );
}
