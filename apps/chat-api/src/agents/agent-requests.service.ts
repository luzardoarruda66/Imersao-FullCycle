import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, type EntityManager } from 'typeorm';
import { v7 as uuidv7 } from 'uuid';
import { Clock } from '../clock.js';
import { UUID } from '../common/uuid.js';
import { AGENT_REQUEST_VALIDITY_MS } from '../config/values.js';
import { AgentRequestEntity, type AgentRequestState, type RefusalReason } from '../database/entities/agent-request.entity.js';
import { AppError } from '../errors/app-error.js';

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
  closeIn(manager: EntityManager, id: string, state: 'respondido' | 'falhou' | 'cancelado'): Promise<CloseResult> {
    return this.closeWith(manager, id, null, state, null);
  }

  /** A transição pedida pelo cliente de quem pediu: 404 quando não existe ou é de outra pessoa, 409 quando encerrado. */
  private async close(id: string, requesterId: string, state: Exclude<AgentRequestState, 'aberto'>, reason: RefusalReason | null = null) {
    const result = await this.closeWith(this.dataSource.manager, id, requesterId, state, reason);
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
  ): Promise<CloseResult> {
    const now = new Date(this.clock.now());
    const validFrom = new Date(now.getTime() - AGENT_REQUEST_VALIDITY_MS);
    const closed = rowsOf<{ id: string }>(
      await manager.query(
        `UPDATE agent_requests SET state = $3, refusal_reason = $4, closed_at = $5, updated_at = $5
          WHERE id = $1 AND ($2::uuid IS NULL OR requester_id = $2) AND state = 'aberto' AND created_at > $6
          RETURNING id`,
        [id, requesterId, state, reason, now, validFrom],
      ),
    );
    if (closed.length > 0) return 'fechado';
    const [current] = await manager.query<{ state: AgentRequestState }[]>(
      `SELECT state FROM agent_requests WHERE id = $1 AND ($2::uuid IS NULL OR requester_id = $2)`,
      [id, requesterId],
    );
    if (!current) return 'inexistente';
    if (current.state === 'aberto') {
      await manager.query(
        `UPDATE agent_requests SET state = 'expirado', closed_at = $2, updated_at = $2
          WHERE id = $1 AND state = 'aberto' AND created_at <= $3`,
        [id, now, validFrom],
      );
    }
    return 'encerrado';
  }
}
