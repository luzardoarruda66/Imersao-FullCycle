import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { ChatEventDraft, Notification, NotificationTab, UnreadNotifications } from 'chat-events';
import { DataSource, type EntityManager } from 'typeorm';
import { v7 as uuidv7 } from 'uuid';
import { NOTIFICATIONS_PER_PAGE } from '../config/values.js';
import { UUID } from '../conversations/conversation-access.service.js';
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

/** O que uma edição mudou na mensagem: quem passou a ser mencionado e quem deixou de ser. */
export interface EditedMessage {
  messageId: string;
  conversationId: string;
  direct: boolean;
  added: string[];
  removed: string[];
  editedAt: Date;
}

export interface RemovedNotification {
  id: string;
  person_id: string;
}

/** As notificações que uma edição criou, mudou e removeu, para publicar depois do commit. */
export interface NotificationChanges {
  created: string[];
  updated: string[];
  removed: RemovedNotification[];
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
   * A edição mexeu nas menções ou no texto. Menção que entra cria a notificação, ou marca "é menção" na que existe, só
   * para quem ainda não leu a mensagem; menção que sai remove a notificação, ou só tira a marca na conversa direta. As
   * demais da mensagem mudam de trecho. Grava pela transação da edição, depois das contagens, que já travaram o estado de
   * leitura de quem entrou: uma leitura ao mesmo tempo espera e marca o que for criado aqui.
   */
  async applyEdit(manager: EntityManager, { messageId, conversationId, direct, added, removed, editedAt }: EditedMessage): Promise<NotificationChanges> {
    const dropped =
      removed.length === 0 || direct
        ? []
        : returned<RemovedNotification>(
            await manager.query<unknown>(
              `DELETE FROM notifications WHERE message_id = $1 AND person_id = ANY($2::uuid[]) RETURNING id, person_id`,
              [messageId, removed],
            ),
          );
    if (direct && removed.length > 0) {
      await manager.query(`UPDATE notifications SET is_mention = false WHERE message_id = $1 AND person_id = ANY($2::uuid[])`, [messageId, removed]);
    }

    const unseen = added.length === 0 ? [] : await this.notYetRead(manager, conversationId, messageId, added);
    const created: string[] = [];
    for (const personId of unseen) {
      const id = uuidv7();
      const marked = returned<{ id: string }>(
        await manager.query<unknown>(
          `INSERT INTO notifications (id, person_id, message_id, is_mention, is_direct, created_at)
           VALUES ($1, $2, $3, true, $4, $5)
           ON CONFLICT (person_id, message_id) DO UPDATE SET is_mention = true
           RETURNING id`,
          [id, personId, messageId, direct, editedAt],
        ),
      );
      if (marked[0]!.id === id) created.push(id);
    }

    const rows = await manager.query<{ id: string }[]>(`SELECT id FROM notifications WHERE message_id = $1 AND id <> ALL($2::uuid[]) ORDER BY id`, [
      messageId,
      created,
    ]);
    return { created, updated: rows.map((row) => row.id), removed: dropped };
  }

  /** A mensagem foi apagada: as notificações dela saem, pela transação da exclusão. */
  async removeForMessage(manager: EntityManager, messageId: string): Promise<RemovedNotification[]> {
    return returned<RemovedNotification>(await manager.query<unknown>(`DELETE FROM notifications WHERE message_id = $1 RETURNING id, person_id`, [messageId]));
  }

  /** Das pessoas dadas, as cuja posição de leitura na conversa ainda não alcançou a mensagem. */
  private async notYetRead(manager: EntityManager, conversationId: string, messageId: string, personIds: string[]): Promise<string[]> {
    const read = await manager.query<{ person_id: string }[]>(
      `SELECT rs.person_id FROM conversation_read_states rs
         JOIN messages c ON c.id = rs.last_read_message_id
         JOIN messages a ON a.id = $2
        WHERE rs.conversation_id = $1 AND rs.person_id = ANY($3::uuid[]) AND (c.created_at, c.id) >= (a.created_at, a.id)`,
      [conversationId, messageId, personIds],
    );
    const seen = new Set(read.map((row) => row.person_id));
    return personIds.filter((id) => !seen.has(id));
  }

  /**
   * `notificacao_criada` ou `notificacao_atualizada` para o dono de cada uma, com o item e as não lidas dele. Só depois
   * do commit (ADR 0025); uma falha aqui não derruba quem gravou: a notificação aparece certa na próxima leitura.
   */
  async publishItems(type: 'notificacao_criada' | 'notificacao_atualizada', ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    await this.publishEach(async () => {
      const rows = await this.dataSource.query<NotificationRow[]>(`${SELECT_NOTIFICATIONS} WHERE n.id = ANY($1::uuid[])`, [ids]);
      const unread = await this.unread(rows.map((row) => row.person_id));
      return rows.map((row) => [row.person_id, { tipo: type, dados: { notificacao: toNotification(row), nao_lidas: unread.get(row.person_id)! } }]);
    });
  }

