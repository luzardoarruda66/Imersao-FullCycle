import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * O identificador de envio da mensagem, único por autor (LLD, "Concorrência e idempotência"). Nada é preenchido
 * para trás: as mensagens existentes ficam sem ele, e vazio não conflita com vazio.
 */
export class SendId1790000000005 implements MigrationInterface {
  name = 'SendId1790000000005';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "messages" ADD COLUMN "send_id" uuid`);
    await queryRunner.query(`CREATE UNIQUE INDEX "messages_author_send_key" ON "messages" ("author_id", "send_id")`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "messages_author_send_key"`);
    await queryRunner.query(`ALTER TABLE "messages" DROP COLUMN "send_id"`);
  }
}
