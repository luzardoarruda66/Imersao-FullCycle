import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { Notification, NotificationTab } from 'chat-events';
import { DataSource, type EntityManager } from 'typeorm';
import { v7 as uuidv7 } from 'uuid';
import { NOTIFICATIONS_PER_PAGE } from '../config/values.js';
import { excerptOf } from '../conversations/excerpt.js';
import { NotificationEntity } from '../database/entities/notification.entity.js';
import { AppError } from '../errors/app-error.js';

export interface NotificationPage {
  notificacoes: Notification[];
  /** Há notificações anteriores às devolvidas. */
  tem_mais: boolean;
}

/** O que a mensagem nova diz sobre quem avisar. `others` são os participantes menos o autor. */
export interface NewMessage {
  messageId: string;
  createdAt: Date;
  direct: boolean;
  others: string[];
  mentionedIds: Set<string>;
}

const TAB_FILTERS: Record<NotificationTab, string> = { todas: 'true', mencoes: 'n.is_mention', diretas: 'n.is_direct' };

/** As notificações (LLD, "Concorrência e idempotência"). */
@Injectable()
export class NotificationsService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /**
   * Uma por pessoa avisada: na conversa direta, o outro participante; no canal, quem foi mencionado. Grava pela
   * transação da mensagem; o autor não está em `others`.
   */
  async createForMessage(manager: EntityManager, { messageId, createdAt, direct, others, mentionedIds }: NewMessage): Promise<void> {
    const recipients = direct ? others : others.filter((id) => mentionedIds.has(id));
    if (recipients.length === 0) return;
    await manager.insert(
      NotificationEntity,
      recipients.map((personId) => ({
        id: uuidv7(),
        personId,
        messageId,
        isMention: mentionedIds.has(personId),
        isDirect: direct,
        readAt: null,
        createdAt,
      })),
    );
  }

  /** Uma página das notificações da pessoa, da mais recente à mais antiga; `before` é a âncora da página anterior. */
  async page(personId: string, tab: NotificationTab, before?: string): Promise<NotificationPage> {
    if (before !== undefined) await this.requireOwn(before, personId);
    const rows = await this.dataSource.query<NotificationRow[]>(
      `SELECT n.id, n.is_mention, n.is_direct, n.read_at, n.created_at, m.id AS message_id, m.text,
              c.id AS conversation_id, c.type AS conversation_type, c.name AS conversation_name,
              p.id AS author_id, p.name AS author_name, p.username AS author_username, p.status_emoji AS author_emoji
         FROM notifications n
         JOIN messages m ON m.id = n.message_id
         JOIN conversations c ON c.id = m.conversation_id
         JOIN people p ON p.id = m.author_id
        WHERE n.person_id = $1 AND ${TAB_FILTERS[tab]}
          AND ($2::uuid IS NULL OR (n.created_at, n.id) < (SELECT a.created_at, a.id FROM notifications a WHERE a.id = $2))
        ORDER BY n.created_at DESC, n.id DESC
        LIMIT $3`,
      [personId, before ?? null, NOTIFICATIONS_PER_PAGE + 1],
    );
    return { notificacoes: rows.slice(0, NOTIFICATIONS_PER_PAGE).map(toNotification), tem_mais: rows.length > NOTIFICATIONS_PER_PAGE };
  }

  private async requireOwn(notificationId: string, personId: string) {
    const found = await this.dataSource.getRepository(NotificationEntity).existsBy({ id: notificationId, personId });
    if (!found) {
      throw new AppError('dados_invalidos', 400, 'Dados inválidos.', { campos: [{ campo: 'antes', mensagem: 'A âncora não é sua.' }] });
    }
  }
}

interface NotificationRow {
  id: string;
  is_mention: boolean;
  is_direct: boolean;
  read_at: Date | null;
  created_at: Date;
  message_id: string;
  text: string;
  conversation_id: string;
  conversation_type: Notification['conversa']['tipo'];
  conversation_name: string | null;
  author_id: string;
  author_name: string;
  author_username: string;
  author_emoji: string | null;
}

const toNotification = (row: NotificationRow): Notification => ({
  id: row.id,
  tipo: 'mensagem',
  mencao: row.is_mention,
  direta: row.is_direct,
  // A conversa direta não tem nome: para quem recebe, ela tem o nome de quem escreveu.
  conversa: { id: row.conversation_id, tipo: row.conversation_type, nome: row.conversation_name ?? row.author_name },
  mensagem_id: row.message_id,
  autor: { id: row.author_id, nome: row.author_name, usuario: row.author_username, emoji: row.author_emoji },
  trecho: excerptOf(row.text),
  criada_em: row.created_at.toISOString(),
  lida: row.read_at !== null,
});
