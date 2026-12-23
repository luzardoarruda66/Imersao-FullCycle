import { Check, Column, Entity, PrimaryColumn } from 'typeorm';

export const PERSON_TYPES = ['membro', 'bot'] as const;
export type PersonType = (typeof PERSON_TYPES)[number];
/** Os dois tipos de pessoa, para consulta e regra; a lista de origem é `PERSON_TYPES`. */
export const MEMBER_TYPE = PERSON_TYPES[0];
export const BOT_TYPE = PERSON_TYPES[1];

/**
 * Membros e bots dos agentes (F1-08). O bot não tem e-mail nem senha, e o membro não tem agente nem descrição:
 * `people_shape_check` garante as duas formas.
 */
@Entity('people')
@Check('people_type_check', `"type" IN (${PERSON_TYPES.map((type) => `'${type}'`).join(', ')})`)
@Check(
  'people_shape_check',
  `("type" = '${MEMBER_TYPE}' AND "email" IS NOT NULL AND "password_hash" IS NOT NULL AND "agent_id" IS NULL AND "description" IS NULL) OR ("type" = '${BOT_TYPE}' AND "email" IS NULL AND "password_hash" IS NULL AND "agent_id" IS NOT NULL AND "description" IS NOT NULL)`,
)
export class PersonEntity {
  @PrimaryColumn({ type: 'uuid' })
  id: string;

  @Column({ type: 'text', default: MEMBER_TYPE })
  type: PersonType;

  /** Sem espaços nas pontas e em minúsculas; índice único. Vazio só no bot. */
  @Column({ type: 'text', unique: true, nullable: true })
  email: string | null;

  @Column({ type: 'text' })
  name: string;

  /** O @usuário, sem o `@`: gravado em minúsculas, obrigatório e único (LLD, "Dados"). */
  @Column({ type: 'text', unique: true })
  username: string;

  /** Cargo, telefone, emoji e mensagem de status: opcionais, editados pelo próprio membro (F1-07). */
  @Column({ type: 'text', name: 'job_title', nullable: true })
  jobTitle: string | null;

  @Column({ type: 'text', nullable: true })
  phone: string | null;

  @Column({ type: 'text', name: 'status_text', nullable: true })
  statusText: string | null;

  @Column({ type: 'text', name: 'status_emoji', nullable: true })
  statusEmoji: string | null;

  /** A pessoa se marcou como ausente: prevalece sobre as conexões, até ela desfazer. */
  @Column({ type: 'boolean', name: 'manual_away', default: false })
  manualAway: boolean;

  /** Vazio só no bot. */
  @Column({ type: 'text', name: 'password_hash', nullable: true })
  passwordHash: string | null;

  /** Id do agente no catálogo; só no bot. */
  @Column({ type: 'text', name: 'agent_id', unique: true, nullable: true })
  agentId: string | null;

  /** Descrição do agente; só no bot. */
  @Column({ type: 'text', nullable: true })
  description: string | null;

  /** Estado de conexão do bot; sempre falso no membro. */
  @Column({ type: 'boolean', default: false })
  connected: boolean;

  /** Marca "fora do catálogo" do bot; sempre falsa no membro. */
  @Column({ type: 'boolean', name: 'out_of_catalog', default: false })
  outOfCatalog: boolean;

  @Column({ type: 'boolean', name: 'is_admin', default: false })
  isAdmin: boolean;

  @Column({ type: 'boolean', name: 'has_data_permission', default: false })
  hasDataPermission: boolean;

  @Column({ type: 'timestamptz', name: 'created_at', default: () => 'now()' })
  createdAt: Date;

  @Column({ type: 'timestamptz', name: 'updated_at', default: () => 'now()' })
  updatedAt: Date;
}
