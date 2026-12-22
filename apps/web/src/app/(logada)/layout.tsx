import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { SessionError } from "@/app/components/auth/session-error";
import { ActivityAlerts } from "@/app/components/activity/activity-alerts";
import { BrowserNotifier } from "@/app/components/activity/browser-notifier";
import { RealtimeConnection } from "@/app/components/realtime/realtime-connection";
import { Rail } from "@/app/components/workspace-nav/rail";
import { Sidebar } from "@/app/components/workspace-nav/sidebar";
import { getAgents } from "@/server/agents";
import { getConversationList } from "@/server/conversations";
import { getSessionState } from "@/server/session";

export default function LoggedLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<div className="flex-1 bg-surface" />}>
      <Shell>{children}</Shell>
    </Suspense>
  );
}

/** Casca logada: Rail com o menu do usuário, a lateral com as conversas e a conexão em tempo real da aba. */
async function Shell({ children }: { children: React.ReactNode }) {
  // Página por requisição: sem isto o Next acusa `Date.now()` instável na pré-renderização da casca.
  await connection();
  const session = await getSessionState();
  // Cookie que a API não reconhece: a rota apaga o cookie e manda para "Entrar".
  if (session.kind === "none") redirect("/sessao-encerrada?para=/");
  if (session.kind === "unavailable") return <SessionError />;

  const [list, agents] = await Promise.all([getConversationList(), getAgents()]);
  if (list.kind === "invalid-session" || agents.kind === "invalid-session") redirect("/sessao-encerrada?para=/");
  // Sem a lista, a lateral mostra o erro e "Tentar de novo"; sem os agentes, a seção mostra só a ação ("Lista
  // indisponível"). A queda da API não tira ninguém da sessão.

  return (
    <div className="flex h-screen">
      <RealtimeConnection />
      <ActivityAlerts />
      <BrowserNotifier />
      <Rail profile={session.member.perfil} markedAway={session.member.ausente_manual} />
      <Sidebar
        list={list.kind === "ok" ? list.data : null}
        agents={agents.kind === "ok" ? agents.data : null}
        memberId={session.member.id}
        administrador={session.member.administrador}
      />
      <main className="flex min-w-0 flex-1 flex-col bg-surface">
        {children}
      </main>
    </div>
  );
}
