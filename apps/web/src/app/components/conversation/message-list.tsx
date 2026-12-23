"use client";

import type { ChatMessage } from "chat-events";
import { ArrowDown, Copy, CornerUpLeft, Pencil, Trash2 } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { AgentAvatar } from "@/app/components/agent/agent-avatar";
import { AgentDisconnectedNotice } from "@/app/components/agent/agent-disconnected-notice";
import { AgentRequestError } from "@/app/components/agent/agent-request-error";
import { AgentTag } from "@/app/components/agent/agent-tag";
import { AgentText } from "@/app/components/agent/agent-text";
import { MessageEditor } from "@/app/components/conversation/message-editor";
import { MessageActions, type MessageAction } from "@/app/components/conversation/message-actions";
import { MessageText } from "@/app/components/conversation/message-text";
import { Avatar } from "@/app/components/ui/avatar";
import { Button } from "@/app/components/ui/button";
import { Spinner } from "@/app/components/ui/spinner";
import { StatusEmoji } from "@/app/components/ui/status-emoji";
import { cn } from "@/app/utils/cn";
import { useMounted } from "@/app/utils/use-mounted";
import { useNow } from "@/app/utils/use-now";
import { copyText } from "@/lib/clipboard";
import type { AgentNotice } from "@/lib/agents";
import { useMember } from "@/lib/live-profiles";
import { canEdit, formatTime, groupByDay } from "@/lib/messages";

/** A folga, em pixels, em que a rolagem ainda conta como "no fim". */
const BOTTOM_SLACK = 24;
/** A distância do começo, em pixels, a partir da qual a rolagem pede a página anterior. */
const TOP_TRIGGER = 48;

/** As ações da mensagem, na ordem da barra e do menu. A mensagem apagada não tem nenhuma. */
function actionsOf(
  message: ChatMessage,
  handlers: {
    onQuote?: (message: ChatMessage) => void;
    onEdit?: (message: ChatMessage) => void;
    onDelete?: (message: ChatMessage) => void;
  },
  canEditNow: boolean,
): MessageAction[] {
  if (message.apagada) return [];
  const { onQuote, onEdit, onDelete } = handlers;
  return [
    ...(onQuote ? [{ id: "quote", label: "Citar", icon: CornerUpLeft, onSelect: () => onQuote(message) }] : []),
    {
      id: "copy",
      label: "Copiar texto",
      icon: Copy,
      onSelect: async () => {
        if (await copyText(message.texto)) toast.success("Texto copiado");
        else toast.error("Não foi possível copiar o texto");
      },
    },
    ...(onEdit && canEditNow ? [{ id: "edit", label: "Editar", icon: Pencil, onSelect: () => onEdit(message) }] : []),
    // Apagar só no menu: a barra tem os atalhos que não destroem nada.
    ...(onDelete && canEditNow
      ? [{ id: "delete", label: "Apagar", icon: Trash2, tone: "danger" as const, quick: false, onSelect: () => onDelete(message) }]
      : []),
  ];
}

/** A edição em andamento: qual mensagem, se está salvando, o erro da última tentativa e o que fazer ao salvar ou cancelar. */
export interface EditingState {
  messageId: string;
  pending: boolean;
  error?: string;
  onSave: (text: string) => void;
  onCancel: () => void;
}

/** A mensagem que esta cita: autor e trecho, e leva até a original. Se a original foi apagada, só o aviso. */
function QuoteLink({ quote, onGoTo }: { quote: NonNullable<ChatMessage["citacao"]>; onGoTo?: (id: string) => void }) {
  const style = "flex min-w-0 items-center gap-1 pb-0.5 text-small text-fg-muted";
  const icon = <CornerUpLeft size={12} aria-hidden className="shrink-0" />;
  const author = useMember(quote.autor.id, quote.autor.nome, quote.autor.emoji);
  if (quote.apagada) {
    return (
      <p className={style}>
        {icon}
        <span className="truncate italic">Mensagem apagada</span>
      </p>
    );
  }
  return (
    <button
      type="button"
      onClick={() => onGoTo?.(quote.id)}
      className={cn(style, "w-full cursor-pointer text-left hover:text-fg hover:underline")}
    >
      {icon}
      {/* O nome do botão é a frase inteira (o autor visível sai do nome para não repetir), e o trecho continua sendo lido. */}
      <span className="sr-only">{`Ir para a mensagem de ${author.nome}. `}</span>
      <span aria-hidden className="shrink-0 font-bold">
        {author.nome}
      </span>
      <StatusEmoji emoji={author.emoji} />
      <span className="truncate">{quote.trecho}</span>
    </button>
  );
}

