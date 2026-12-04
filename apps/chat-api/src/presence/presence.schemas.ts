import { z } from 'zod';

/** A marca manual: ligada (`ausente: true`) ou de volta ao automático. */
export const setPresenceSchema = z.object({ ausente: z.boolean() });
export type SetPresenceDto = z.infer<typeof setPresenceSchema>;
