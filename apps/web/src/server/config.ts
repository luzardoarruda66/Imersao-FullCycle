import "server-only";
import { z } from "zod";

const schema = z.object({
  // Endereço da API do chat entre contêineres (`http://chat-api:3001` no Compose).
  CHAT_API_URL: z.url(),
  // Mesmo `Domain` que a API do chat põe no cookie; vazio no ambiente local.
  COOKIE_DOMAIN: z.string().default(""),
  // Endereço do Serviço de agentes entre contêineres (`http://agents:3002` no Compose), para onde o envio dispara os pedidos.
  AGENTS_URL: z.url(),
  // Credencial de serviço do BFF no Serviço de agentes (`Authorization: Bearer`); o mesmo valor do `agents`.
  SERVICE_TOKEN: z.string().min(32),
});

const parsed = schema.safeParse({
  CHAT_API_URL: process.env.CHAT_API_URL,
  COOKIE_DOMAIN: process.env.COOKIE_DOMAIN,
  AGENTS_URL: process.env.AGENTS_URL,
  SERVICE_TOKEN: process.env.SERVICE_TOKEN,
});
if (!parsed.success) {
  const names = parsed.error.issues.map((issue) => issue.path.join(".")).join(", ");
  throw new Error(`Variáveis de ambiente inválidas ou ausentes: ${names}`);
}

export const config = parsed.data;
