import { z } from 'zod';

/** Nomes das mensagens do servidor para o cliente (LLD, seção 2, "Eventos por pessoa (Redis)"). */
export const SERVER_MESSAGES = { event: 'evento', ready: 'pronto', lost: 'perdido' } as const;

/** Nomes das mensagens do cliente para o servidor (F1-04). */
export const CLIENT_MESSAGES = { typing: 'digitando' } as const;

/** As contagens da pessoa numa conversa: nunca negativas. */
export const readCountsSchema = z.object({
  nao_lidas: z.number().int().min(0),
  mencoes: z.number().int().min(0),
});
export type ReadCounts = z.infer<typeof readCountsSchema>;

/** A mensagem do cliente `digitando`: a conversa em que a pessoa digita. */
export const typingMessageSchema = z.object({ conversa_id: z.string().min(1) });
export type TypingMessage = z.infer<typeof typingMessageSchema>;

const memberRefSchema = z.object({
  id: z.string().min(1),
  nome: z.string(),
  usuario: z.string().min(1),
  /** O emoji de status. Opcional: uma mensagem guardada antes dele é reposta sem erro. */
  emoji: z.string().nullable().optional(),
  /** Marca de agente (F1-08). Opcional: uma mensagem guardada antes dela é reposta sem erro. */
  bot: z.boolean().optional(),
});

/** A mensagem que outra cita: o autor e um trecho do texto atual; apagada, sem texto (F1-05). */
export const quoteSchema = z.object({
  id: z.string().min(1),
  autor: memberRefSchema,
  trecho: z.string(),
  apagada: z.boolean(),
});
export type Quote = z.infer<typeof quoteSchema>;

/**
 * Uma mensagem de conversa como a API do chat a devolve e os eventos de mensagem a carregam: um schema só, no envio,
 * no histórico e nos eventos. Os campos da F1-05 assumem o valor vazio quando faltam, para repor sem erro um evento
 * guardado antes dela.
 */
export const chatMessageSchema = z.object({
  id: z.string().min(1),
  conversa_id: z.string().min(1),
  autor: memberRefSchema,
  texto: z.string(),
  criada_em: z.string().min(1),
  /** As pessoas mencionadas, para o cliente destacar só as menções reais. */
  mencoes: z.array(memberRefSchema.pick({ id: true, usuario: true, bot: true })).default([]),
  citacao: quoteSchema.nullable().default(null),
  editada_em: z.string().min(1).nullable().default(null),
  apagada: z.boolean().default(false),
});
export type ChatMessage = z.infer<typeof chatMessageSchema>;

/** As abas de Atividade que listam notificações. */
export const notificationTabSchema = z.enum(['todas', 'mencoes', 'diretas']);
export type NotificationTab = z.infer<typeof notificationTabSchema>;

/**
 * Uma notificação como a API do chat a devolve. `tipo` diz a origem (a F1-10 acrescenta a tarefa); o `trecho` é do
 * texto atual da mensagem.
 */
export const notificationSchema = z.object({
  id: z.string().min(1),
  tipo: z.literal('mensagem'),
  mencao: z.boolean(),
  direta: z.boolean(),
  /** Na conversa direta, o `nome` é o da outra pessoa. */
  conversa: z.object({ id: z.string().min(1), tipo: z.enum(['canal_publico', 'canal_privado', 'direta']), nome: z.string() }),
  mensagem_id: z.string().min(1),
  autor: memberRefSchema,
  trecho: z.string(),
  criada_em: z.string().min(1),
  lida: z.boolean(),
});
export type Notification = z.infer<typeof notificationSchema>;

/** As não lidas de uma pessoa, em cada aba; `todas` é o total. Nunca negativas. */
export const unreadNotificationsSchema = z.object({
  todas: z.number().int().min(0),
  mencoes: z.number().int().min(0),
  diretas: z.number().int().min(0),
});
export type UnreadNotifications = z.infer<typeof unreadNotificationsSchema>;

/** Disponível (`online`) ou ausente, como a API calcula. */
export const presenceSchema = z.enum(['online', 'ausente']);
export type Presence = z.infer<typeof presenceSchema>;

