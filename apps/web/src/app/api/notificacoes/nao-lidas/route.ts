import { clearSessionCookie } from "@/server/chat-api";
import { getUnreadNotifications } from "@/server/notifications";

/** As notificações não lidas do membro da sessão, no total e por aba (LLD, seção 8, "Cliente"). */
export async function GET() {
  const result = await getUnreadNotifications();
  switch (result.kind) {
    case "ok": {
      const { todas, mencoes, diretas } = result.data;
      return Response.json({ todas, mencoes, diretas });
    }
    case "invalid-session":
      await clearSessionCookie();
      return Response.json({ error: { code: "sessao_invalida" } }, { status: 401 });
    case "unavailable":
      return Response.json({ error: { code: "indisponivel" } }, { status: 503 });
    default:
      return Response.json({ error: { code: result.code } }, { status: result.status });
  }
}
