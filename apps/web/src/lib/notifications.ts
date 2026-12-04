import type { Notification, NotificationTab } from "chat-events";

export type { Notification, NotificationTab };

export interface NotificationPage {
  notificacoes: Notification[];
  /** Há notificações anteriores às devolvidas. */
  tem_mais: boolean;
}

/** As abas de Atividade, na ordem da tela. Tarefas fica vazia até a F1-10, e não pede nada à API. */
export const ACTIVITY_TABS = [
  { value: "todas", label: "Todas" },
  { value: "mencoes", label: "Menções" },
  { value: "diretas", label: "Mensagens diretas" },
  { value: "tarefas", label: "Tarefas" },
] as const;
export type ActivityTab = (typeof ACTIVITY_TABS)[number]["value"];

/** A aba da URL; sem ela, ou com uma que não existe, Todas. */
export function activityTab(value: string | null): ActivityTab {
  return ACTIVITY_TABS.find((tab) => tab.value === value)?.value ?? "todas";
}

/** O endereço de uma página de notificações no BFF; `before` é o id da última já carregada. */
export function notificationsUrl(tab: NotificationTab, before?: string): string {
  return `/api/notificacoes?aba=${tab}${before ? `&antes=${encodeURIComponent(before)}` : ""}`;
}

/** O destino de uma notificação: a conversa, posicionada na mensagem. */
export function notificationPath(notification: Notification): string {
  return `/conversas/${notification.conversa.id}?mensagem=${encodeURIComponent(notification.mensagem_id)}`;
}

/** O que aconteceu, com o nome de quem escreveu. A conversa direta diz isso mesmo quando a mensagem também menciona. */
export function notificationTitle(notification: Notification, author: string): string {
  return notification.direta ? `${author} enviou uma mensagem direta` : `${author} mencionou você em #${notification.conversa.nome}`;
}