/** Dados de cada tipo de evento de domínio. Os tipos novos entram com as funcionalidades que os emitem. */
export const eventDataSchemas = {
  diagnostico: z.object({ mensagem: z.string() }),
  /** Uma mensagem nova numa conversa que a pessoa vê. */
  mensagem_criada: z.object({
    conversa_id: z.string().min(1),
    mensagem: chatMessageSchema,
    /** As contagens da pessoa que recebe o evento, já com a soma desta mensagem. */
    contagens: readCountsSchema,
  }),
  /** Uma mensagem foi editada: a mensagem completa, com o texto novo, as menções e `editada_em`. */
  mensagem_editada: z.object({ conversa_id: z.string().min(1), mensagem: chatMessageSchema }),
  /** Uma mensagem foi apagada: só a conversa e o id, nunca o texto. O cliente a troca por "Mensagem apagada". */
  mensagem_apagada: z.object({ conversa_id: z.string().min(1), mensagem_id: z.string().min(1) }),
  /** A pessoa leu a conversa (em outra aba): as contagens novas dela. */
  contagem_atualizada: z.object({ conversa_id: z.string().min(1) }).extend(readCountsSchema.shape),
  /** Uma notificação nova para a pessoa, com as não lidas dela já com esta. */
  notificacao_criada: z.object({ notificacao: notificationSchema, nao_lidas: unreadNotificationsSchema }),
  /** Uma notificação da pessoa mudou (o texto ou a marca de menção, por uma edição), com as não lidas dela depois disso. */
  notificacao_atualizada: z.object({ notificacao: notificationSchema, nao_lidas: unreadNotificationsSchema }),
  /** Uma notificação deixou de existir: a mensagem foi apagada ou a menção saiu. Com as não lidas que sobraram. */
  notificacao_removida: z.object({ notificacao_id: z.string().min(1), nao_lidas: unreadNotificationsSchema }),
  /**
   * Notificações da pessoa ficaram lidas: as de `ids`, ou todas até a de `ate` (da posição dela para trás, no "marcar
   * tudo"). Com as não lidas que sobraram.
   */
  notificacoes_lidas: z.object({
    ids: z.array(z.string().min(1)).optional(),
    ate: z.object({ id: z.string().min(1), criada_em: z.string().min(1) }).optional(),
    nao_lidas: unreadNotificationsSchema,
  }),
  /** Alguém digita na conversa. Só ao vivo: não entra na reposição depois de uma queda. */
  digitando: z.object({ conversa_id: z.string().min(1), pessoa: z.object({ id: z.string().min(1), usuario: z.string().min(1) }) }),
  /** A pessoa passou a ver uma conversa (canal novo, conversa direta aberta ou convite recebido): a lista muda. */
  conversa_visivel: z.object({ conversa_id: z.string().min(1) }),
  /** Alguém mudou o próprio Perfil: o Perfil inteiro, como fica. Vai para todos os membros. */
  perfil_atualizado: z.object({
    id: z.string().min(1),
    nome: z.string(),
    usuario: z.string().min(1),
    cargo: z.string().nullable(),
    telefone: z.string().nullable(),
    emoji: z.string().nullable(),
    status: z.string().nullable(),
  }),
  /** Alguém ficou disponível ou ausente. Só ao vivo: repor presença velha seria mentira, e o cliente relê ao reconectar. */
  presenca_alterada: z.object({ id: z.string().min(1), presenca: presenceSchema }),
  /**
   * Um agente foi conectado ou desconectado (pelo administrador, ou porque saiu do catálogo). Vai para todos os
   * membros e entra na reposição. `id` é o da linha do bot.
   */
  agente_atualizado: z.object({ id: z.string().min(1), nome: z.string(), usuario: z.string().min(1), conectado: z.boolean() }),
  /**
   * Um agente começou (`respondendo: true`, na abertura do pedido) ou parou (`false`, em todo fechamento) de responder
   * um pedido. Vai para os participantes da conversa, quem pediu inclusive, sem o limite do "digitando". Só ao vivo: a
   * leitura da conversa traz os pedidos abertos. `agente.id` é o da linha do bot.
   */
  agente_respondendo: z.object({
    conversa_id: z.string().min(1),
    pedido_id: z.string().min(1),
    agente: z.object({ id: z.string().min(1), nome: z.string(), usuario: z.string().min(1) }),
    respondendo: z.boolean(),
  }),
} as const;

export type EventType = keyof typeof eventDataSchemas;

/** Eventos que só saem ao vivo: não são guardados para a reposição depois de uma queda. */
export function isLiveOnly(type: EventType): boolean {
  return type === 'digitando' || type === 'presenca_alterada' || type === 'agente_respondendo';
}

const envelopeBase = { id: z.string().min(1), momento: z.string().min(1) };

