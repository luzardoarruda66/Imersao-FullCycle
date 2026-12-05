import type { Notification, NotificationTab, UnreadNotifications } from "chat-events";
import { badgeText } from "./unread";

export type { Notification, NotificationTab, UnreadNotifications };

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

export const UNREAD_NOTIFICATIONS_URL = "/api/notificacoes/nao-lidas";

/** Se a notificação aparece na aba. */
export function belongsTo(tab: NotificationTab, notification: Notification): boolean {
  return tab === "todas" || (tab === "mencoes" ? notification.mencao : notification.direta);
}

/** O que se acrescenta ao nome do item para o leitor de tela dizer as não lidas: ", 3 notificações não lidas". */
export function unreadSuffix(count: number): string {
  const text = badgeText(count);
  return text ? `, ${text} ${count === 1 ? "notificação não lida" : "notificações não lidas"}` : "";
}

/**
 * Põe nas páginas carregadas uma notificação que chegou em tempo real, no lugar dela (da mais recente à mais antiga),
 * sempre na primeira: as âncoras das seguintes não mudam. Uma que já está em qualquer página devolve as mesmas.
 */
export function addNotification(pages: NotificationPage[], notification: Notification): NotificationPage[] {
  const [first, ...rest] = pages;
  if (!first || pages.some((page) => page.notificacoes.some((item) => item.id === notification.id))) return pages;
  const notificacoes = [notification, ...first.notificacoes].sort(
    (a, b) => Date.parse(b.criada_em) - Date.parse(a.criada_em) || (a.id < b.id ? 1 : -1),
  );
  return [{ ...first, notificacoes }, ...rest];
}

/**
 * Marca como lidas, nas páginas carregadas, as de `ids` ou as que estão em `ate` ou antes dela. Sem nada a mudar,
 * devolve as mesmas páginas.
 */
export function markRead(pages: NotificationPage[], { ids, ate }: { ids?: string[]; ate?: { id: string; criada_em: string } }): NotificationPage[] {
  const upTo = ate ? Date.parse(ate.criada_em) : 0;
  const covered = (item: Notification) =>
    ids?.includes(item.id) || (ate && (Date.parse(item.criada_em) < upTo || (Date.parse(item.criada_em) === upTo && item.id <= ate.id)));
  if (!pages.some((page) => page.notificacoes.some((item) => !item.lida && covered(item)))) return pages;
  return pages.map((page) => ({ ...page, notificacoes: page.notificacoes.map((item) => (!item.lida && covered(item) ? { ...item, lida: true } : item)) }));
}

/** Tira a notificação das páginas carregadas; se não está em nenhuma, devolve as mesmas. */
export function removeNotification(pages: NotificationPage[], id: string): NotificationPage[] {
  if (!pages.some((page) => page.notificacoes.some((item) => item.id === id))) return pages;
  return pages.map((page) => ({ ...page, notificacoes: page.notificacoes.filter((item) => item.id !== id) }));
}

/**
 * Aplica uma notificação que mudou à lista de uma aba: troca a que está carregada, tira a que deixou de ser da aba e
 * inclui a que passou a ser, se ela cabe no trecho já carregado (as mais antigas chegam pela paginação).
 */
export function updateNotification(pages: NotificationPage[], tab: NotificationTab, notification: Notification): NotificationPage[] {
  if (!belongsTo(tab, notification)) return removeNotification(pages, notification.id);
  if (pages.some((page) => page.notificacoes.some((item) => item.id === notification.id))) {
    return pages.map((page) => ({ ...page, notificacoes: page.notificacoes.map((item) => (item.id === notification.id ? notification : item)) }));
  }
  const last = pages.at(-1);
  const oldest = pages.flatMap((page) => page.notificacoes).at(-1);
  const fits = last && (!last.tem_mais || (oldest && Date.parse(notification.criada_em) > Date.parse(oldest.criada_em)));
  return fits ? addNotification(pages, notification) : pages;
}
