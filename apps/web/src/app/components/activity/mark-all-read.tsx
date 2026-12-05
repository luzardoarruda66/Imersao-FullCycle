"use client";

import { CheckCheck } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useSWRConfig } from "swr";
import { markAllNotificationsReadAction } from "@/app/actions/notifications";
import { Button } from "@/app/components/ui/button";
import { notificationsUrl, UNREAD_NOTIFICATIONS_URL, type NotificationPage } from "@/lib/notifications";
import { fetchJson } from "./fetch-json";

const FAILED = "Não foi possível marcar tudo como lido. Verifique sua conexão e tente de novo.";

/**
 * "Marcar tudo como lido": pega a mais recente que existe no clique e marca dela para trás, em qualquer aba. O que
 * chega durante o pedido continua não lido. Desabilitado sem não lidas e enquanto marca.
 */
export function MarkAllRead({ unread }: { unread: number }) {
  const [pending, setPending] = useState(false);
  const { mutate } = useSWRConfig();

  const markAll = async () => {
    setPending(true);
    try {
      const newest = (await fetchJson<NotificationPage>(notificationsUrl("todas"))).notificacoes[0];
      if (newest && !(await markAllNotificationsReadAction(newest.id)).ok) toast.error(FAILED);
      else await mutate(UNREAD_NOTIFICATIONS_URL);
    } catch {
      toast.error(FAILED);
    } finally {
      setPending(false);
    }
  };

  return (
    <Button variant="secondary" size="sm" icon={CheckCheck} loading={pending} disabled={unread === 0} onClick={() => void markAll()}>
      Marcar tudo como lido
    </Button>
  );
}
