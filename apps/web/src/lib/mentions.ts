import type { ChatMessage } from "chat-events";
import type { AgentList } from "./agents";

/**
 * Os caracteres de um @usuário (LLD, "Valores e configuração", "Formato do @usuário"). Quem decide o que é menção é a API
 * (`mention-parser`, na `chat-api`); aqui só se acha de novo, no texto, o que ela já devolveu em `mencoes`.
 */
const USERNAME_CHARS = "a-z0-9._-";
/** O `@` aberto logo antes do cursor: no começo do texto ou depois de algo que não é parte de um @usuário. */
const OPEN_MENTION = new RegExp(`(?<![@${USERNAME_CHARS}])@([${USERNAME_CHARS}]*)$`, "i");

export interface OpenMention {
  /** Onde o `@` está no texto. */
  start: number;
  /** Onde o cursor está: o fim do que já foi digitado do @usuário. */
  end: number;
  /** O que já foi digitado depois do `@`, em minúsculas. */
  term: string;
}

/** A menção que a pessoa está digitando antes do cursor, ou `null`. É o que abre a lista de participantes. */
export function activeMention(text: string, caret: number): OpenMention | null {
  const match = OPEN_MENTION.exec(text.slice(0, caret));
  if (!match) return null;
  return { start: match.index, end: caret, term: match[1]!.toLowerCase() };
}

const plain = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/**
 * Se a pessoa casa com o que foi digitado, pela mesma regra da rota de menção (parte do nome ou do @usuário, sem acento
 * nem maiúscula). Serve para peneirar a resposta anterior enquanto a nova não chega.
 */
export function matchesTerm(person: { nome: string; usuario: string }, term: string): boolean {
  return plain(person.usuario).includes(plain(term)) || plain(person.nome).includes(plain(term));
}

/** Uma opção da lista de `@`, como `mencionaveis` a devolve: um participante ou um agente conectado (`cargo` nulo no agente). */
export interface MentionOption {
  id: string;
  nome: string;
  usuario: string;
  tipo: MentionKind;
  cargo: string | null;
}

/** Os tipos de opção da lista de `@` (LLD, "Interfaces", `mencionaveis`). */
export const MENTION_KIND = { person: "pessoa", agent: "agente" } as const;
export type MentionKind = (typeof MENTION_KIND)[keyof typeof MENTION_KIND];
export const isAgentOption = (option: Pick<MentionOption, "tipo">) => option.tipo === MENTION_KIND.agent;

/**
 * Quantas opções a lista de `@` mostra, agentes e pessoas contados juntos: o mesmo teto da rota `mencionaveis` (LLD,
 * "Valores e configuração", "Resultados da busca de pessoas").
 */
export const MENTION_LIST_LIMIT = 20;

const byName = new Intl.Collator("pt-BR", { sensitivity: "base" });

/**
 * A lista de `@` ajustada pela lista de agentes do SWR, que o `agente_atualizado` mantém em dia: sai o agente que ficou
 * desconectado e entra, na ordem por nome, o conectado que casa com a busca e que a resposta não trouxe, sem passar de
 * `MENTION_LIST_LIMIT`. Sem a lista, vale a resposta como veio.
 */
export function mentionChoices(options: MentionOption[], agents: AgentList | null | undefined, term: string): MentionOption[] {
  if (!agents) return options;
  const connected = new Map(agents.agentes.map((agent) => [agent.id, agent.conectado]));
  const choices = options.filter((option) => !isAgentOption(option) || connected.get(option.id) !== false);
  const present = new Set(choices.map((option) => option.id));
  for (const agent of agents.agentes) {
    if (!agent.conectado || present.has(agent.id) || !matchesTerm(agent, term)) continue;
    const added: MentionOption = { id: agent.id, nome: agent.nome, usuario: agent.usuario, tipo: MENTION_KIND.agent, cargo: null };
    const at = choices.findIndex((option) => byName.compare(option.nome, agent.nome) > 0);
    choices.splice(at === -1 ? choices.length : at, 0, added);
  }
  return choices.slice(0, MENTION_LIST_LIMIT);
}

/** Troca o `@` digitado pelo @usuário escolhido, com um espaço depois, e dá a nova posição do cursor. */
export function insertMention(text: string, open: Pick<OpenMention, "start" | "end">, username: string) {
  const inserted = `@${username} `;
  return { text: text.slice(0, open.start) + inserted + text.slice(open.end), caret: open.start + inserted.length };
}

/** Uma pessoa mencionada, no formato da mensagem do `chat-events`. */
export type MentionRef = ChatMessage["mencoes"][number];

export type TextSegment = { text: string; mention?: MentionRef };

/**
 * Parte o texto de uma mensagem em trechos, destacando só os `@usuário` que vieram em `mencoes`: o `@` que a API não
 * reconheceu como menção fica como texto comum, e `ana@empresa.com` nunca é menção.
 */
export function splitMentions(text: string, mencoes: MentionRef[]): TextSegment[] {
  if (text === "") return [];
  if (mencoes.length === 0) return [{ text }];
  const byUsername = new Map(mencoes.map((mention) => [mention.usuario, mention]));
  const pattern = new RegExp(`(?<![@${USERNAME_CHARS}])@([${USERNAME_CHARS}]+)`, "gi");
  const segments: TextSegment[] = [];
  let cursor = 0;
  for (const match of text.matchAll(pattern)) {
    const mention = pickMention(match[1]!.toLowerCase(), byUsername);
    if (!mention) continue;
    const start = match.index;
    if (start > cursor) segments.push({ text: text.slice(cursor, start) });
    segments.push({ mention: mention.ref, text: text.slice(start, start + 1 + mention.length) });
    cursor = start + 1 + mention.length;
  }
  if (cursor < text.length) segments.push({ text: text.slice(cursor) });
  return segments;
}

/** O @usuário que o trecho cita: ele inteiro ou, se terminar em pontuação ("@bia."), sem ela. */
function pickMention(raw: string, byUsername: Map<string, MentionRef>): { ref: MentionRef; length: number } | null {
  let current = raw;
  for (;;) {
    const ref = byUsername.get(current);
    if (ref) return { ref, length: current.length };
    if (!/[._-]$/.test(current)) return null;
    current = current.slice(0, -1);
  }
}
