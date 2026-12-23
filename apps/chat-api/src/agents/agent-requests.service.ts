import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, type EntityManager } from 'typeorm';
import { v7 as uuidv7 } from 'uuid';
import { Clock } from '../clock.js';
import { UUID } from '../common/uuid.js';
import { AGENT_REQUEST_VALIDITY_MS } from '../config/values.js';
import { AgentRequestEntity, type AgentRequestState, type RefusalReason } from '../database/entities/agent-request.entity.js';
import type { ConversationEntity } from '../database/entities/conversation.entity.js';
import { AppError } from '../errors/app-error.js';
import { AgentActivityPublisher, type RespondingAgent, type StoppedRequest } from './agent-activity.publisher.js';

/** Um bot conectado que a mensagem menciona: `id` é o da linha do bot, `catalogoId` o do agente no catálogo. */
export interface BotRef {
  id: string;
  nome: string;
  usuario: string;
  catalogoId: string;
}

/** Um pedido aberto, como a resposta do envio o devolve. */
export interface OpenedRequest {
  id: string;
  agente: { id: string; nome: string; usuario: string; catalogo_id: string };
}

/** O fim de uma transição: feita, pedido já fechado (ou vencido agora), ou pedido inexistente. */
export type CloseResult = 'fechado' | 'encerrado' | 'inexistente';

/** O fim da transição e o pedido que ela tirou de `aberto` (fechou ou gravou a expiração), para o `agente_respondendo` falso. */
export interface CloseOutcome {
  result: CloseResult;
  stopped: StoppedRequest | null;
}

/** Um pedido cancelado pela desconexão do bot: com a mensagem do pedido, que o aviso cita, e o tipo da conversa. */
export type CancelledRequest = StoppedRequest & { messageId: string; conversationType: ConversationEntity['type'] };

/** O que os `UPDATE` que tiram o pedido de `aberto` devolvem: o pedido, a conversa e o bot. */
interface StoppedRow {
  id: string;
  conversation_id: string;
  bot_id: string;
  bot_name: string;
  bot_username: string;
}

const STOPPED_COLUMNS = `r.id, r.conversation_id, b.id AS bot_id, b.name AS bot_name, b.username AS bot_username`;

interface CancelledRow extends StoppedRow {
  message_id: string;
  created_at: Date;
  conversation_type: ConversationEntity['type'];
}

const toStopped = (row: StoppedRow): StoppedRequest => ({
  conversationId: row.conversation_id,
  pedido_id: row.id,
  agente: { id: row.bot_id, nome: row.bot_name, usuario: row.bot_username },
});

export const requestNotFound = () => new AppError('pedido_inexistente', 404, 'Pedido não encontrado.');
export const requestClosed = () => new AppError('pedido_encerrado', 409, 'Este pedido já foi encerrado.');

/** As linhas de um `UPDATE ... RETURNING`: o driver devolve `[linhas, quantidade]`. */
const rowsOf = <T>(result: unknown): T[] => (Array.isArray((result as unknown[])[0]) ? (result as [T[], number])[0] : (result as T[]));

/**
 * O pedido ao agente (LLD, "Pedido ao agente"): a abertura no envio e as saídas de `aberto`. Toda transição passa por
 * `close`, um `UPDATE` condicional em `aberto` e dentro da validade, contada pelo `Clock` da API e nunca pelo `now()`
 * do banco; o pedido aberto e vencido é gravado `expirado` na própria consulta.
 */
