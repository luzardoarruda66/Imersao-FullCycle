import { notificationTabSchema } from 'chat-events';
import { z } from 'zod';

/** A aba e a âncora da lista: `antes` é o id de uma notificação de quem pede. */
export const listNotificationsSchema = z.object({
  aba: notificationTabSchema.default('todas'),
  antes: z
    .uuid()
    .transform((value) => value.toLowerCase())
    .optional(),
});
export type ListNotificationsDto = z.infer<typeof listNotificationsSchema>;

/** A mais recente que o cliente viu: o "marcar tudo" vai dela para trás. */
export const readAllSchema = z.object({ ate: z.uuid().transform((value) => value.toLowerCase()) });
export type ReadAllDto = z.infer<typeof readAllSchema>;
