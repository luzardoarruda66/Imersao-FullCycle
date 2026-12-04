"use client";

import { useEffect } from "react";
import { applyProfile, clearProfiles } from "@/lib/live-profiles";
import { getRealtimeClient } from "@/lib/realtime/realtime";

/** Abre a conexão em tempo real da aba enquanto a casca da área logada está montada. Não desenha nada. */
export function RealtimeConnection() {
  useEffect(() => {
    const client = getRealtimeClient();
    // O Perfil de quem muda é de interesse da casca inteira: guardado aqui, vale em qualquer tela que abrir depois.
    const offProfiles = client.subscribe("perfil_atualizado", (event) => applyProfile(event.dados));
    client.start();
    return () => {
      offProfiles();
      client.stop();
      clearProfiles();
    };
  }, []);
  return null;
}
