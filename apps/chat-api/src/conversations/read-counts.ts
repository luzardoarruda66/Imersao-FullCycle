import type { ReadCounts } from 'chat-events';
import type { EntityManager } from 'typeorm';

interface CountRow {
  person_id: string;
  unread_count: number;
  mention_count: number;
}

/**
 * Soma 1 a `nao_lidas` de cada pessoa dada e 1 a `mencoes` de cada mencionada, na transação de quem chama e num
 * único comando (incremento no próprio `UPDATE`, sem ler antes). As linhas são travadas em ordem de pessoa: duas
 * transações que somam nas mesmas linhas nunca se esperam em ciclo. Devolve as contagens novas de cada pessoa.
 */
export async function addMessageCounts(
  manager: EntityManager,
  conversationId: string,
  personIds: string[],
  mentionedIds: ReadonlySet<string>,
): Promise<Map<string, ReadCounts>> {
  const counts = new Map<string, ReadCounts>();
  if (personIds.length === 0) return counts;
  const rows = await manager.query<CountRow[]>(
    `INSERT INTO conversation_read_states AS rs (conversation_id, person_id, unread_count, mention_count)
     SELECT $1, t.person, 1, t.mention FROM unnest($2::uuid[], $3::int[]) AS t(person, mention) ORDER BY t.person
     ON CONFLICT (conversation_id, person_id)
     DO UPDATE SET unread_count = rs.unread_count + 1, mention_count = rs.mention_count + EXCLUDED.mention_count,
                   updated_at = now()
     RETURNING person_id, unread_count, mention_count`,
    [conversationId, personIds, personIds.map((personId) => (mentionedIds.has(personId) ? 1 : 0))],
  );
  for (const row of rows) counts.set(row.person_id, { nao_lidas: row.unread_count, mencoes: row.mention_count });
  return counts;
}
