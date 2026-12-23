import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { Presence } from 'chat-events';
import { DataSource } from 'typeorm';
import type { Member } from '../auth/member.js';
import { UUID } from '../common/uuid.js';
import { BOT_TYPE, MEMBER_TYPE } from '../database/entities/person.entity.js';
import { AgentDisconnectionService, NOTHING_DISCONNECTED } from '../conversations/agent-disconnection.service.js';
import { AppError } from '../errors/app-error.js';
import { PresenceService } from '../presence/presence.service.js';
import { AgentAnnouncer } from './agent-announcer.service.js';

/** Um agente do catálogo, como a lista e a conexão o devolvem; `id` é o da linha do bot. */
export interface Agent {
  id: string;
  nome: string;
  usuario: string;
  descricao: string;
  conectado: boolean;
}

/** Um administrador do workspace, para quem não administra saber a quem pedir. */
export interface Admin {
  id: string;
  nome: string;
  usuario: string;
  cargo: string | null;
  presenca: Presence;
}

interface AgentRow {
  id: string;
  name: string;
  username: string;
  description: string;
  connected: boolean;
}

const AGENT_COLUMNS = 'id, name, username, description, connected';
const toAgent = (row: AgentRow): Agent => ({
  id: row.id,
  nome: row.name,
  usuario: row.username,
  descricao: row.description,
  conectado: row.connected,
});

const onlyAdmin = () => new AppError('somente_administrador', 403, 'Só um administrador pode conectar ou desconectar agentes.');
const agentNotFound = () => new AppError('agente_inexistente', 404, 'Agente não encontrado.');

/** A lista dos agentes e a conexão (LLD, "Agentes e conexão"). */
@Injectable()
export class AgentsService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly presence: PresenceService,
    private readonly announcer: AgentAnnouncer,
    private readonly disconnection: AgentDisconnectionService,
  ) {}

  /** A mesma lista para todo membro: os agentes do catálogo e os administradores, cada um por nome. */
  async list(): Promise<{ agentes: Agent[]; administradores: Admin[] }> {
    const [agents, admins] = await Promise.all([
      this.dataSource.query<AgentRow[]>(
        `SELECT ${AGENT_COLUMNS} FROM people WHERE type = $1 AND NOT out_of_catalog ORDER BY name, id`,
        [BOT_TYPE],
      ),
      this.dataSource.query<{ id: string; name: string; username: string; job_title: string | null }[]>(
        `SELECT id, name, username, job_title FROM people WHERE type = $1 AND is_admin ORDER BY name, id`,
        [MEMBER_TYPE],
      ),
    ]);
    return {
      agentes: agents.map(toAgent),
      administradores: admins.map((row) => ({
        id: row.id,
        nome: row.name,
        usuario: row.username,
        cargo: row.job_title,
        presenca: this.presence.of(row.id),
      })),
    };
  }

  /**
   * Conecta ou desconecta o agente. O papel vem do membro que a sessão relê a cada requisição e é conferido antes do
   * agente. O `UPDATE` só casa quando o estado muda, então só a mudança publica, sem corrida entre pedidos iguais;
   * o mesmo estado de novo responde o agente como está. Desconectar, na mesma transação, encerra os pedidos abertos
   * do bot e grava os avisos; a trava da linha do bot, tomada pelo `UPDATE`, faz um envio concorrente esperar. Depois
   * do commit saem `agente_atualizado`, os avisos e o `agente_respondendo` falso, nessa ordem.
   */
  async setConnection(member: Member, id: string, conectado: boolean): Promise<Agent> {
    if (!member.administrador) throw onlyAdmin();
    if (!UUID.test(id)) throw agentNotFound();
    const botId = id.toLowerCase();
    const changed = await this.dataSource.transaction(async (manager) => {
      const [rows] = await manager.query<[AgentRow[], number]>(
        `UPDATE people SET connected = $1, updated_at = now()
          WHERE id = $2 AND type = $3 AND NOT out_of_catalog AND connected <> $1
          RETURNING ${AGENT_COLUMNS}`,
        [conectado, botId, BOT_TYPE],
      );
      if (rows.length === 0) return null;
      const result = conectado ? NOTHING_DISCONNECTED : await this.disconnection.disconnectIn(manager, [botId]);
      return { agent: toAgent(rows[0]!), result };
    });
    if (changed) {
      await this.announcer.announce([changed.agent]);
      await this.disconnection.publish(changed.result);
      return changed.agent;
    }
    const [current] = await this.dataSource.query<AgentRow[]>(
      `SELECT ${AGENT_COLUMNS} FROM people WHERE id = $1 AND type = $2 AND NOT out_of_catalog`,
      [botId, BOT_TYPE],
    );
    if (!current) throw agentNotFound();
    return toAgent(current);
  }
}
