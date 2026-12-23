"use client";

import type { ChatMessage } from "chat-events";
import { CornerUpLeft, SendHorizontal, X } from "lucide-react";
import { useActionState, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { unstable_rethrow } from "next/navigation";
import useSWR from "swr";
import { sendMessageAction, type SendMessageState } from "@/app/actions/conversations";
import { useCachedAgentList } from "@/app/components/agent/agent-list";
import { MentionList, mentionOptionId } from "@/app/components/conversation/mention-list";
import { IconButton } from "@/app/components/ui/icon-button";
import { cn } from "@/app/utils/cn";
import { StatusEmoji } from "@/app/components/ui/status-emoji";
import { useMember } from "@/lib/live-profiles";
import { excerptOf, SEND_FAILED } from "@/lib/messages";
import { agentNoticesOf, type AgentNotice } from "@/lib/agents";
import { activeMention, insertMention, matchesTerm, mentionChoices, type MentionOption } from "@/lib/mentions";
import { MESSAGE_OVER_LIMIT, MESSAGE_TEXT_MAX } from "@/lib/schemas";

const IDLE: SendMessageState = { status: "idle" };

/** Os participantes e agentes que a pessoa pode mencionar, pela rota do BFF; a leitura anterior é cancelada a cada digitação. */
async function fetchMentionable(url: string, signal: AbortSignal): Promise<MentionOption[]> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error("A busca falhou.");
  return ((await response.json()) as { pessoas: MentionOption[] }).pessoas;
}

function QuotingLabel({ author }: { author: ChatMessage["autor"] }) {
  const { nome, emoji } = useMember(author.id, author.nome, author.emoji);
  return (
    <span className="flex shrink-0 items-center gap-1 font-bold text-fg">
      Citando {nome}
      <StatusEmoji emoji={emoji} />
    </span>
  );
}

/**
 * Campo de envio (component `MessageComposer`): Enter envia, Shift+Enter quebra a linha, limite de 4.000 caracteres.
 * Se o envio falha, o texto fica no campo para tentar de novo sem digitar tudo, com o mesmo identificador de envio:
 * se a primeira tentativa chegou a gravar, a API não duplica a mensagem. Digitar `@` abre a lista dos
 * participantes da conversa e dos agentes conectados, ajustada pela lista de agentes do SWR quando chega
 * `agente_atualizado`, sem nova busca (setas, Enter ou Tab escolhem, Esc fecha); com a lista aberta e com resultado, Enter
 * escolhe em vez de enviar. Com uma citação, mostra "Citando <nome>" sobre o campo (Esc ou o botão cancelam) e leva o
 * `citacao_id` no envio.
 */