@Injectable()
export class AgentRequestsService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly clock: Clock,
    private readonly activity: AgentActivityPublisher,
  ) {}

  /** Um pedido aberto por bot, na transação do envio e com o momento da mensagem. */
  async openForMessage(
    manager: EntityManager,
    input: { messageId: string; conversationId: string; requesterId: string; createdAt: Date; bots: BotRef[] },
  ): Promise<OpenedRequest[]> {
    if (input.bots.length === 0) return [];
    const opened = input.bots.map((bot) => ({ id: uuidv7(), bot }));
    await manager.insert(
      AgentRequestEntity,
      opened.map(({ id, bot }) => ({
        id,
        messageId: input.messageId,
        botId: bot.id,
        requesterId: input.requesterId,
        conversationId: input.conversationId,
        createdAt: input.createdAt,
        updatedAt: input.createdAt,
      })),
    );
    return opened.map(({ id, bot }) => ({ id, agente: { id: bot.id, nome: bot.nome, usuario: bot.usuario, catalogo_id: bot.catalogoId } }));
  }

  /**
   * Os pedidos da mensagem que ainda esperam atendimento, na ordem em que foram abertos: o reenvio os devolve, para o
   * pedido cuja resposta do envio se perdeu ainda ser disparado.
   */
  async stillOpenOf(messageId: string): Promise<OpenedRequest[]> {
    const validFrom = new Date(this.clock.now() - AGENT_REQUEST_VALIDITY_MS);
    const rows = await this.dataSource.query<{ id: string; bot_id: string; name: string; username: string; agent_id: string }[]>(
      `SELECT r.id, r.bot_id, b.name, b.username, b.agent_id
         FROM agent_requests r JOIN people b ON b.id = r.bot_id
        WHERE r.message_id = $1 AND r.state = 'aberto' AND r.created_at > $2
        ORDER BY r.id`,
      [messageId, validFrom],
    );
    return rows.map((row) => ({ id: row.id, agente: { id: row.bot_id, nome: row.name, usuario: row.username, catalogo_id: row.agent_id } }));
  }

  /** A recusa pelo cliente de quem pediu: o disparo não chegou ao Serviço de agentes, ou bateu no limite. */
  async refuse(requesterId: string, id: string, reason: RefusalReason): Promise<void> {
    if (!UUID.test(id)) throw requestNotFound();
    await this.close(id.toLowerCase(), requesterId, 'recusado', reason);
  }

  /**
   * Tira o pedido de `aberto` na transação de quem chama, sem o filtro de quem pediu: a saída pela resposta do bot.
   * `encerrado` quando já estava fechado ou venceu (gravado `expirado` na mesma transação); quem chama confirma a
   * transação antes de recusar, para a expiração ficar gravada.
   */
  closeIn(manager: EntityManager, id: string, state: 'respondido' | 'falhou' | 'cancelado'): Promise<CloseOutcome> {
    return this.closeWith(manager, id, null, state, null);
  }

  /**
   * Tira de `aberto`, na transação de quem desconecta, todos os pedidos dos bots dados: os vencidos viram `expirado` e
   * os outros, `cancelado`. Quem chama já travou as linhas dos bots, então nenhum pedido novo deles entra no meio; a
   * resposta do bot que chegar junto disputa a linha do pedido, e só uma das duas o tira de `aberto`. Os cancelados
   * voltam em ordem de conversa, de abertura e de id, a ordem em que os avisos são gravados.
   */
  async endOpenOfBotsIn(manager: EntityManager, botIds: string[]): Promise<{ cancelled: CancelledRequest[]; expired: StoppedRequest[] }> {
    if (botIds.length === 0) return { cancelled: [], expired: [] };
    const now = new Date(this.clock.now());
    const validFrom = new Date(now.getTime() - AGENT_REQUEST_VALIDITY_MS);
    // Em ordem de id, como `respondingIn`: sem isso, a ordem das travas seria a do plano de cada consulta.
    await manager.query(`SELECT 1 FROM agent_requests WHERE bot_id = ANY($1::uuid[]) AND state = 'aberto' ORDER BY id FOR UPDATE`, [botIds]);
    const expired = rowsOf<StoppedRow>(
      await manager.query(
        `UPDATE agent_requests r SET state = 'expirado', closed_at = $2, updated_at = $2
           FROM people b
          WHERE b.id = r.bot_id AND r.bot_id = ANY($1::uuid[]) AND r.state = 'aberto' AND r.created_at <= $3
          RETURNING ${STOPPED_COLUMNS}`,
        [botIds, now, validFrom],
      ),
    );
    const cancelled = rowsOf<CancelledRow>(
      await manager.query(
        `UPDATE agent_requests r SET state = 'cancelado', closed_at = $2, updated_at = $2
           FROM people b, conversations c
          WHERE b.id = r.bot_id AND c.id = r.conversation_id AND r.bot_id = ANY($1::uuid[]) AND r.state = 'aberto' AND r.created_at > $3
          RETURNING ${STOPPED_COLUMNS}, r.message_id, r.created_at, c.type AS conversation_type`,
        [botIds, now, validFrom],
      ),
    );
    cancelled.sort(
      (a, b) =>
        a.conversation_id.localeCompare(b.conversation_id) || a.created_at.getTime() - b.created_at.getTime() || a.id.localeCompare(b.id),
    );
    return {
      cancelled: cancelled.map((row) => ({ ...toStopped(row), messageId: row.message_id, conversationType: row.conversation_type })),
      expired: expired.map(toStopped),
    };
  }

  /**
   * Os agentes que respondem na conversa, do pedido mais antigo ao mais novo. Antes de ler, grava `expirado` nos
   * abertos vencidos da conversa e publica o falso deles, para a lista nunca trazer pedido vencido. As linhas são
   * travadas em ordem de id, como na desconexão, para as duas nunca se esperarem em ciclo.
   */
  async respondingIn(conversationId: string): Promise<RespondingAgent[]> {
    const now = new Date(this.clock.now());
    const validFrom = new Date(now.getTime() - AGENT_REQUEST_VALIDITY_MS);
    const expired = rowsOf<StoppedRow>(
      await this.dataSource.query(
        `WITH expired AS MATERIALIZED (
           SELECT id FROM agent_requests WHERE conversation_id = $1 AND state = 'aberto' AND created_at <= $3 ORDER BY id FOR UPDATE
         )
         UPDATE agent_requests r SET state = 'expirado', closed_at = $2, updated_at = $2
           FROM people b, expired e
          WHERE b.id = r.bot_id AND r.id = e.id
          RETURNING ${STOPPED_COLUMNS}`,
        [conversationId, now, validFrom],
      ),
    );
    await this.activity.stopped(expired.map(toStopped));
    const open = await this.dataSource.query<StoppedRow[]>(
      `SELECT ${STOPPED_COLUMNS}
         FROM agent_requests r JOIN people b ON b.id = r.bot_id
        WHERE r.conversation_id = $1 AND r.state = 'aberto' AND r.created_at > $2
        ORDER BY r.created_at, r.id`,
      [conversationId, validFrom],
    );
    return open.map((row) => {
      const { conversationId: _conversation, ...item } = toStopped(row);
      return item;
    });
  }

  /**
   * A transição pedida pelo cliente de quem pediu: 404 quando não existe ou é de outra pessoa, 409 quando encerrado.
   * O falso sai antes do erro, também quando a consulta gravou a expiração.
   */
  private async close(id: string, requesterId: string, state: Exclude<AgentRequestState, 'aberto'>, reason: RefusalReason | null = null) {
    const { result, stopped } = await this.closeWith(this.dataSource.manager, id, requesterId, state, reason);
    if (stopped) await this.activity.stopped([stopped]);
    if (result === 'inexistente') throw requestNotFound();
    if (result === 'encerrado') throw requestClosed();
  }

  /**
   * O `UPDATE` condicional em `aberto` e dentro da validade. Sem linha, uma leitura decide: não existe (ou é de outra
   * pessoa); aberto e vencido vira `expirado`; já fechado. Duas transições juntas: a segunda espera a primeira e não
   * casa mais com `aberto`.
   */
  private async closeWith(
    manager: EntityManager,
    id: string,
    requesterId: string | null,
    state: Exclude<AgentRequestState, 'aberto'>,
    reason: RefusalReason | null,
  ): Promise<CloseOutcome> {
    const now = new Date(this.clock.now());
    const validFrom = new Date(now.getTime() - AGENT_REQUEST_VALIDITY_MS);
    const [closed] = rowsOf<StoppedRow>(
      await manager.query(
        `UPDATE agent_requests r SET state = $3, refusal_reason = $4, closed_at = $5, updated_at = $5
           FROM people b
          WHERE b.id = r.bot_id AND r.id = $1 AND ($2::uuid IS NULL OR r.requester_id = $2) AND r.state = 'aberto' AND r.created_at > $6
          RETURNING ${STOPPED_COLUMNS}`,
        [id, requesterId, state, reason, now, validFrom],
      ),
    );
    if (closed) return { result: 'fechado', stopped: toStopped(closed) };
    const [current] = await manager.query<{ state: AgentRequestState }[]>(
      `SELECT state FROM agent_requests WHERE id = $1 AND ($2::uuid IS NULL OR requester_id = $2)`,
      [id, requesterId],
    );
    if (!current) return { result: 'inexistente', stopped: null };
    if (current.state !== 'aberto') return { result: 'encerrado', stopped: null };
    const [expired] = rowsOf<StoppedRow>(
      await manager.query(
        `UPDATE agent_requests r SET state = 'expirado', closed_at = $2, updated_at = $2
           FROM people b
          WHERE b.id = r.bot_id AND r.id = $1 AND r.state = 'aberto' AND r.created_at <= $3
          RETURNING ${STOPPED_COLUMNS}`,
        [id, now, validFrom],
      ),
    );
    return { result: 'encerrado', stopped: expired ? toStopped(expired) : null };
  }
}
