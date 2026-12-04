"use client";

import { useSyncExternalStore } from "react";
import type { PersonProfile } from "./people";

/**
 * Os Perfis que mudaram desde que a aba abriu, alimentados por `perfil_atualizado`. Quem mostra o nome ou o emoji de
 * alguém lê daqui por cima do que veio na leitura, sem refazer nenhuma: o evento entra na reposição, então o que está
 * aqui nunca é mais velho que a leitura por mais do que o tempo de ele chegar.
 */
const profiles = new Map<string, PersonProfile>();
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
const notify = () => listeners.forEach((listener) => listener());

export function applyProfile(profile: PersonProfile) {
  profiles.set(profile.id, profile);
  notify();
}

/** Ao sair da área logada: a próxima sessão da aba começa pelo que ler. */
export function clearProfiles() {
  profiles.clear();
  notify();
}

export function useLiveProfile(personId: string | undefined): PersonProfile | undefined {
  return useSyncExternalStore(
    subscribe,
    () => (personId ? profiles.get(personId) : undefined),
    () => undefined,
  );
}

/** O nome e o emoji de uma pessoa como estão agora: o do último evento, ou o que veio na leitura. */
export function useMember(personId: string | undefined, nome: string, emoji?: string | null) {
  const live = useLiveProfile(personId);
  return live ? { nome: live.nome, emoji: live.emoji } : { nome, emoji: emoji ?? null };
}
