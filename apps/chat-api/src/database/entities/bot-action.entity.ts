import { Check, Column, Entity, ForeignKey, PrimaryColumn, Unique } from 'typeorm';
import { AgentRequestEntity } from './agent-request.entity.js';
import { MessageEntity } from './message.entity.js';

/** Os tipos de ação de bot: a resposta ao pedido (F08-T04) e o aviso de desconexão (fatia 6 da F1-08). */
export const BOT_ACTION_TYPES = ['resposta', 'aviso_desconexao'] as const;
export type BotActionType = (typeof BOT_ACTION_TYPES)[number];

const quoted = (values: readonly string[]) => values.map((value) => `'${value}'`).join(', ');

/**
 * Uma ação de bot sobre um pedido (LLD, "Dados"): no máximo uma de cada tipo por pedido, o que torna a gravação
 * idempotente. `message_id` é a mensagem do bot que a ação gravou, devolvida na repetição.
 */
@Entity('bot_actions')
@Unique('UQ_bot_actions_request_type', ['agentRequestId', 'type'])
@Check('bot_actions_type_check', `"type" IN (${quoted(BOT_ACTION_TYPES)})`)
export class BotActionEntity {
  /** UUID v7 gerado na aplicação. */
  @PrimaryColumn({ type: 'uuid', primaryKeyConstraintName: 'bot_actions_pk' })
  id: string;

  @ForeignKey(() => AgentRequestEntity, { name: 'bot_actions_request_fk', onDelete: 'CASCADE' })
  @Column({ type: 'uuid', name: 'agent_request_id' })
  agentRequestId: string;

  @Column({ type: 'text' })
  type: BotActionType;

  @ForeignKey(() => MessageEntity, { name: 'bot_actions_message_fk', onDelete: 'CASCADE' })
  @Column({ type: 'uuid', name: 'message_id' })
  messageId: string;

  @Column({ type: 'timestamptz', name: 'created_at', default: () => 'now()' })
  createdAt: Date;

  @Column({ type: 'timestamptz', name: 'updated_at', default: () => 'now()' })
  updatedAt: Date;
}
