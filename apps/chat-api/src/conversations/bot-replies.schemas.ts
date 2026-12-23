import { z } from 'zod';
import { MESSAGE_TEXT_MAX } from '../config/values.js';

/** Os desfechos que a resposta do bot fecha: atendido, ou o texto de "não consegui atender". */
export const BOT_REPLY_OUTCOMES = ['respondido', 'falhou'] as const;

/** O corpo de `POST /v1/bot/pedidos/:id/resposta`: o texto aparado e o desfecho, sem outros campos. */
export const botReplySchema = z
  .object({ texto: z.string().trim().min(1).max(MESSAGE_TEXT_MAX), desfecho: z.enum(BOT_REPLY_OUTCOMES) })
  .strict();
export type BotReplyDto = z.infer<typeof botReplySchema>;
