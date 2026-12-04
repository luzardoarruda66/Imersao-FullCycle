import type { MigrationInterface, QueryRunner } from 'typeorm';

/** A marca manual de ausente (F1-07; LLD, 6.3). Quem já existe fica no automático. */
export class ManualAway1790000000007 implements MigrationInterface {
  name = 'ManualAway1790000000007';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "people" ADD COLUMN "manual_away" boolean NOT NULL DEFAULT false`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "people" DROP COLUMN "manual_away"`);
  }
}
