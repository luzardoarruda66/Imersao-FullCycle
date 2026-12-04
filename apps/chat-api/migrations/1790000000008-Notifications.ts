import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Notificações (F1-06). Nada é criado para as mensagens que já existem. */
export class Notifications1790000000008 implements MigrationInterface {
  name = 'Notifications1790000000008';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "notifications" ("id" uuid NOT NULL, "person_id" uuid NOT NULL, "message_id" uuid NOT NULL, "is_mention" boolean NOT NULL, "is_direct" boolean NOT NULL, "read_at" TIMESTAMP WITH TIME ZONE, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "notifications_pk" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(`CREATE UNIQUE INDEX "notifications_person_message_uq" ON "notifications" ("person_id", "message_id")`);
    await queryRunner.query(`CREATE INDEX "notifications_person_position_idx" ON "notifications" ("person_id", "created_at", "id")`);
    await queryRunner.query(`CREATE INDEX "notifications_message_idx" ON "notifications" ("message_id")`);
    await queryRunner.query(
      `ALTER TABLE "notifications" ADD CONSTRAINT "notifications_person_fk" FOREIGN KEY ("person_id") REFERENCES "people"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "notifications" ADD CONSTRAINT "notifications_message_fk" FOREIGN KEY ("message_id") REFERENCES "messages"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "notifications"`);
  }
}
