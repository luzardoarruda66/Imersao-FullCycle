import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { Notification, NotificationTab, UnreadNotifications } from 'chat-events';
import { DataSource, type EntityManager } from 'typeorm';
import { v7 as uuidv7 } from 'uuid';
import { NOTIFICATIONS_PER_PAGE } from '../config/values.js';
import { excerptOf } from '../conversations/excerpt.js';
import { NotificationEntity } from '../database/entities/notification.entity.js';
import { AppError } from '../errors/app-error.js';
import { EventPublisher } from '../realtime/event-publisher.service.js';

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

/** Uma notificação com o que o item mostra: o texto atual da mensagem, a conversa e o autor. */
const SELECT_NOTIFICATIONS = `SELECT n.id, n.person_id, n.is_mention, n.is_direct, n.read_at, n.created_at, m.id AS message_id, m.text,
              c.id AS conversation_id, c.type AS conversation_type, c.name AS conversation_name,
              p.id AS author_id, p.name AS author_name, p.username AS author_username, p.status_emoji AS author_emoji
         FROM notifications n
         JOIN messages m ON m.id = n.message_id
         JOIN conversations c ON c.id = m.conversation_id
         JOIN people p ON p.id = m.author_id`;

/** As notificações (LLD, "Concorrência e idempotência"). */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly publisher: EventPublisher,
  ) {}

  /**
   * Uma por pessoa avisada: na conversa direta, o outro participante; no canal, quem foi mencionado. Grava pela
   * transação da mensagem; o autor não está em `others`. Devolve os ids, para publicar depois do commit.
   */
  async createForMessage(manager: EntityManager, { messageId, createdAt, direct, others, mentionedIds }: NewMessage): Promise<string[]> {
    const rows = (direct ? others : others.filter((id) => mentionedIds.has(id))).map((personId) => ({
      id: uuidv7(),
      personId,
      messageId,
      isMention: mentionedIds.has(personId),
      isDirect: direct,
      readAt: null,
      createdAt,
    }));
    if (rows.length > 0) await manager.insert(NotificationEntity, rows);
    return rows.map((row) => row.id);
  }

  /**
   * `notificacao_criada` para o dono de cada uma, com o item e as não lidas dele. Só depois do commit (ADR 0025); uma
   * falha aqui não derruba o envio: a notificação já está gravada e aparece na próxima leitura.
   */
  async publishCreated(ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    try {
      const rows = await this.dataSource.query<NotificationRow[]>(`${SELECT_NOTIFICATIONS} WHERE n.id = ANY($1::uuid[])`, [ids]);
      const unread = await this.unread(rows.map((row) => row.person_id));
      const results = await Promise.allSettled(
        rows.map((row) =>
          this.publisher.publish(row.person_id, {
            tipo: 'notificacao_criada',
            dados: { notificacao: toNotification(row), nao_lidas: unread.get(row.person_id)! },
          }),
        ),
      );
      const failed = results.filter((result) => result.status === 'rejected').length;
      if (failed > 0) this.logger.warn(`Notificação não saiu em tempo real para ${failed} de ${rows.length} pessoas.`);
    } catch (error) {
      this.logger.warn(`Não foi possível publicar as notificações: ${String(error)}`);
    }
  }

  /**
   * As não lidas de cada pessoa dada, no total e por aba: o único lugar que as calcula, para a leitura e os eventos
   * nunca divergirem. Quem não tem nenhuma vem com zeros.
   */
  async unread(personIds: string[]): Promise<Map<string, UnreadNotifications>> {
    const rows = await this.dataSource.query<({ person_id: string } & UnreadNotifications)[]>(
      `SELECT n.person_id, count(*)::int AS todas,
              (count(*) FILTER (WHERE ${TAB_FILTERS.mencoes}))::int AS mencoes,
              (count(*) FILTER (WHERE ${TAB_FILTERS.diretas}))::int AS diretas
         FROM notifications n
        WHERE n.person_id = ANY($1::uuid[]) AND n.read_at IS NULL
        GROUP BY n.person_id`,
      [personIds],
    );
    const counts = new Map(rows.map(({ person_id: personId, ...unread }) => [personId, unread]));
    return new Map(personIds.map((id) => [id, counts.get(id) ?? { todas: 0, mencoes: 0, diretas: 0 }]));
  }

  /** Uma página das notificações da pessoa, da mais recente à mais antiga; `before` é a âncora da página anterior. */
  async page(personId: string, tab: NotificationTab, before?: string): Promise<NotificationPage> {
    if (before !== undefined) await this.requireOwn(before, personId);
    const rows = await this.dataSource.query<NotificationRow[]>(
      `${SELECT_NOTIFICATIONS}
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
  person_id: string;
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
