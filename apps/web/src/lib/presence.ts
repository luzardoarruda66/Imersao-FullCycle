"use client";

import type { Presence } from "chat-events";
import { useSyncExternalStore } from "react";

/**
 * A presença que mudou desde a última leitura, alimentada por `presenca_alterada`: a única fonte do `PresenceDot`, junto
 * com o que veio na leitura. O evento é só ao vivo, então a cada conexão o que está aqui é descartado e a tela é relida.
 */
const changed = new Map<string, Presence>();
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
const notify = () => listeners.forEach((listener) => listener());

export function applyPresence(personId: string, presence: Presence) {
  changed.set(personId, presence);
  notify();
}

export function clearPresence() {
  changed.clear();
  notify();
}

/** A presença de agora: a do último evento, ou a que veio na leitura; sem nenhuma das duas, nada se mostra. */
export function usePresence(personId: string | undefined, read: Presence | undefined): Presence | undefined {
  return useSyncExternalStore(
    subscribe,
    () => (personId ? changed.get(personId) : undefined) ?? read,
    () => read,
  );
}
