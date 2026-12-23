import { z } from 'zod';
import { isValidUsername, normalizeUsername, USERNAME_FORMAT_MESSAGE } from '../accounts/username-rule.js';
import { AGENT_DESCRIPTION_MAX, CATALOG_MAX, PERSON_NAME_MAX } from '../config/values.js';

/** O id do agente segue o formato do @usuário, sem normalização: o catálogo já o manda na forma gravada. */
const agentId = z.string().refine(isValidUsername, USERNAME_FORMAT_MESSAGE);
/** O @usuário do bot: aparado, minúsculas e sem `@` inicial, como o de um membro. */
const username = z.string().transform(normalizeUsername).refine(isValidUsername, USERNAME_FORMAT_MESSAGE);

const entrySchema = z.object({
  id: agentId,
  nome: z.string().trim().min(1).max(PERSON_NAME_MAX),
  usuario: username,
  descricao: z.string().trim().min(1).max(AGENT_DESCRIPTION_MAX),
});

/** O catálogo inteiro do Serviço de agentes (`PUT /v1/bot/catalogo`); id e @ não se repetem na lista. */
export const catalogSchema = z.object({
  agentes: z
    .array(entrySchema)
    .max(CATALOG_MAX)
    .superRefine((entries, ctx) => {
      for (const field of ['id', 'usuario'] as const) {
        const seen = new Set<string>();
        entries.forEach((entry, index) => {
          if (seen.has(entry[field])) ctx.addIssue({ code: 'custom', path: [index, field], message: `${field} repetido no catálogo.` });
          seen.add(entry[field]);
        });
      }
    }),
});
export type CatalogDto = z.infer<typeof catalogSchema>;
export type CatalogEntry = CatalogDto['agentes'][number];
