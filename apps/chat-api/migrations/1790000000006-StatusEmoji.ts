import type { MigrationInterface, QueryRunner } from 'typeorm';

/** O emoji de status da pessoa (F1-07; LLD, seção 4, "Dados"). Quem já existe fica sem ele. */
export class StatusEmoji1790000000006 implements MigrationInterface {
  name = 'StatusEmoji1790000000006';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "people" ADD COLUMN "status_emoji" text`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "people" DROP COLUMN "status_emoji"`);
  }
}
