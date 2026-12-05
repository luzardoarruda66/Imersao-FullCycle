"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { toast } from "sonner";
import { markNotificationReadAction } from "@/app/actions/notifications";
import { conversationPath } from "@/lib/conversations";
import { notificationPath, notificationTitle } from "@/lib/notifications";
import { getRealtimeClient } from "@/lib/realtime/realtime";

/**
 * O alerta de uma notificação nova (frame "Portas / Toast de atividade"), em toda aba visível que não esteja com a
 * conversa dela aberta. Não há alerta para a que já chega lida (uma reposta depois de queda), e o alerta sai quando a
 * notificação é lida, muda ou deixa de existir, para não mostrar o que já não vale. Não desenha nada.
 */
export function ActivityAlerts() {
  const router = useRouter();
  useEffect(() => {
    const client = getRealtimeClient();
    const shown = new Set<string>();
    const dismiss = (id: string) => {
      if (shown.delete(id)) toast.dismiss(id);
    };
    const offs = [
      client.subscribe("notificacao_criada", ({ dados: { notificacao } }) => {
        if (notificacao.lida || document.visibilityState !== "visible") return;
        if (window.location.pathname === conversationPath(notificacao.conversa.id)) return;
        shown.add(notificacao.id);
        toast(notificationTitle(notificacao, notificacao.autor.nome), {
          id: notificacao.id,
          description: notificacao.trecho,
          action: {
            label: "Abrir",
            onClick: (event) => {
              // O Sonner devolve o foco a quem o tinha quando ele sai do aviso: sem o `blur` agora, essa devolução
              // roubaria o foco que a conversa põe na mensagem de destino.
              event.currentTarget.blur();
              void markNotificationReadAction(notificacao.id);
              router.push(notificationPath(notificacao));
            },
          },
        });
      }),
      client.subscribe("notificacao_atualizada", (event) => dismiss(event.dados.notificacao.id)),
      client.subscribe("notificacao_removida", (event) => dismiss(event.dados.notificacao_id)),
      client.subscribe("notificacoes_lidas", ({ dados }) => {
        // No "marcar tudo", o limite alcança o que já alertou: tudo aqui chegou antes dele.
        for (const id of dados.ate ? [...shown] : (dados.ids ?? [])) dismiss(id);
      }),
    ];
    return () => offs.forEach((off) => off());
  }, [router]);
  return null;
}
