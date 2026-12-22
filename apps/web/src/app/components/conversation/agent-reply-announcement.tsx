/** A resposta a anunciar; o `id` é o da mensagem. */
export interface ReplyAnnouncement {
  id: string;
  text: string;
}

/**
 * Anuncia ao leitor de tela que a resposta do agente chegou ("Assistente respondeu."), sem texto visível. Como no
 * `TypingIndicator`, a região educada fica sempre no DOM. A `key` troca o nó a cada resposta: o mesmo texto no mesmo nó
 * não mudaria a região, e a segunda resposta seguida não seria anunciada.
 */
export function AgentReplyAnnouncement({ reply }: { reply: ReplyAnnouncement | null }) {
  return (
    <div role="status" aria-live="polite" aria-atomic className="sr-only">
      {reply && <p key={reply.id}>{reply.text}</p>}
    </div>
  );
}
