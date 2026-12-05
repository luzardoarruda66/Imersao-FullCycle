/**
 * A API de notificação do navegador e a combinação entre as abas, atrás de uma interface que os testes trocam por uma
 * falsa (LLD, "Cliente"). A escolha de ligar vale para o navegador inteiro.
 */
export type BrowserPermission = "default" | "granted" | "denied";

export interface BrowserNotifications {
  /** A permissão do site, ou `undefined` num navegador sem suporte a notificações. */
  permission(): BrowserPermission | undefined;
  requestPermission(): Promise<BrowserPermission>;
  /** Mostra um aviso; a mesma `tag` em várias abas resulta num aviso só. Devolve quem o fecha, se ele saiu. */
  show(title: string, options: { body: string; tag: string; onClick: () => void }): { close(): void } | undefined;
  /** Diz às outras abas do chat se esta está à vista. */
  setVisible(visible: boolean): void;
  /** Se alguma aba do chat neste navegador está à vista, esta inclusive. */
  anyTabVisible(): Promise<boolean>;
}

/** Cada aba à vista segura esta trava, compartilhada: havendo quem a segure, alguém está vendo o chat. */
const VISIBLE_LOCK = "chat-aba-visivel";
const STORAGE_KEY = "notificacoes-navegador";

let release: (() => void) | undefined;

export const browserNotifications: BrowserNotifications = {
  permission: () => ("Notification" in window ? window.Notification.permission : undefined),
  requestPermission: () => window.Notification.requestPermission(),
  show(title, { body, tag, onClick }) {
    try {
      const notification = new window.Notification(title, { body, tag });
      notification.onclick = () => {
        window.focus();
        notification.close();
        onClick();
      };
      return notification;
    } catch {
      // Há navegadores que têm a API mas só a aceitam num service worker.
      return undefined;
    }
  },
  setVisible(visible) {
    // Sem a API de travas (fora de um contexto seguro), cada aba só sabe de si.
    if (!navigator.locks) return;
    if (!visible) {
      release?.();
      release = undefined;
    } else if (!release) {
      const held = new Promise<void>((resolve) => (release = resolve));
      void navigator.locks.request(VISIBLE_LOCK, { mode: "shared" }, () => held);
    }
  },
  async anyTabVisible() {
    if (document.visibilityState === "visible") return true;
    const state = await navigator.locks?.query();
    return state?.held?.some((lock) => lock.name === VISIBLE_LOCK) ?? false;
  },
};

const listeners = new Set<() => void>();

/** A pessoa ligou os avisos neste navegador. */
export function notificationsEnabled(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "ligadas";
  } catch {
    return false;
  }
}

export function setNotificationsEnabled(enabled: boolean) {
  try {
    if (enabled) window.localStorage.setItem(STORAGE_KEY, "ligadas");
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Sem armazenamento, a escolha não se guarda.
  }
  for (const listener of listeners) listener();
}

/** Avisa a cada mudança da escolha, nesta aba ou em outra. */
export function subscribeNotificationsEnabled(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}