function MessageItem({
  message,
  mounted,
  currentMemberId,
  onQuote,
  onEdit,
  onDelete,
  editing,
  onGoToMessage,
  highlighted,
  notices,
}: {
  highlighted: boolean;
  notices?: AgentNotice[];
  message: ChatMessage;
  mounted: boolean;
  currentMemberId?: string;
  onQuote?: (message: ChatMessage) => void;
  onEdit?: (message: ChatMessage) => void;
  onDelete?: (message: ChatMessage) => void;
  editing?: EditingState;
  onGoToMessage?: (id: string) => void;
}) {
  const isEditing = editing?.messageId === message.id;
  // O prazo depende da hora de agora: só depois da hidratação, para o HTML do servidor não divergir do navegador.
  const now = useNow();
  const canEditNow = now !== null && canEdit(message, currentMemberId, now);
  const mentionsMe = message.mencoes.some((mention) => mention.id === currentMemberId);
  const author = useMember(message.autor.id, message.autor.nome, message.autor.emoji);
  // A mensagem de um agente: AgentAvatar, AgentTag e AgentText, e só Citar e Copiar texto nas ações.
  const isBot = message.autor.bot === true;
  return (
    <li
      id={`mensagem-${message.id}`}
      tabIndex={-1}
      data-destacada={highlighted || undefined}
      className={cn(
        "group/message relative flex gap-3 px-4 py-1",
        // Tom `highlighted`: a que menciona quem lê e a de destino (citação ou notificação).
        mentionsMe || highlighted ? "border-l-4 border-highlight-border bg-highlight-bg" : "hover:bg-surface-subtle focus-within:bg-surface-subtle",
      )}
    >
      {isBot ? <AgentAvatar /> : <Avatar name={author.nome} />}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-baseline gap-2">
          <span className="text-body font-black text-fg">{author.nome}</span>
          {isBot ? <AgentTag /> : <StatusEmoji emoji={author.emoji} />}
          {/* A hora vem do fuso do navegador: só depois da hidratação, para não divergir do HTML do servidor. */}
          <time dateTime={message.criada_em} className="text-caption text-fg-muted">
            {mounted ? formatTime(new Date(message.criada_em)) : ""}
          </time>
        </div>
        {message.citacao && <QuoteLink quote={message.citacao} onGoTo={onGoToMessage} />}
        {message.apagada ? (
          <p className="text-body text-fg-muted">Mensagem apagada</p>
        ) : isEditing ? (
          <MessageEditor initial={message.texto} error={editing.error} pending={editing.pending} onSave={editing.onSave} onCancel={editing.onCancel} />
        ) : isBot ? (
          <AgentText text={message.texto} />
        ) : (
          <p className="text-body break-words whitespace-pre-wrap text-fg">
            <MessageText text={message.texto} mentions={message.mencoes} currentMemberId={currentMemberId} />
            {message.editada_em && <span className="text-caption text-fg-muted"> (editada)</span>}
          </p>
        )}
        {!message.apagada &&
          notices?.map((notice) =>
            notice.tipo === "desconectado" ? (
              <AgentDisconnectedNotice key={`${notice.tipo}-${notice.agente.id}`} agent={notice.agente} memberId={currentMemberId} />
            ) : (
              <AgentRequestError key={`${notice.tipo}-${notice.agente.id}`} tipo={notice.tipo} agent={notice.agente} />
            ),
          )}
      </div>
      {!isEditing && (
        <MessageActions actions={actionsOf(message, isBot ? { onQuote } : { onQuote, onEdit, onDelete }, canEditNow)} />
      )}
    </li>
  );
}

/** O topo da lista: carregar anteriores (por botão e por rolagem), carregando, falha com nova tentativa ou o começo da conversa. */
function HistoryTop({
  hasMore,
  loading,
  failed,
  onLoadOlder,
}: {
  hasMore: boolean;
  loading: boolean;
  failed: boolean;
  onLoadOlder: () => void;
}) {
  if (!hasMore) {
    return <p className="px-4 py-2 text-center text-small text-fg-muted">Início da conversa</p>;
  }
  if (loading) {
    return (
      <div role="status" aria-label="Carregando mensagens anteriores" className="flex justify-center py-2 text-fg-muted">
        <Spinner />
      </div>
    );
  }
  if (failed) {
    return (
      <div role="alert" className="flex flex-col items-center gap-2 px-4 py-2 text-small text-danger-fg">
        <p>Não foi possível carregar as mensagens anteriores.</p>
        <Button size="sm" variant="secondary" onClick={onLoadOlder}>
          Tentar de novo
        </Button>
      </div>
    );
  }
  return (
    <div className="flex justify-center py-2">
      <Button size="sm" variant="ghost" onClick={onLoadOlder}>
        Carregar mensagens anteriores
      </Button>
    </div>
  );
}

/**
 * Lista das mensagens, da mais antiga para a mais nova, com o divisor de cada dia. Cuida da rolagem (LLD, "Cliente",
 * "Leituras e tempo real"): segue no fim quando já estava no fim, não se move quando a pessoa lê o histórico (e então
 * mostra "Novas mensagens"), mantém a posição quando a página anterior chega e pede essa página ao chegar ao começo.
 */
