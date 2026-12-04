"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { applyProfile, clearProfiles } from "@/lib/live-profiles";
import { applyPresence, clearPresence } from "@/lib/presence";
import { getRealtimeClient } from "@/lib/realtime/realtime";

/** Abre a conexão em tempo real da aba enquanto a casca da área logada está montada. Não desenha nada. */
export function RealtimeConnection() {
  const router = useRouter();
  useEffect(() => {
    const client = getRealtimeClient();
    // O Perfil e a presença de quem muda são de interesse da casca inteira: guardados aqui, valem em qualquer tela.
    const offProfiles = client.subscribe("perfil_atualizado", (event) => applyProfile(event.dados));
    const offPresence = client.subscribe("presenca_alterada", (event) => applyPresence(event.dados.id, event.dados.presenca));
    let connected = false;
    const offState = client.subscribeState(() => {
      const now = client.getState() === "connected";
      // A presença não é reposta: a cada conexão (a primeira inclusive, que é quando a própria pessoa fica disponível)
      // o guardado é descartado e a tela, relida.
      if (now && !connected) {
        clearPresence();
        router.refresh();
      }
      connected = now;
    });
    client.start();
    return () => {
      offProfiles();
      offPresence();
      offState();
      client.stop();
      clearProfiles();
      clearPresence();
    };
  }, [router]);
  return null;
}
