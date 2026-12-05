"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { markNotificationReadAction } from "@/app/actions/notifications";
import { browserNotifications, notificationsEnabled, type BrowserNotifications } from "@/lib/browser-notifications";
import { notificationPath, notificationTitle } from "@/lib/notifications";
import { getRealtimeClient } from "@/lib/realtime/realtime";

/**
 * O aviso do navegador para quem o ligou, quando nenhuma aba do chat está à vista (o alerta na tela cobre o resto).
 * Cada aba escondida o pede, e a `tag` com o id da notificação deixa sair um só. O aviso fecha quando a notificação é
 * lida ou deixa de existir. Não desenha nada.
 */
export function BrowserNotifier({ browser = browserNotifications }: { browser?: BrowserNotifications }) {
  const router = useRouter();

  useEffect(() => {
    const report = () => browser.setVisible(document.visibilityState === "visible");
    report();
    document.addEventListener("visibilitychange", report);
    return () => {
      document.removeEventListener("visibilitychange", report);
      browser.setVisible(false);
    };
  }, [browser]);

  useEffect(() => {
    const client = getRealtimeClient();
    const shown = new Map<string, { close(): void }>();
    const close = (id: string) => {
      shown.get(id)?.close();
      shown.delete(id);
    };
    const offs = [
      client.subscribe("notificacao_criada", ({ dados: { notificacao } }) => {
        if (notificacao.lida || !notificationsEnabled() || browser.permission() !== "granted") return;
        void browser.anyTabVisible().then((visible) => {
          if (visible) return;
          const notice = browser.show(notificationTitle(notificacao, notificacao.autor.nome), {
            body: notificacao.trecho,
            tag: notificacao.id,
            onClick: () => {
              void markNotificationReadAction(notificacao.id);
              router.push(notificationPath(notificacao));
            },
          });
          if (notice) shown.set(notificacao.id, notice);
        });
      }),
      client.subscribe("notificacao_removida", (event) => close(event.dados.notificacao_id)),
      client.subscribe("notificacoes_lidas", ({ dados }) => {
        for (const id of dados.ate ? [...shown.keys()] : (dados.ids ?? [])) close(id);
      }),
    ];
    return () => offs.forEach((off) => off());
  }, [browser, router]);

  return null;
}