export function MessageList({
  messages,
  intro,
  hasMore = false,
  loadingOlder = false,
  loadError = false,
  onLoadOlder = () => {},
  onAtBottomChange = () => {},
  currentMemberId,
  onQuote,
  onEdit,
  onDelete,
  editing,
  onGoToMessage,
  highlightedId,
  agentNotices,
}: {
  messages: ChatMessage[];
  intro: React.ReactNode;
  hasMore?: boolean;
  loadingOlder?: boolean;
  loadError?: boolean;
  onLoadOlder?: () => void;
  onAtBottomChange?: (atBottom: boolean) => void;
  /** O membro da sessão: a menção a ele ganha a cor própria. */
  currentMemberId?: string;
  /** Escolher "Citar" numa mensagem; sem isto, a ação não aparece. */
  onQuote?: (message: ChatMessage) => void;
  /** Escolher "Editar" numa mensagem do próprio membro, dentro do prazo; sem isto, a ação não aparece. */
  onEdit?: (message: ChatMessage) => void;
  /** Escolher "Apagar" (só no menu) numa mensagem do próprio membro, dentro do prazo; sem isto, a ação não aparece. */
  onDelete?: (message: ChatMessage) => void;
  /** A edição em andamento, se houver: a mensagem mostra o editor no lugar do texto. */
  editing?: EditingState;
  /** Clicar na citação: ir até a mensagem original. */
  onGoToMessage?: (id: string) => void;
  /** A mensagem a que a pessoa foi levada. */
  highlightedId?: string | null;
  /** Por id de mensagem, os avisos do agente (desconectado, não recebeu, limite): abaixo dela, só para quem a enviou. */
  agentNotices?: Record<string, AgentNotice[]>;
}) {
  const mounted = useMounted();
  const scroller = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const previous = useRef<{ first?: string; last?: string; height: number }>({ height: 0 });
  const [hasNew, setHasNew] = useState(false);

  useLayoutEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const first = messages[0]?.id;
    const last = messages[messages.length - 1]?.id;
    const seen = previous.current;
    if (seen.first !== undefined && first !== seen.first && last === seen.last) {
      // A página anterior chegou: o que já estava na tela fica onde estava.
      element.scrollTop += element.scrollHeight - seen.height;
    } else if (last !== seen.last) {
      if (seen.last === undefined || atBottom.current) element.scrollTop = element.scrollHeight;
      else setHasNew(true);
    }
    previous.current = { first, last, height: element.scrollHeight };
  }, [messages]);

  function handleScroll(event: React.UIEvent<HTMLDivElement>) {
    const element = event.currentTarget;
    const bottom = element.scrollHeight - element.scrollTop - element.clientHeight < BOTTOM_SLACK;
    if (bottom !== atBottom.current) {
      atBottom.current = bottom;
      onAtBottomChange(bottom);
    }
    if (bottom) setHasNew(false);
    if (element.scrollTop < TOP_TRIGGER && hasMore && !loadingOlder && !loadError) onLoadOlder();
  }

  function jumpToBottom() {
    const element = scroller.current;
    if (element) element.scrollTop = element.scrollHeight;
    if (!atBottom.current) onAtBottomChange(true);
    atBottom.current = true;
    setHasNew(false);
  }

  const groups = mounted ? groupByDay(messages, new Date()) : [{ key: "todas", label: "", messages }];

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      {/* `tabIndex`: a região rola, e quem usa só o teclado precisa chegar nela para ler o histórico (axe: scrollable-region-focusable). */}
      <div
        ref={scroller}
        role="log"
        aria-label="Mensagens"
        aria-live="polite"
        tabIndex={0}
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto"
      >
        <div className="flex min-h-full flex-col justify-end py-4">
          {messages.length === 0 ? (
            intro
          ) : (
            <>
              <HistoryTop hasMore={hasMore} loading={loadingOlder} failed={loadError} onLoadOlder={onLoadOlder} />
              {groups.map((group) => (
                <section key={group.key} aria-label={group.label || undefined}>
                  {group.label && (
                    <div className="flex items-center gap-3 px-4 py-3" aria-hidden>
                      <hr className="flex-1 border-border-subtle" />
                      <span className="rounded-pill border border-border px-3 py-0.5 text-caption font-bold text-fg-muted">{group.label}</span>
                      <hr className="flex-1 border-border-subtle" />
                    </div>
                  )}
                  <ul>
                    {group.messages.map((message) => (
                      <MessageItem
                        key={message.id}
                        message={message}
                        mounted={mounted}
                        currentMemberId={currentMemberId}
                        onQuote={onQuote}
                        onEdit={onEdit}
                        onDelete={onDelete}
                        editing={editing}
                        onGoToMessage={onGoToMessage}
                        highlighted={message.id === highlightedId}
                        notices={agentNotices?.[message.id]}
                      />
                    ))}
                  </ul>
                </section>
              ))}
            </>
          )}
        </div>
      </div>
      {hasNew && (
        <button
          type="button"
          onClick={jumpToBottom}
          className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-pill bg-primary px-3 py-1 text-small font-bold text-on-primary shadow-2 transition-colors duration-100 hover:bg-primary-hover active:bg-primary-active"
        >
          <ArrowDown size={14} aria-hidden />
          Novas mensagens
        </button>
      )}
    </div>
  );
}
