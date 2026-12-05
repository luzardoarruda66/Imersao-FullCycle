"use client";

import { AtSign, BellOff, MessageSquare, type LucideIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import useSWRInfinite from "swr/infinite";
import { Button } from "@/app/components/ui/button";
import { EmptyState } from "@/app/components/ui/empty-state";
import { Skeleton } from "@/app/components/ui/skeleton";
import { addNotification, belongsTo, markRead, notificationsUrl, removeNotification, updateNotification, type NotificationPage, type NotificationTab } from "@/lib/notifications";
import { getRealtimeClient } from "@/lib/realtime/realtime";
import { fetchJson, SessionEndedError } from "./fetch-json";
import { NotificationItem } from "./notification-item";

const EMPTY: Record<NotificationTab, { icon: LucideIcon; description: string }> = {
  todas: { icon: BellOff, description: "Menções, mensagens diretas e avisos de tarefas aparecem aqui assim que chegam." },
  mencoes: { icon: AtSign, description: "Quando alguém mencionar você com @, a mensagem aparece aqui." },
  diretas: { icon: MessageSquare, description: "Novas mensagens diretas aparecem aqui." },
};

function ListSkeleton() {
  return (
    <div role="status">
      <span className="sr-only">Carregando notificações</span>
      {Array.from({ length: 4 }, (_, index) => (
        <div key={index} className="flex gap-3 border-b border-border-subtle px-5 py-3">
          <Skeleton className="size-9 shrink-0" />
          <div className="flex flex-1 flex-col gap-2 py-1">
            <Skeleton className="h-3 w-56" />
            <Skeleton className="h-3 w-4/5" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** O relógio dos "há 5 min", que anda a cada minuto. */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/** A lista de uma aba, por páginas ancoradas na última carregada: mais itens chegam ao rolar até o fim ou pelo botão. */
export function NotificationList({ tab }: { tab: NotificationTab }) {
  const router = useRouter();
  const now = useNow();
  const end = useRef<HTMLDivElement>(null);
  const { data, error, isLoading, isValidating, size, setSize, mutate } = useSWRInfinite(
    (index, previous: NotificationPage | null) => {
      if (index === 0) return notificationsUrl(tab);
      const last = previous?.notificacoes.at(-1);
      return previous?.tem_mais && last ? notificationsUrl(tab, last.id) : null;
    },
    fetchJson<NotificationPage>,
    {
      revalidateOnFocus: false,
      // Os eventos que passam com a lista fora da tela não a alcançam: voltar a ela relê, mesmo logo depois da última leitura.
      dedupingInterval: 0,
      shouldRetryOnError: false,
      onError: (failure) => {
        // A sessão não vale mais: o BFF já apagou o cookie; reler a casca leva a "Entrar" (LLD, seção 8).
        if (failure instanceof SessionEndedError) router.refresh();
      },
    },
  );

  // O que muda nas notificações entra na lista sem pedir de novo; com a primeira leitura ainda a caminho, ela é refeita.
  useEffect(() => {
    const apply = (change: (pages: NotificationPage[]) => NotificationPage[]) =>
      void mutate((pages) => pages && change(pages), { revalidate: false }).then((pages) => {
        // Uma página que esvaziou com mais por vir perde a âncora da seguinte: a lista é relida.
        if (!pages || pages.some((page) => page.tem_mais && page.notificacoes.length === 0)) void mutate();
      });
    const client = getRealtimeClient();
    const offCreated = client.subscribe("notificacao_criada", (event) => {
      const { notificacao } = event.dados;
      if (belongsTo(tab, notificacao)) apply((pages) => addNotification(pages, notificacao));
    });
    const offUpdated = client.subscribe("notificacao_atualizada", (event) => apply((pages) => updateNotification(pages, tab, event.dados.notificacao)));
    const offRemoved = client.subscribe("notificacao_removida", (event) => apply((pages) => removeNotification(pages, event.dados.notificacao_id)));
    const offRead = client.subscribe("notificacoes_lidas", (event) => apply((pages) => markRead(pages, event.dados)));
    return () => {
      offCreated();
      offUpdated();
      offRemoved();
      offRead();
    };
  }, [tab, mutate]);

  const items = data?.flatMap((page) => page.notificacoes) ?? [];
  const hasMore = data?.at(-1)?.tem_mais ?? false;
  const loadingMore = isValidating && data !== undefined && data.length < size;

  useEffect(() => {
    const sentinel = end.current;
    if (!sentinel || !hasMore || loadingMore || error || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) void setSize((current) => current + 1);
    });
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, loadingMore, error, setSize, size]);

  if (isLoading) return <ListSkeleton />;
  if (!data) {
    return (
      <EmptyState
        title="Não foi possível carregar sua atividade"
        description="Verifique sua conexão e tente de novo."
        action={<Button onClick={() => mutate()}>Tentar de novo</Button>}
      />
    );
  }
  if (items.length === 0) return <EmptyState title="Tudo em dia" {...EMPTY[tab]} />;

  return (
    <>
      <ul aria-label="Notificações">
        {items.map((notification) => (
          <NotificationItem key={notification.id} notification={notification} now={now} />
        ))}
      </ul>
      {hasMore && (
        <div ref={end} className="flex flex-col items-center gap-2 px-5 py-3">
          {error && (
            <p role="alert" className="text-small text-fg-muted">
              Não foi possível carregar mais. Verifique sua conexão.
            </p>
          )}
          <Button variant="secondary" size="sm" loading={loadingMore} onClick={() => (error ? mutate() : setSize(size + 1))}>
            {error ? "Tentar de novo" : "Carregar mais"}
          </Button>
        </div>
      )}
    </>
  );
}
