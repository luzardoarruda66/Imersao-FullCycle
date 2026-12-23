import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * As ações de bot sobre os pedidos (F1-08, "Atendimento"; LLD, "Dados"). A tabela nasce vazia. A restrição do tipo
 * é escrita à mão, como as de `agent_requests`, e já aceita o `aviso_desconexao` da fatia 6.
 */
export class BotActions1790000000011 implements MigrationInterface {
  name = 'BotActions1790000000011';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE "bot_actions" (
      "id" uuid NOT NULL,
      "agent_request_id" uuid NOT NULL,
      "type" text NOT NULL,
      "message_id" uuid NOT NULL,
      "created_at" timestamptz NOT NULL DEFAULT now(),
      "updated_at" timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT "bot_actions_pk" PRIMARY KEY ("id"),
      CONSTRAINT "UQ_bot_actions_request_type" UNIQUE ("agent_request_id", "type"),
      CONSTRAINT "bot_actions_type_check" CHECK ("type" IN ('resposta', 'aviso_desconexao')),
      CONSTRAINT "bot_actions_request_fk" FOREIGN KEY ("agent_request_id") REFERENCES "agent_requests" ("id") ON DELETE CASCADE,
      CONSTRAINT "bot_actions_message_fk" FOREIGN KEY ("message_id") REFERENCES "messages" ("id") ON DELETE CASCADE
    )`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "bot_actions"`);
  }
}
