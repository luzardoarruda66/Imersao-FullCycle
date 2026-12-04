import { notificationTabSchema } from "chat-events";
import { clearSessionCookie } from "@/server/chat-api";
import { getNotifications } from "@/server/notifications";

/**
 * Uma página de Atividade (LLD, seção 8, "Cliente"): repassa o cookie à API do chat, que confere a sessão e só devolve
 * as notificações de quem pede. Uma sessão que a API não reconhece apaga o cookie velho e responde 401.
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const tabs = params.getAll("aba");
  const anchors = params.getAll("antes");
  const tab = notificationTabSchema.safeParse(tabs[0] ?? "todas");
  // Parâmetro repetido ou aba desconhecida é entrada malformada: nem chega à API.
  if (tabs.length > 1 || anchors.length > 1 || !tab.success) return Response.json({ error: { code: "dados_invalidos" } }, { status: 400 });

  const result = await getNotifications(tab.data, anchors[0] || undefined);
  switch (result.kind) {
    case "ok":
      return Response.json({ notificacoes: result.data.notificacoes, tem_mais: result.data.tem_mais });
    case "invalid-session":
      await clearSessionCookie();
      return Response.json({ error: { code: "sessao_invalida" } }, { status: 401 });
    case "unavailable":
      return Response.json({ error: { code: "indisponivel" } }, { status: 503 });
    default:
      return Response.json({ error: { code: result.code } }, { status: result.status });
  }
}
