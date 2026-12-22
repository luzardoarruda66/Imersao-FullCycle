import { clearSessionCookie } from "@/server/chat-api";
import { getAgents } from "@/server/agents";

/**
 * A lista de agentes para o SWR (LLD, "Cliente", "Agentes no cliente"): repassa o cookie à API do chat e devolve a lista
 * que a camada `server/agents` já reduziu ao que a lateral e o diálogo mostram. Uma sessão que a API não reconhece apaga o cookie velho e responde 401.
 */
export async function GET() {
  const result = await getAgents();
  switch (result.kind) {
    case "ok":
      return Response.json(result.data);
    case "invalid-session":
      await clearSessionCookie();
      return Response.json({ error: { code: "sessao_invalida" } }, { status: 401 });
    case "unavailable":
      return Response.json({ error: { code: "indisponivel" } }, { status: 503 });
    default:
      return Response.json({ error: { code: "erro_na_leitura" } }, { status: 502 });
  }
}
