import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, type EntityManager } from 'typeorm';
import { normalizeUsername } from '../accounts/username-rule.js';
import type { BotRef } from '../agents/agent-requests.service.js';
import { PEOPLE_SEARCH_LIMIT } from '../config/values.js';
import { BOT_TYPE, MEMBER_TYPE, type PersonType } from '../database/entities/person.entity.js';
import { escapeLike } from '../people/like.js';
import { ConversationAccessService } from './conversation-access.service.js';
import { mentionCandidates, resolveMentions } from './mention-parser.js';

/** Uma pessoa mencionada numa mensagem: o que o cliente precisa para destacar só as menções reais. `bot` só no bot. */
export interface MentionRef {
  id: string;
  usuario: string;
  bot?: true;
}

/** Um bot do catálogo mencionado e desconectado: o @ fica como texto e o autor é avisado. */
export interface DisconnectedAgentRef {
  id: string;
  nome: string;
  usuario: string;
}

/**
 * O que o texto menciona, na ordem em que aparece: os membros participantes (menos o autor), os bots conectados do
 * catálogo e os bots do catálogo desconectados. O bot fora do catálogo e o `@` sem dono ficam como texto.
 */
export interface ResolvedMentions {
  /** Membros e bots conectados juntos, na ordem do texto: as menções da mensagem. */
  mentions: MentionRef[];
  members: MentionRef[];
  bots: BotRef[];
  disconnected: DisconnectedAgentRef[];
}

/** Um item da lista de `@`: participante ou agente conectado; `cargo` é o da pessoa, sempre nulo no agente. */
export interface MentionOption {
  id: string;
  nome: string;
  usuario: string;
  tipo: 'pessoa' | 'agente';
  cargo: string | null;
}

interface CandidateRow {
  id: string;
  username: string;
  name: string;
  type: PersonType;
  agent_id: string | null;
  connected: boolean;
}

const PLAIN_NAME = 'unaccent(lower(p.name))';

/**
 * As menções (LLD, "Concorrência e idempotência"): decide quem uma mensagem menciona, lê as menções gravadas e lista
 * quem pode ser mencionado. Quem pode ser mencionado é quem participa da conversa e o agente do catálogo; o resto do
 * `@` fica como texto.
 */
@Injectable()
export class MentionsService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly access: ConversationAccessService,
  ) {}

  /**
   * Quem o texto menciona, na ordem em que aparece e sem o autor (ninguém é avisado do que escreveu). Membros e bots
   * do catálogo formam um conjunto só de @usuários, para a forma mais longa valer igual para os dois. Pode ser
   * mencionado o membro que participa da conversa e o bot do catálogo, em qualquer conversa; o resto do `@` é texto.
   */
  async resolve(participantIds: string[], authorId: string, text: string): Promise<ResolvedMentions> {
    const resolved: ResolvedMentions = { mentions: [], members: [], bots: [], disconnected: [] };
    const candidates = mentionCandidates(text);
    if (candidates.length === 0) return resolved;
    const rows = await this.dataSource.query<CandidateRow[]>(
      `SELECT id, username, name, type, agent_id, connected FROM people
        WHERE username = ANY($2::text[])
          AND ((type = $4 AND id = ANY($1::uuid[]) AND id <> $3) OR (type = $5 AND NOT out_of_catalog))`,
      [participantIds, candidates, authorId, MEMBER_TYPE, BOT_TYPE],
    );
    const byUsername = new Map(rows.map((row) => [row.username, row]));
    for (const usuario of resolveMentions(text, new Set(byUsername.keys()))) {
      const row = byUsername.get(usuario)!;
      if (row.type === MEMBER_TYPE) {
        resolved.members.push({ id: row.id, usuario });
        resolved.mentions.push({ id: row.id, usuario });
      } else if (row.connected) {
        resolved.bots.push({ id: row.id, nome: row.name, usuario, catalogoId: row.agent_id! });
        resolved.mentions.push({ id: row.id, usuario, bot: true });
      } else resolved.disconnected.push({ id: row.id, nome: row.name, usuario });
    }
    return resolved;
  }

  /** As menções gravadas de cada mensagem, na ordem do @usuário. */
  async forMessages(messageIds: string[], manager: EntityManager = this.dataSource.manager): Promise<Map<string, MentionRef[]>> {
    const byMessage = new Map<string, MentionRef[]>();
    if (messageIds.length === 0) return byMessage;
    const rows = await manager.query<{ message_id: string; id: string; username: string; type: PersonType }[]>(
      `SELECT mn.message_id, p.id, p.username, p.type FROM mentions mn JOIN people p ON p.id = mn.person_id
        WHERE mn.message_id = ANY($1::uuid[]) ORDER BY mn.created_at, p.username`,
      [messageIds],
    );
    for (const row of rows) {
      const list = byMessage.get(row.message_id) ?? [];
      list.push(row.type === BOT_TYPE ? { id: row.id, usuario: row.username, bot: true } : { id: row.id, usuario: row.username });
      byMessage.set(row.message_id, list);
    }
    return byMessage;
  }

  /**
   * Quem a pessoa pode mencionar na conversa: os participantes, menos ela mesma, e os agentes conectados do catálogo,
   * em qualquer conversa. Por nome ou @usuário (sem diferenciar maiúsculas e acentos; um `@` inicial é ignorado),
   * todos na mesma ordem por nome e dentro do mesmo limite. Pelo serviço de participação.
   */
  async mentionable(conversationId: string, personId: string, term: string): Promise<MentionOption[]> {
    const conversation = await this.access.requireAccess(conversationId, personId);
    const participantIds = await this.access.participantIds(conversation);
    const normalized = normalizeUsername(term);
    const params: unknown[] = [participantIds.filter((id) => id !== personId), PEOPLE_SEARCH_LIMIT, BOT_TYPE];
    let filter = '';
    if (normalized) {
      params.push(escapeLike(normalized));
      const like = `'%' || unaccent(lower($4)) || '%' ESCAPE '\\'`;
      filter = `AND (${PLAIN_NAME} LIKE ${like} OR p.username LIKE ${like})`;
    }
    const rows = await this.dataSource.query<{ id: string; name: string; username: string; type: PersonType; job_title: string | null }[]>(
      `SELECT p.id, p.name, p.username, p.type, p.job_title FROM people p
        WHERE (p.id = ANY($1::uuid[]) OR (p.type = $3 AND p.connected AND NOT p.out_of_catalog)) ${filter}
        ORDER BY ${PLAIN_NAME}, p.id LIMIT $2`,
      params,
    );
    return rows.map((row) =>
      row.type === BOT_TYPE
        ? { id: row.id, nome: row.name, usuario: row.username, tipo: 'agente', cargo: null }
        : { id: row.id, nome: row.name, usuario: row.username, tipo: 'pessoa', cargo: row.job_title },
    );
  }
}
