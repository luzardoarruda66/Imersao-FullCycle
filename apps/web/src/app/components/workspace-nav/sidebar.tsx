"use client";

import { Hash, Lock, SquarePen } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import useSWR from "swr";
import { SidebarAgents } from "@/app/components/agent/sidebar-agents";
import { CreateChannelDialog } from "@/app/components/conversation/create-channel-dialog";
import { PeopleSearchDialog } from "@/app/components/conversation/people-search-dialog";
import { ConnectionIndicator } from "@/app/components/realtime/connection-indicator";
import { Button } from "@/app/components/ui/button";
import { CountBadge } from "@/app/components/ui/count-badge";
import { PresenceAvatar } from "@/app/components/ui/presence-dot";
import { StatusEmoji } from "@/app/components/ui/status-emoji";
import { cn } from "@/app/utils/cn";
import type { AgentList } from "@/lib/agents";
import { conversationPath, type ConversationList, type ConversationListItem } from "@/lib/conversations";
import { useMember } from "@/lib/live-profiles";
import { isReadingConversation } from "@/lib/open-conversation";
import { getRealtimeClient } from "@/lib/realtime/realtime";
import { badgeSuffix, setCounts } from "@/lib/unread";
import { SidebarAction } from "./sidebar-action";
import { SIDEBAR_ROW as ROW, SidebarSection as Section } from "./sidebar-section";

function ConversationLink({ conversation }: { conversation: ConversationListItem }) {
  const active = usePathname() === conversationPath(conversation.id);
  const Icon = conversation.tipo === "canal_privado" ? Lock : Hash;
  const unread = conversation.nao_lidas > 0 || conversation.mencoes > 0;
  const { nome, emoji } = useMember(conversation.pessoa_id, conversation.nome, conversation.emoji);
  return (
    <Link
      href={conversationPath(conversation.id)}
      aria-current={active ? "page" : undefined}
      className={cn(
        ROW,
        active ? "bg-sidebar-active text-sidebar-on-active" : "text-sidebar-fg hover:bg-sidebar-hover",
        unread && !active && "font-black text-sidebar-fg-strong",
      )}
    >
      {conversation.tipo === "direta" ? (
        <PresenceAvatar personId={conversation.pessoa_id} name={nome} presence={conversation.presenca} size="xs" backdrop="sidebar" />
      ) : (
        <Icon size={16} aria-hidden />
      )}
      {/* Os selos são só visuais; o texto `sr-only` diz as contagens por extenso e faz parte do nome acessível (não é `aria-label`, que contrariaria o texto visível: WCAG 2.5.3). */}
      <span className="flex min-w-0 flex-1 items-center gap-1.5">
        <span className="truncate">{nome}</span>
        <StatusEmoji emoji={emoji} />
        <span className="sr-only">{badgeSuffix(conversation.nao_lidas, conversation.mencoes)}</span>
      </span>
      <CountBadge count={conversation.mencoes} tone="mention" />
      <CountBadge count={conversation.nao_lidas} />
    </Link>
  );
}

/** Quando uma conversa passa a ser vista pela pessoa (canal novo, conversa direta, convite), a lista é relida. */
function RefreshOnNewConversation() {
  const router = useRouter();
  useEffect(() => getRealtimeClient().subscribe("conversa_visivel", () => router.refresh()), [router]);
  return null;
}

const LIST_KEY = "conversas";

/**
 * A lista no cache do SWR (LLD, "Cliente", "Leituras e tempo real"): nasce da leitura do servidor, e cada evento a
 * atualiza direto, sem nova requisição. Uma lista nova do servidor (a página foi relida) substitui a do cache.
 */
