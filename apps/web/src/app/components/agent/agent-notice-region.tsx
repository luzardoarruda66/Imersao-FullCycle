"use client";

import { CircleAlert } from "lucide-react";
import { useEffect, useState } from "react";

/**
 * A região dos avisos do agente abaixo da mensagem enviada, só para quem enviou (frames "Agente desconectado", "Erro do
 * agente: não recebeu" e "limite de pedidos"). É anunciada de forma educada: como no `TypingIndicator`, a região viva
 * nasce vazia e o texto entra depois, porque uma região que já nasce preenchida muitas vezes não é lida.
 */
export function AgentNoticeRegion({ children }: { children: React.ReactNode }) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setShown(true), 0);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div role="status" aria-live="polite" aria-atomic className="pt-1 text-small text-danger-fg">
      {shown && (
        <p className="flex flex-wrap items-center gap-x-2">
          <CircleAlert size={16} aria-hidden className="shrink-0" />
          {children}
        </p>
      )}
    </div>
  );
}
