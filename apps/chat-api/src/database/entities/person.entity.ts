import { Column, Entity, PrimaryColumn } from 'typeorm';

@Entity('people')
export class PersonEntity {
  @PrimaryColumn({ type: 'uuid' })
  id: string;

  /** Sem espaços nas pontas e em minúsculas; índice único. */
  @Column({ type: 'text', unique: true })
  email: string;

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

  @Column({ type: 'text', name: 'password_hash' })
  passwordHash: string;

  @Column({ type: 'boolean', name: 'is_admin', default: false })
  isAdmin: boolean;

  @Column({ type: 'boolean', name: 'has_data_permission', default: false })
  hasDataPermission: boolean;

  @Column({ type: 'timestamptz', name: 'created_at', default: () => 'now()' })
  createdAt: Date;

  @Column({ type: 'timestamptz', name: 'updated_at', default: () => 'now()' })
  updatedAt: Date;
}
