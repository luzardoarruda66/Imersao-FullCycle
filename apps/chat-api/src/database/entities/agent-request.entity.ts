import { Check, Column, Entity, ForeignKey, Index, PrimaryColumn, Unique } from 'typeorm';
import { ConversationEntity } from './conversation.entity.js';
import { MessageEntity } from './message.entity.js';
import { PersonEntity } from './person.entity.js';

export const AGENT_REQUEST_STATES = ['aberto', 'respondido', 'falhou', 'recusado', 'cancelado', 'expirado'] as const;
export type AgentRequestState = (typeof AGENT_REQUEST_STATES)[number];
/** Por que o cliente recusou o pedido: o disparo ao Serviço de agentes não chegou, ou bateu no limite. */
export const REFUSAL_REASONS = ['nao_recebido', 'limite'] as const;
export type RefusalReason = (typeof REFUSAL_REASONS)[number];

const quoted = (values: readonly string[]) => values.map((value) => `'${value}'`).join(', ');

/**
 * O pedido ao agente (F1-08; LLD, "Pedido ao agente"): um por (mensagem, bot), aberto no envio que menciona o bot
 * conectado. O motivo existe só no recusado e o fechamento só fora do aberto; o banco garante as duas formas.
 */
@Entity('agent_requests')
@Unique('UQ_agent_requests_message_bot', ['messageId', 'botId'])
@Check('agent_requests_state_check', `"state" IN (${quoted(AGENT_REQUEST_STATES)})`)
@Check(
  'agent_requests_reason_check',
  `("state" = 'recusado') = ("refusal_reason" IS NOT NULL) AND ("refusal_reason" IS NULL OR "refusal_reason" IN (${quoted(REFUSAL_REASONS)}))`,
)
@Check('agent_requests_closed_check', `("state" = 'aberto') = ("closed_at" IS NULL)`)
/** Os abertos de uma conversa, do mais antigo ao mais novo: a leitura de `agentes_respondendo` e a expiração dela. */
@Index('IDX_agent_requests_conversation_open', ['conversationId', 'createdAt'], { where: `"state" = 'aberto'` })
/** Os abertos de um bot: a desconexão os encerra e avisa. */
@Index('IDX_agent_requests_bot_open', ['botId', 'createdAt'], { where: `"state" = 'aberto'` })
export class AgentRequestEntity {
  /** O identificador de pedido (ADR 0011), UUID v7 gerado na aplicação. */
  @PrimaryColumn({ type: 'uuid', primaryKeyConstraintName: 'agent_requests_pk' })
  id: string;

  @ForeignKey(() => MessageEntity, { name: 'agent_requests_message_fk', onDelete: 'CASCADE' })
  @Column({ type: 'uuid', name: 'message_id' })
  messageId: string;

  @ForeignKey(() => PersonEntity, { name: 'agent_requests_bot_fk', onDelete: 'CASCADE' })
  @Column({ type: 'uuid', name: 'bot_id' })
  botId: string;

  @ForeignKey(() => PersonEntity, { name: 'agent_requests_requester_fk', onDelete: 'CASCADE' })
  @Column({ type: 'uuid', name: 'requester_id' })
  requesterId: string;

  @ForeignKey(() => ConversationEntity, { name: 'agent_requests_conversation_fk', onDelete: 'CASCADE' })
  @Column({ type: 'uuid', name: 'conversation_id' })
  conversationId: string;

  @Column({ type: 'text', default: AGENT_REQUEST_STATES[0] })
  state: AgentRequestState;

  @Column({ type: 'text', name: 'refusal_reason', nullable: true })
  refusalReason: RefusalReason | null;

  /** O mesmo momento da mensagem: a validade conta daqui. */
  @Column({ type: 'timestamptz', name: 'created_at', default: () => 'now()' })
  createdAt: Date;

  /** A saída de `aberto`, pelo relógio da API. */
  @Column({ type: 'timestamptz', name: 'closed_at', nullable: true })
  closedAt: Date | null;

  @Column({ type: 'timestamptz', name: 'updated_at', default: () => 'now()' })
  updatedAt: Date;
}
