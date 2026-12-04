import { z } from 'zod';
import { JOB_TITLE_MAX, PERSON_NAME_MAX, PHONE_MAX, STATUS_EMOJIS, STATUS_TEXT_MAX } from '../config/values.js';

/** Um campo opcional: aparado; ausente ou vazio apaga o que havia. */
const optional = (max: number) => z.string().trim().max(max).default('');

/** O Perfil inteiro, como o próprio membro o edita. O @usuário e o e-mail não entram (são da operação). */
export const updateProfileSchema = z.object({
  nome: z.string().trim().min(1).max(PERSON_NAME_MAX),
  cargo: optional(JOB_TITLE_MAX),
  telefone: optional(PHONE_MAX),
  emoji: z.enum(['', ...STATUS_EMOJIS]).default(''),
  status: optional(STATUS_TEXT_MAX),
});
export type UpdateProfileDto = z.infer<typeof updateProfileSchema>;
