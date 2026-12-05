import "server-only";
import type { ApiResult } from "@/lib/chat-api-response";
import type { NotificationPage, NotificationTab, UnreadNotifications } from "@/lib/notifications";
import { callChatApi } from "./chat-api";

/** Uma página das notificações do membro da sessão. */
export async function getNotifications(tab: NotificationTab, before?: string): Promise<ApiResult<NotificationPage>> {
  const query = new URLSearchParams({ aba: tab, ...(before ? { antes: before } : {}) });
  return callChatApi<NotificationPage>(`/v1/notificacoes?${query}`);
}

/** As não lidas do membro da sessão, no total e por aba. */
export async function getUnreadNotifications(): Promise<ApiResult<UnreadNotifications>> {
  return callChatApi<UnreadNotifications>("/v1/notificacoes/nao-lidas");
}