/** Evento de domínio com o envelope comum: identificador, tipo, dados e momento. */
export const chatEventSchema = z.discriminatedUnion('tipo', [
  z.object({ ...envelopeBase, tipo: z.literal('diagnostico'), dados: eventDataSchemas.diagnostico }),
  z.object({ ...envelopeBase, tipo: z.literal('mensagem_criada'), dados: eventDataSchemas.mensagem_criada }),
  z.object({ ...envelopeBase, tipo: z.literal('mensagem_editada'), dados: eventDataSchemas.mensagem_editada }),
  z.object({ ...envelopeBase, tipo: z.literal('mensagem_apagada'), dados: eventDataSchemas.mensagem_apagada }),
  z.object({ ...envelopeBase, tipo: z.literal('conversa_visivel'), dados: eventDataSchemas.conversa_visivel }),
  z.object({ ...envelopeBase, tipo: z.literal('contagem_atualizada'), dados: eventDataSchemas.contagem_atualizada }),
  z.object({ ...envelopeBase, tipo: z.literal('digitando'), dados: eventDataSchemas.digitando }),
  z.object({ ...envelopeBase, tipo: z.literal('perfil_atualizado'), dados: eventDataSchemas.perfil_atualizado }),
  z.object({ ...envelopeBase, tipo: z.literal('presenca_alterada'), dados: eventDataSchemas.presenca_alterada }),
  z.object({ ...envelopeBase, tipo: z.literal('notificacao_criada'), dados: eventDataSchemas.notificacao_criada }),
  z.object({ ...envelopeBase, tipo: z.literal('notificacao_atualizada'), dados: eventDataSchemas.notificacao_atualizada }),
  z.object({ ...envelopeBase, tipo: z.literal('notificacao_removida'), dados: eventDataSchemas.notificacao_removida }),
  z.object({ ...envelopeBase, tipo: z.literal('notificacoes_lidas'), dados: eventDataSchemas.notificacoes_lidas }),
  z.object({ ...envelopeBase, tipo: z.literal('agente_atualizado'), dados: eventDataSchemas.agente_atualizado }),
  z.object({ ...envelopeBase, tipo: z.literal('agente_respondendo'), dados: eventDataSchemas.agente_respondendo }),
]);
export type ChatEvent = z.infer<typeof chatEventSchema>;

/** O evento que quem publica entrega: sem identificador nem momento, que o servidor atribui. */
export const chatEventDraftSchema = z.discriminatedUnion('tipo', [
  z.object({ tipo: z.literal('diagnostico'), dados: eventDataSchemas.diagnostico }),
  z.object({ tipo: z.literal('mensagem_criada'), dados: eventDataSchemas.mensagem_criada }),
  z.object({ tipo: z.literal('mensagem_editada'), dados: eventDataSchemas.mensagem_editada }),
  z.object({ tipo: z.literal('mensagem_apagada'), dados: eventDataSchemas.mensagem_apagada }),
  z.object({ tipo: z.literal('conversa_visivel'), dados: eventDataSchemas.conversa_visivel }),
  z.object({ tipo: z.literal('contagem_atualizada'), dados: eventDataSchemas.contagem_atualizada }),
  z.object({ tipo: z.literal('digitando'), dados: eventDataSchemas.digitando }),
  z.object({ tipo: z.literal('perfil_atualizado'), dados: eventDataSchemas.perfil_atualizado }),
  z.object({ tipo: z.literal('presenca_alterada'), dados: eventDataSchemas.presenca_alterada }),
  z.object({ tipo: z.literal('notificacao_criada'), dados: eventDataSchemas.notificacao_criada }),
  z.object({ tipo: z.literal('notificacao_atualizada'), dados: eventDataSchemas.notificacao_atualizada }),
  z.object({ tipo: z.literal('notificacao_removida'), dados: eventDataSchemas.notificacao_removida }),
  z.object({ tipo: z.literal('notificacoes_lidas'), dados: eventDataSchemas.notificacoes_lidas }),
  z.object({ tipo: z.literal('agente_atualizado'), dados: eventDataSchemas.agente_atualizado }),
  z.object({ tipo: z.literal('agente_respondendo'), dados: eventDataSchemas.agente_respondendo }),
]);
export type ChatEventDraft = z.infer<typeof chatEventDraftSchema>;

/** `pronto`: ponto de partida da reposição (identificador atual da pessoa; nulo se ainda não há evento). */
export const readyMessageSchema = z.object({ ultimo_evento: z.string().nullable() });
export type ReadyMessage = z.infer<typeof readyMessageSchema>;

/** `perdido`: não há como repor; o cliente recarrega pelo histórico. */
export const lostMessageSchema = z.object({});
export type LostMessage = z.infer<typeof lostMessageSchema>;

/** O que o cliente manda no `auth` do handshake: o último evento confirmado. */
export const handshakeAuthSchema = z.object({ ultimo_evento: z.string().optional() });
export type HandshakeAuth = z.infer<typeof handshakeAuthSchema>;

/** Ordena dois identificadores de evento da mesma época (`época-instante-sequência`). */
export interface ParsedEventId {
  epoch: string;
  time: number;
  seq: number;
}

export function formatEventId(id: ParsedEventId): string {
  return `${id.epoch}-${id.time}-${id.seq}`;
}

export function parseEventId(raw: string): ParsedEventId | null {
  const match = /^([A-Za-z0-9_]+)-(\d+)-(\d+)$/.exec(raw);
  if (!match) return null;
  return { epoch: match[1]!, time: Number(match[2]), seq: Number(match[3]) };
}

export function compareEventIds(a: ParsedEventId, b: ParsedEventId): number {
  return a.time - b.time || a.seq - b.seq;
}

/** Se o evento `id` vem depois de `reference` na ordem da pessoa; outra época ou identificador ilegível vale como novo. */
export function isNewerEventId(id: string, reference: string): boolean {
  const a = parseEventId(id);
  const b = parseEventId(reference);
  if (!a || !b || a.epoch !== b.epoch) return true;
  return compareEventIds(a, b) > 0;
}