function useConversationList(initial: ConversationList | null) {
  const { data, mutate } = useSWR<ConversationList | null>(LIST_KEY, null, { fallbackData: initial });
  useEffect(() => {
    // Uma releitura pode ter saído antes de a leitura da conversa aberta ser gravada: ela não ganha selo.
    const open = initial && [...initial.canais_publicos, ...initial.canais_privados, ...initial.diretas].find((item) => isReadingConversation(item.id));
    void mutate(initial && open ? setCounts(initial, open.id, { nao_lidas: 0, mencoes: 0 }) : initial, { revalidate: false });
  }, [initial, mutate]);
  useEffect(() => {
    const client = getRealtimeClient();
    const offCreated = client.subscribe("mensagem_criada", (event) => {
      const { conversa_id, contagens } = event.dados;
      // A conversa que a aba está lendo não mostra selo novo enquanto a leitura viaja ao servidor.
      const counts = isReadingConversation(conversa_id) ? { nao_lidas: 0, mencoes: 0 } : contagens;
      void mutate((current) => (current ? setCounts(current, conversa_id, counts) : current), { revalidate: false });
    });
    const offRead = client.subscribe("contagem_atualizada", (event) => {
      const { conversa_id, nao_lidas, mencoes } = event.dados;
      void mutate((current) => (current ? setCounts(current, conversa_id, { nao_lidas, mencoes }) : current), { revalidate: false });
    });
    return () => {
      offCreated();
      offRead();
    };
  }, [mutate]);
  return data ?? null;
}

/**
 * Lateral da casca (component `Sidebar`): canais públicos e privados, conversas diretas, os agentes e as ações de
 * criar e de buscar pessoas. `administrador` é o papel da sessão, usado só quando a lista de agentes não veio.
 */
export function Sidebar({
  list: serverList,
  agents,
  memberId,
  administrador,
}: {
  list: ConversationList | null;
  agents: AgentList | null;
  memberId: string;
  administrador: boolean;
}) {
  const list = useConversationList(serverList);
  const pathname = usePathname();
  const router = useRouter();
  const [retrying, startRetry] = useTransition();
  const [createOpen, setCreateOpen] = useState(false);
  const [directOpen, setDirectOpen] = useState(false);
  const [lastPath, setLastPath] = useState(pathname);
  // Abrir uma conversa (a ação redireciona para ela) fecha o diálogo que a abriu.
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setCreateOpen(false);
    setDirectOpen(false);
  }

  const channels = list ? [...list.canais_publicos, ...list.canais_privados].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR", { sensitivity: "base" })) : [];

  return (
    <aside aria-label="Conversas" className="flex w-sidebar shrink-0 flex-col bg-sidebar text-sidebar-fg">
      <RefreshOnNewConversation />
      <div className="flex h-header shrink-0 items-center justify-between border-b border-sidebar-border px-4">
        <span className="text-title font-black text-sidebar-fg-strong">Full Cycle</span>
        <button
          type="button"
          aria-label="Nova conversa"
          onClick={() => setDirectOpen(true)}
          className="flex size-7 items-center justify-center rounded-control text-sidebar-fg transition-colors duration-100 hover:bg-sidebar-hover"
        >
          <SquarePen size={18} aria-hidden />
        </button>
      </div>
      <nav aria-label="Lista de conversas" className="flex flex-1 flex-col gap-4 overflow-y-auto px-2 py-3">
        {list === null ? (
          <div role="alert" className="flex flex-col items-start gap-2 px-2 text-small">
            <p>Não foi possível carregar suas conversas.</p>
            <Button size="sm" variant="secondary" loading={retrying} onClick={() => startRetry(() => router.refresh())}>
              Tentar de novo
            </Button>
          </div>
        ) : (
          <>
            <Section title="Canais">
              {channels.map((channel) => (
                <li key={channel.id}>
                  <ConversationLink conversation={channel} />
                </li>
              ))}
              <li>
                <SidebarAction mode="add_channel" opensDialog onClick={() => setCreateOpen(true)} />
              </li>
            </Section>
            <Section title="Conversas diretas">
              {list.diretas.map((direct) => (
                <li key={direct.id}>
                  <ConversationLink conversation={direct} />
                </li>
              ))}
              <li>
                <SidebarAction mode="new_dm" opensDialog onClick={() => setDirectOpen(true)} />
              </li>
            </Section>
          </>
        )}
        <SidebarAgents initial={agents} memberId={memberId} sessionAdmin={administrador} />
      </nav>
      <ConnectionIndicator />
      <CreateChannelDialog open={createOpen} onOpenChange={setCreateOpen} />
      <PeopleSearchDialog open={directOpen} onOpenChange={setDirectOpen} />
    </aside>
  );
}
