import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, In, type EntityManager } from 'typeorm';
import { v7 as uuidv7 } from 'uuid';
import { BOT_TYPE, PersonEntity } from '../database/entities/person.entity.js';
import { AppError } from '../errors/app-error.js';
import type { CatalogEntry } from './catalog.schemas.js';

/** Chave do `pg_advisory_xact_lock` que serializa os registros do catálogo (duas instâncias do Serviço de agentes). */
const CATALOG_LOCK_KEY = 1_790_000_009;

const isUniqueViolation = (error: unknown) => (error as { code?: string }).code === '23505';

const usernameTaken = (fields: string[]) =>
  new AppError('dados_invalidos', 400, 'Dados inválidos.', {
    campos: fields.map((campo) => ({ campo, mensagem: 'Este @usuário já está em uso.' })),
  });

/**
 * O registro do catálogo (LLD, "Agentes e conexão"): uma linha de bot por agente, criada desconectada, atualizada
 * só quando nome, @ ou descrição mudam, e marcada "fora do catálogo" quando o agente some dele. A conexão não muda
 * aqui, a não ser pela saída do catálogo, que desconecta.
 */
@Injectable()
export class CatalogService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async register(entries: CatalogEntry[]): Promise<void> {
    try {
      await this.dataSource.transaction(async (manager) => {
        await manager.query('SELECT pg_advisory_xact_lock($1)', [CATALOG_LOCK_KEY]);
        await this.syncBots(manager, entries);
      });
    } catch (error) {
      // Um `contas criar` ao mesmo tempo, com o mesmo @, ganhou a corrida pelo índice único.
      if (isUniqueViolation(error)) throw usernameTaken(['agentes']);
      throw error;
    }
  }

  /** Recusa o catálogo com @ ocupado; depois cria, atualiza e tira do catálogo as linhas de bot. */
  private async syncBots(manager: EntityManager, entries: CatalogEntry[]) {
    const repo = manager.getRepository(PersonEntity);
    const bots = await repo.find({ where: { type: BOT_TYPE } });
    const byAgent = new Map(bots.map((bot) => [bot.agentId!, bot]));
    const usernameOwners =
      entries.length === 0
        ? []
        : await repo.find({ where: { username: In(entries.map((entry) => entry.usuario)) }, select: { username: true, type: true, agentId: true } });
    const ownerOfUsername = new Map(usernameOwners.map((person) => [person.username, person]));

    // O @ de um membro ou de um bot de outro agente recusa o catálogo inteiro, antes de qualquer escrita.
    const conflicts = entries.flatMap((entry, index) => {
      const owner = ownerOfUsername.get(entry.usuario);
      return owner && owner.agentId !== entry.id ? [`agentes.${index}.usuario`] : [];
    });
    if (conflicts.length > 0) throw usernameTaken(conflicts);

    const now = new Date();
    const listed = new Set(entries.map((entry) => entry.id));
    for (const entry of entries) {
      const bot = byAgent.get(entry.id);
      if (!bot) {
        await repo.insert({
          id: uuidv7(),
          type: BOT_TYPE,
          agentId: entry.id,
          name: entry.nome,
          username: entry.usuario,
          description: entry.descricao,
          email: null,
          passwordHash: null,
          connected: false,
          outOfCatalog: false,
        });
        continue;
      }
      const changed =
        bot.name !== entry.nome || bot.username !== entry.usuario || bot.description !== entry.descricao || bot.outOfCatalog;
      if (changed) {
        await repo.update(
          { id: bot.id },
          { name: entry.nome, username: entry.usuario, description: entry.descricao, outOfCatalog: false, updatedAt: now },
        );
      }
    }
    const droppedBotIds = bots.filter((bot) => !listed.has(bot.agentId!) && !bot.outOfCatalog).map((bot) => bot.id);
    if (droppedBotIds.length > 0) await repo.update({ id: In(droppedBotIds) }, { outOfCatalog: true, connected: false, updatedAt: now });
  }
}
