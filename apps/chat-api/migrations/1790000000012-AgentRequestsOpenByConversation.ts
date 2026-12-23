import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Os pedidos abertos por conversa (F1-08, "Indicador do agente"): índice parcial para a leitura de
 * `agentes_respondendo` e a expiração dos vencidos da conversa, que rodam a cada abertura de conversa.
 */
export class AgentRequestsOpenByConversation1790000000012 implements MigrationInterface {
  name = 'AgentRequestsOpenByConversation1790000000012';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE INDEX "IDX_agent_requests_conversation_open" ON "agent_requests" ("conversation_id", "created_at") WHERE "state" = 'aberto'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "public"."IDX_agent_requests_conversation_open"`);
  }
}
