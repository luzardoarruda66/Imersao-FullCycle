/**
 * Anuncia ao leitor de tela que a resposta do agente chegou ("Assistente respondeu."), sem texto visível. Como no
 * `TypingIndicator`, a região educada fica sempre no DOM e só o texto muda.
 */
export function AgentReplyAnnouncement({ text }: { text: string }) {
  return (
    <div role="status" aria-live="polite" aria-atomic className="sr-only">
      {text}
    </div>
  );
}
