import type { Presence } from "chat-events";

/** O Perfil de um membro, como a API do chat o devolve (snapshot OpenAPI, tag `pessoas`); só o que a tela usa. */
export interface PersonProfile {
  id: string;
  nome: string;
  usuario: string;
  cargo: string | null;
  telefone: string | null;
  emoji: string | null;
  status: string | null;
  /** Vem nas leituras, não em `perfil_atualizado`: quem mostra a presença usa `usePresence`. */
  presenca?: Presence;
}

/** Um resultado da busca de pessoas (a descrição do contrato está na API do chat, módulo de pessoas). */
export interface PersonSummary {
  id: string;
  nome: string;
  usuario: string;
  emoji?: string | null;
  presenca?: Presence;
}

/** O endereço do Perfil de uma pessoa: pelo id, para o link não quebrar se a operação trocar o @usuário. */
export const profilePath = (id: string) => `/pessoas/${id}`;

/** Os emojis de status (LLD, "Valores e configuração"), com o nome que o leitor de tela diz no lugar do desenho. */
export const STATUS_EMOJIS = [
  { emoji: "💬", name: "Balão de conversa" },
  { emoji: "🎧", name: "Fones de ouvido" },
  { emoji: "📅", name: "Calendário" },
  { emoji: "🍽️", name: "Prato e talheres" },
  { emoji: "🏠", name: "Casa" },
  { emoji: "🌴", name: "Palmeira" },
  { emoji: "🤒", name: "Rosto com termômetro" },
] as const;
