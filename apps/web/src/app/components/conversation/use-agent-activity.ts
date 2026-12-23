import { useEffect, useState } from "react";
import type { ReplyAnnouncement } from "@/app/components/conversation/agent-reply-announcement";
import type { RespondingAgent } from "@/lib/agent-activity";
import { applyResponding, pruneAgentActivity, useRespondingText } from "@/lib/agent-activity-store";
import { getRealtimeClient } from "@/lib/realtime/realtime";

/**
 * A atividade dos agentes na conversa aberta (LLD, "Agentes no cliente"): o texto do indicador e o anúncio da última
 * mensagem do bot. Os eventos do indicador são acompanhados pela casca (`SidebarAgents`); aqui entram a leitura e o prazo.
 */
export function useAgentActivity(conversationId: string, reading: RespondingAgent[] | undefined) {
  const text = useRespondingText(conversationId);
  const [reply, setReply] = useState<ReplyAnnouncement | null>(null);
  // A região educada nasce vazia e se enche depois da montagem: a que já nasce preenchida muitas vezes não é lida.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setReady(true), 0);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (reading) applyResponding(conversationId, reading);
  }, [conversationId, reading]);

  // Um novo atendimento esvazia o anúncio da resposta anterior.
  const responding = text !== null;
  const [wasResponding, setWasResponding] = useState(responding);
  if (responding !== wasResponding) {
    setWasResponding(responding);
    if (responding) setReply(null);
  }

  useEffect(
    () =>
      getRealtimeClient().subscribe("mensagem_criada", ({ dados: { conversa_id, mensagem } }) => {
        if (conversa_id === conversationId && mensagem.autor.bot) setReply({ id: mensagem.id, text: `Nova mensagem de ${mensagem.autor.nome}.` });
      }),
    [conversationId],
  );

  // Se o evento do fim não chegar, o pedido some no fim da validade.
  useEffect(() => {
    if (!responding) return;
    const timer = setInterval(pruneAgentActivity, 1000);
    return () => clearInterval(timer);
  }, [responding]);

  return { respondingText: ready ? text : null, reply };
}