export function MessageComposer({
  conversationId,
  placeholder,
  onSent,
  onTyping,
  quote = null,
  onCancelQuote = () => {},
}: {
  conversationId: string;
  placeholder: string;
  /** A mensagem gravada e os avisos do agente abaixo dela: os desconectados e os pedidos recusados. */
  onSent: (message: ChatMessage, notices: AgentNotice[]) => void;
  /** A mensagem que a próxima vai citar; aparece sobre o campo e vai no envio como `citacao_id`. */
  quote?: ChatMessage | null;
  onCancelQuote?: () => void;
  /** Chamado quando a pessoa digita texto; quem usa limita a frequência. */
  onTyping?: () => void;
}) {
  const [text, setText] = useState("");
  const [caret, setCaret] = useState(0);
  const [activeIndex, setActiveIndex] = useState(0);
  // Esc fecha a lista para o `@` que estava aberto; digitar de novo a reabre.
  const [dismissedAt, setDismissedAt] = useState<number | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const pendingCaret = useRef<number | null>(null);
  const listId = useId();
  // Vale para uma mensagem: outro texto, outra citação ou outra conversa pedem outro, senão a API devolveria a antiga.
  const attempt = useRef<{ message: string; sendId: string } | null>(null);
  const [state, formAction, pending] = useActionState(
    async (previous: SendMessageState, formData: FormData): Promise<SendMessageState> => {
      const message = JSON.stringify([conversationId, String(formData.get("texto")).trim(), formData.get("citacao_id")]);
      if (attempt.current?.message !== message) attempt.current = { message, sendId: crypto.randomUUID() };
      formData.set("envio_id", attempt.current.sendId);
      // O fuso do navegador vai aos pedidos ao agente; lido no envio, e não no HTML, para não divergir do servidor.
      formData.set("fuso", Intl.DateTimeFormat().resolvedOptions().timeZone);
      let result: SendMessageState;
      try {
        result = await sendMessageAction(conversationId, previous, formData);
      } catch (error) {
        // O redirecionamento da sessão inválida também chega como erro, e é do Next.
        unstable_rethrow(error);
        return { status: "error", message: SEND_FAILED };
      }
      if (result.status === "sent") {
        attempt.current = null;
        setText("");
        onSent(result.message, agentNoticesOf(result.agentesDesconectados, result.pedidosRecusados));
      }
      return result;
    },
    IDLE,
  );

  const open = activeMention(text, caret);
  const listOpen = open !== null && dismissedAt !== open.start;
  const {
    data: found,
    error: mentionError,
    isLoading: mentionLoading,
  } = useSWR(
    listOpen ? `/api/conversas/${encodeURIComponent(conversationId)}/mencionaveis?busca=${encodeURIComponent(open.term)}` : null,
    async (url: string) => {
      inflight.current?.abort();
      inflight.current = new AbortController();
      const term = new URL(url, window.location.origin).searchParams.get("busca") ?? "";
      return { term, options: await fetchMentionable(url, inflight.current.signal) };
    },
    { revalidateOnFocus: false, shouldRetryOnError: false, keepPreviousData: true },
  );
  const inflight = useRef<AbortController | null>(null);
  // Enquanto a busca do termo atual não volta, a lista mostra a anterior só com quem ainda casa: sem isso, um Enter
  // rápido mencionaria uma pessoa que não tem a ver com o que foi digitado.
  const agents = useCachedAgentList();
  const answered = !listOpen || !found ? [] : found.term === open.term ? found.options : found.options.filter((p) => matchesTerm(p, open.term));
  const choices = listOpen && found ? mentionChoices(answered, agents, open.term) : answered;
  const active = Math.min(activeIndex, Math.max(choices.length - 1, 0));
  const activeId = choices[active] ? mentionOptionId(listId, choices[active]) : undefined;

  // Escolher "Citar" leva o foco ao campo, para escrever a resposta em seguida.
  const quoteId = quote?.id;
  useEffect(() => {
    if (quoteId) field.current?.focus();
  }, [quoteId]);

  // Depois de escolher, o cursor vai para o fim do @usuário inserido.
  useLayoutEffect(() => {
    if (pendingCaret.current === null) return;
    field.current?.setSelectionRange(pendingCaret.current, pendingCaret.current);
    pendingCaret.current = null;
  }, [text]);

  function choose(option: MentionOption) {
    if (!open) return;
    const next = insertMention(text, open, option.usuario);
    pendingCaret.current = next.caret;
    setText(next.text);
    setCaret(next.caret);
    setActiveIndex(0);
    field.current?.focus();
  }

  const overLimit = text.trim().length > MESSAGE_TEXT_MAX;
  const empty = text.trim().length === 0;
  const canSend = !empty && !overLimit && !pending;
  const error = overLimit ? MESSAGE_OVER_LIMIT : state.status === "error" ? state.message : undefined;

  return (
    <form ref={form} action={formAction} className="relative shrink-0 px-4 pb-4">
      {listOpen && (
        <MentionList
          id={listId}
          options={choices}
          activeIndex={active}
          status={mentionError ? "error" : mentionLoading ? "loading" : "ready"}
          onChoose={choose}
        />
      )}
      <div
        className={cn(
          "flex flex-col gap-1 overflow-hidden rounded-card border border-border-strong bg-surface px-3 py-2",
          quote && "pt-0",
          "focus-within:border-focus focus-within:ring-4 focus-within:ring-focus/30",
          error && "border-danger focus-within:border-danger focus-within:ring-danger/25",
        )}
      >
        {quote && (
          <div
            role="group"
            aria-label="Citação"
            className="-mx-3 flex items-center gap-2 border-b border-border-subtle bg-surface-subtle py-1 pr-1 pl-3"
          >
            <CornerUpLeft size={16} aria-hidden className="shrink-0 text-fg-muted" />
            <p className="flex min-w-0 flex-1 items-baseline gap-2 text-small">
              <QuotingLabel author={quote.autor} />
              <span className="truncate text-fg-muted">{excerptOf(quote.texto)}</span>
            </p>
            <IconButton icon={X} label="Cancelar citação" onClick={onCancelQuote} />
          </div>
        )}
        {quote && <input type="hidden" name="citacao_id" value={quote.id} />}
        <textarea
          ref={field}
          name="texto"
          aria-label={placeholder}
          aria-autocomplete="list"
          aria-controls={listOpen ? listId : undefined}
          aria-activedescendant={activeId}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "composer-erro" : undefined}
          placeholder={placeholder}
          rows={1}
          value={text}
          onSelect={(event) => setCaret(event.currentTarget.selectionStart)}
          onChange={(event) => {
            setText(event.target.value);
            setCaret(event.target.selectionStart);
            setActiveIndex(0);
            setDismissedAt(null);
            // Só com texto: o campo vazio ou de espaços não avisa ninguém.
            if (event.target.value.trim().length > 0) onTyping?.();
          }}
          onKeyDown={(event) => {
            if (quote && event.key === "Escape" && !listOpen) {
              event.preventDefault();
              onCancelQuote();
              return;
            }
            if (listOpen && !event.nativeEvent.isComposing) {
              if (event.key === "Escape") {
                event.preventDefault();
                setDismissedAt(open.start);
                return;
              }
              if (choices.length > 0) {
                if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                  event.preventDefault();
                  const step = event.key === "ArrowDown" ? 1 : -1;
                  setActiveIndex((active + step + choices.length) % choices.length);
                  return;
                }
                if (event.key === "Enter" || event.key === "Tab") {
                  if (event.key === "Enter" && event.shiftKey) return;
                  event.preventDefault();
                  choose(choices[active]!);
                  return;
                }
              }
            }
            // Enter envia; Shift+Enter quebra a linha; Enter durante a composição de uma tecla morta ou IME não envia.
            if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            if (canSend) form.current?.requestSubmit();
          }}
          className="max-h-40 min-h-6 w-full resize-none [field-sizing:content] bg-transparent text-body text-fg placeholder:text-fg-muted focus-visible:outline-none"
        />
        <div className="flex items-center justify-end gap-3">
          <span className="hidden text-caption text-fg-muted sm:block">
            <kbd className="rounded-control bg-surface-inset px-1">Shift</kbd> + <kbd className="rounded-control bg-surface-inset px-1">Enter</kbd> para nova linha
          </span>
          <button
            type="submit"
            aria-label="Enviar mensagem"
            disabled={!canSend}
            className="flex size-7 items-center justify-center rounded-control bg-primary text-on-primary transition-colors duration-100 hover:bg-primary-hover active:bg-primary-active disabled:bg-transparent disabled:text-fg-subtle"
          >
            <SendHorizontal size={16} aria-hidden />
          </button>
        </div>
      </div>
      {error && (
        <p id="composer-erro" role="alert" className="pt-1 text-small text-danger-fg">
          {error}
        </p>
      )}
    </form>
  );
}
