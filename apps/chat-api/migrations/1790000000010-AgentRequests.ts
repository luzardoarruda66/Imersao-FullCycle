import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Os pedidos ao agente (F1-08, "Pedido na mensagem"; LLD, "Dados"). A tabela nasce vazia: mensagens antigas que
 * mencionavam o @ de um agente não ganham pedido. As três restrições são escritas à mão, como as de `people`.
 */
export class AgentRequests1790000000010 implements MigrationInterface {
  name = 'AgentRequests1790000000010';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE "agent_requests" (
      "id" uuid NOT NULL,
      "message_id" uuid NOT NULL,
      "bot_id" uuid NOT NULL,
      "requester_id" uuid NOT NULL,
      "conversation_id" uuid NOT NULL,
      "state" text NOT NULL DEFAULT 'aberto',
      "refusal_reason" text,
      "created_at" timestamptz NOT NULL DEFAULT now(),
      "closed_at" timestamptz,
      "updated_at" timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT "agent_requests_pk" PRIMARY KEY ("id"),
      CONSTRAINT "UQ_agent_requests_message_bot" UNIQUE ("message_id", "bot_id"),
      CONSTRAINT "agent_requests_state_check" CHECK ("state" IN ('aberto', 'respondido', 'falhou', 'recusado', 'cancelado', 'expirado')),
      CONSTRAINT "agent_requests_reason_check" CHECK (("state" = 'recusado') = ("refusal_reason" IS NOT NULL) AND ("refusal_reason" IS NULL OR "refusal_reason" IN ('nao_recebido', 'limite'))),
      CONSTRAINT "agent_requests_closed_check" CHECK (("state" = 'aberto') = ("closed_at" IS NULL)),
      CONSTRAINT "agent_requests_message_fk" FOREIGN KEY ("message_id") REFERENCES "messages" ("id") ON DELETE CASCADE,
      CONSTRAINT "agent_requests_bot_fk" FOREIGN KEY ("bot_id") REFERENCES "people" ("id") ON DELETE CASCADE,
      CONSTRAINT "agent_requests_requester_fk" FOREIGN KEY ("requester_id") REFERENCES "people" ("id") ON DELETE CASCADE,
      CONSTRAINT "agent_requests_conversation_fk" FOREIGN KEY ("conversation_id") REFERENCES "conversations" ("id") ON DELETE CASCADE
    )`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "agent_requests"`);
  }
}
