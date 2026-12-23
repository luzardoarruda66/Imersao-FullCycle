import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Bots dos agentes em `people` (F1-08). Quem já existe fica `membro` pelo padrão da coluna; nenhum bot nasce aqui:
 * o primeiro registro do catálogo os cria. As duas restrições são escritas à mão, como as de `conversations`.
 */
export class Bots1790000000009 implements MigrationInterface {
  name = 'Bots1790000000009';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "people" ADD "type" text NOT NULL DEFAULT 'membro'`);
    await queryRunner.query(`ALTER TABLE "people" ADD "agent_id" text`);
    await queryRunner.query(`ALTER TABLE "people" ADD CONSTRAINT "UQ_people_agent_id" UNIQUE ("agent_id")`);
    await queryRunner.query(`ALTER TABLE "people" ADD "description" text`);
    await queryRunner.query(`ALTER TABLE "people" ADD "connected" boolean NOT NULL DEFAULT false`);
    await queryRunner.query(`ALTER TABLE "people" ADD "out_of_catalog" boolean NOT NULL DEFAULT false`);
    await queryRunner.query(`ALTER TABLE "people" ALTER COLUMN "email" DROP NOT NULL`);
    await queryRunner.query(`ALTER TABLE "people" ALTER COLUMN "password_hash" DROP NOT NULL`);
    await queryRunner.query(`ALTER TABLE "people" ADD CONSTRAINT "people_type_check" CHECK ("type" IN ('membro', 'bot'))`);
    await queryRunner.query(
      `ALTER TABLE "people" ADD CONSTRAINT "people_shape_check" CHECK (("type" = 'membro' AND "email" IS NOT NULL AND "password_hash" IS NOT NULL AND "agent_id" IS NULL AND "description" IS NULL) OR ("type" = 'bot' AND "email" IS NULL AND "password_hash" IS NULL AND "agent_id" IS NOT NULL AND "description" IS NOT NULL))`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Os bots não têm e-mail nem senha: saem antes de voltar o `NOT NULL`.
    await queryRunner.query(`DELETE FROM "people" WHERE "type" = 'bot'`);
    await queryRunner.query(`ALTER TABLE "people" DROP CONSTRAINT "people_shape_check"`);
    await queryRunner.query(`ALTER TABLE "people" DROP CONSTRAINT "people_type_check"`);
    await queryRunner.query(`ALTER TABLE "people" ALTER COLUMN "password_hash" SET NOT NULL`);
    await queryRunner.query(`ALTER TABLE "people" ALTER COLUMN "email" SET NOT NULL`);
    await queryRunner.query(`ALTER TABLE "people" DROP COLUMN "out_of_catalog"`);
    await queryRunner.query(`ALTER TABLE "people" DROP COLUMN "connected"`);
    await queryRunner.query(`ALTER TABLE "people" DROP COLUMN "description"`);
    await queryRunner.query(`ALTER TABLE "people" DROP CONSTRAINT "UQ_people_agent_id"`);
    await queryRunner.query(`ALTER TABLE "people" DROP COLUMN "agent_id"`);
    await queryRunner.query(`ALTER TABLE "people" DROP COLUMN "type"`);
  }
}
