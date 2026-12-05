"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { callChatApi, clearSessionCookie } from "@/server/chat-api";

const idSchema = z.uuid();

/** Faz a leitura na API; a sessão que não vale mais apaga o cookie e manda para "Entrar". O resto das abas sabe pelo evento. */
async function read(path: string, body: unknown): Promise<{ ok: boolean }> {
  const result = await callChatApi(path, { method: "POST", body });
  if (result.kind === "invalid-session") {
    await clearSessionCookie();
    redirect("/entrar");
  }
  return { ok: result.kind === "ok" };
}

/** Marca uma notificação como lida: o clique nela. */
export async function markNotificationReadAction(notificationId: string): Promise<{ ok: boolean }> {
  const id = idSchema.safeParse(notificationId);
  if (!id.success) return { ok: false };
  return read(`/v1/notificacoes/${id.data}/leitura`, {});
}

/** "Marcar tudo como lido", até a notificação mais recente que a tela conhece. */
export async function markAllNotificationsReadAction(upTo: string): Promise<{ ok: boolean }> {
  const id = idSchema.safeParse(upTo);
  if (!id.success) return { ok: false };
  return read("/v1/notificacoes/leitura", { ate: id.data });
}
