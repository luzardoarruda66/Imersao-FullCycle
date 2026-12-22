import { z } from 'zod';

/** O corpo de `PUT /v1/agentes/:id/conexao`: só o estado pedido. */
export const connectionSchema = z.object({ conectado: z.boolean() }).strict();
export type ConnectionDto = z.infer<typeof connectionSchema>;
