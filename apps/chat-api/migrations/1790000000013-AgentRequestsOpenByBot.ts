import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Os pedidos abertos por bot (F1-08, "Desconexão no meio do pedido"): índice parcial para a desconexão achar os
 * pedidos abertos do bot que encerra e avisa.
 */
export class AgentRequestsOpenByBot1790000000013 implements MigrationInterface {
  name = 'AgentRequestsOpenByBot1790000000013';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE INDEX "IDX_agent_requests_bot_open" ON "agent_requests" ("bot_id", "created_at") WHERE "state" = 'aberto'`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "public"."IDX_agent_requests_bot_open"`);
  }
}
