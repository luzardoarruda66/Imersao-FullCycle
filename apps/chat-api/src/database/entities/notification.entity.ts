import { Column, Entity, ForeignKey, Index, PrimaryColumn } from 'typeorm';
import { MessageEntity } from './message.entity.js';
import { PersonEntity } from './person.entity.js';

/**
 * O aviso a uma pessoa de uma mensagem que a menciona ou que chegou numa conversa direta: um por (pessoa, mensagem),
 * removido com a mensagem ou a pessoa. Não guarda texto (LLD, "Dados").
 */
@Entity('notifications')
@Index('notifications_person_message_uq', ['personId', 'messageId'], { unique: true })
@Index('notifications_person_position_idx', ['personId', 'createdAt', 'id'])
@Index('notifications_message_idx', ['messageId'])
export class NotificationEntity {
  @PrimaryColumn({ type: 'uuid', primaryKeyConstraintName: 'notifications_pk' })
  id: string;

  @ForeignKey(() => PersonEntity, { name: 'notifications_person_fk', onDelete: 'CASCADE' })
  @Column({ type: 'uuid', name: 'person_id' })
  personId: string;

  @ForeignKey(() => MessageEntity, { name: 'notifications_message_fk', onDelete: 'CASCADE' })
  @Column({ type: 'uuid', name: 'message_id' })
  messageId: string;

  @Column({ type: 'boolean', name: 'is_mention' })
  isMention: boolean;

  @Column({ type: 'boolean', name: 'is_direct' })
  isDirect: boolean;

  /** Vazio enquanto não lida. */
  @Column({ type: 'timestamptz', name: 'read_at', nullable: true })
  readAt: Date | null;

  @Column({ type: 'timestamptz', name: 'created_at', default: () => 'now()' })
  createdAt: Date;
}
