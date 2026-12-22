import { z } from 'zod';
import { REFUSAL_REASONS } from '../database/entities/agent-request.entity.js';

/** O corpo de `POST /v1/pedidos/:id/recusa`: só o motivo. */
export const refusalSchema = z.object({ motivo: z.enum(REFUSAL_REASONS) }).strict();
export type RefusalDto = z.infer<typeof refusalSchema>;