  /** `notificacao_removida` para o dono de cada uma, com as não lidas que sobraram. Também só depois do commit. */
  async publishRemoved(removed: RemovedNotification[]): Promise<void> {
    if (removed.length === 0) return;
    await this.publishEach(async () => {
      const unread = await this.unread(removed.map((row) => row.person_id));
      return removed.map((row) => [row.person_id, { tipo: 'notificacao_removida', dados: { notificacao_id: row.id, nao_lidas: unread.get(row.person_id)! } }]);
    });
  }

  private async publishEach(build: () => Promise<[string, ChatEventDraft][]>): Promise<void> {
    try {
      const events = await build();
      const results = await Promise.allSettled(events.map(([personId, draft]) => this.publisher.publish(personId, draft)));
      const failed = results.filter((result) => result.status === 'rejected').length;
      if (failed > 0) this.logger.warn(`Notificação não saiu em tempo real para ${failed} de ${events.length} pessoas.`);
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

  /**
   * A leitura da conversa alcançou `messageId`: ficam lidas as notificações das mensagens até ela. Grava pela transação
   * da leitura e devolve os ids, para publicar depois do commit.
   */
  async markReadUpToMessage(manager: EntityManager, personId: string, conversationId: string, messageId: string): Promise<string[]> {
    const updated = await manager.query<unknown>(
      `UPDATE notifications n SET read_at = now()
         FROM messages m
        WHERE n.person_id = $1 AND n.read_at IS NULL AND m.id = n.message_id AND m.conversation_id = $2
          AND (m.created_at, m.id) <= (SELECT a.created_at, a.id FROM messages a WHERE a.id = $3)
    RETURNING n.id`,
      [personId, conversationId, messageId],
    );
    return returnedIds(updated);
  }

  /** Marca uma notificação da pessoa como lida (o clique); repetir é sucesso sem efeito. Devolve as não lidas. */
  async markOne(personId: string, notificationId: string): Promise<UnreadNotifications> {
    const { id } = await this.findOwn(notificationId, personId);
    const updated = await this.dataSource.query<unknown>(
      `UPDATE notifications SET read_at = now() WHERE id = $1 AND read_at IS NULL RETURNING id`,
      [id],
    );
    if (returnedIds(updated).length > 0) await this.publishRead(personId, { ids: [id] });
    return this.unreadOf(personId);
  }

  /**
   * "Marcar tudo como lido": as notificações da pessoa até a de `upTo`, a mais recente que o cliente viu; a que chega
   * durante o pedido continua não lida. Não toca o estado de leitura das conversas. Repetir é sucesso sem efeito.
   */
  async markAll(personId: string, upTo: string): Promise<UnreadNotifications> {
    const anchor = await this.findOwn(upTo, personId);
    const updated = await this.dataSource.query<unknown>(
      `UPDATE notifications SET read_at = now()
        WHERE person_id = $1 AND read_at IS NULL
          AND (created_at, id) <= (SELECT a.created_at, a.id FROM notifications a WHERE a.id = $2)
    RETURNING id`,
      [personId, anchor.id],
    );
    if (returnedIds(updated).length > 0) await this.publishRead(personId, { ate: { id: anchor.id, criada_em: anchor.createdAt.toISOString() } });
    return this.unreadOf(personId);
  }

  /** `notificacoes_lidas` para todas as abas da pessoa, depois do commit; uma falha não desfaz a leitura. */
  async publishRead(personId: string, which: { ids?: string[]; ate?: { id: string; criada_em: string } }): Promise<void> {
    if (which.ids?.length === 0) return;
    try {
      const draft: ChatEventDraft = { tipo: 'notificacoes_lidas', dados: { ...which, nao_lidas: await this.unreadOf(personId) } };
      await this.publisher.publish(personId, draft);
    } catch (error) {
      this.logger.warn(`Não foi possível publicar a leitura das notificações: ${String(error)}`);
    }
  }

  private async unreadOf(personId: string): Promise<UnreadNotifications> {
    return (await this.unread([personId])).get(personId)!;
  }

  /** A notificação, se for da pessoa. A de outra e a que não existe respondem igual. */
  private async findOwn(notificationId: string, personId: string): Promise<NotificationEntity> {
    const found = UUID.test(notificationId)
      ? await this.dataSource.getRepository(NotificationEntity).findOneBy({ id: notificationId, personId })
      : null;
    if (!found) throw new AppError('notificacao_inexistente', 404, 'Notificação não encontrada.');
    return found;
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

/** As linhas de um `... RETURNING`: no `UPDATE` e no `DELETE`, o driver devolve `[linhas, quantidade]`. */
function returned<Row>(result: unknown): Row[] {
  const list = result as unknown[];
  return (Array.isArray(list[0]) ? list[0] : list) as Row[];
}

const returnedIds = (result: unknown): string[] => returned<{ id: string }>(result).map((row) => row.id);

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
