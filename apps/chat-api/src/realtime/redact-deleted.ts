import type { ChatEvent, ChatMessage } from 'chat-events';

/** A mensagem de um evento sem o que ela dizia: o que sobra é "Mensagem apagada". */
const redacted = (message: ChatMessage): ChatMessage => ({ ...message, texto: '', mencoes: [], citacao: null, apagada: true });

/**
 * Na reposição depois de uma queda, esconde o que uma mensagem apagada dizia: o evento guardado que a criou ou a editou
 * ainda traz o texto, e o cliente que perdeu os dois eventos não pode vê-lo. Para cada `mensagem_apagada` da lista, as
 * mensagens anteriores a ela (criadas ou editadas) saem sem texto, menções e citação, e o trecho das citações a ela sai
 * vazio. O resto do evento, as contagens inclusive, fica como estava. Sem exclusão na lista, devolve a mesma lista.
 */
export function redactDeleted(events: ChatEvent[]): ChatEvent[] {
  return rewriteNotifications(redactMessages(events));
}

/**
 * O mesmo para as notificações: o item de um evento guardado é o de quando saiu. Os eventos de uma notificação que
 * depois mudou saem com o trecho mais novo da lista; os de uma que depois saiu, sem trecho; e os de uma que depois saiu
 * ou foi lida, já como lida, para o cliente que volta não alertar sobre o que não há mais a ver.
 */
function rewriteNotifications(events: ChatEvent[]): ChatEvent[] {
  const excerpts = new Map<string, string>();
  const removed = new Set<string>();
  const read = new Set<string>();
  const upTo: { id: string; criada_em: string }[] = [];
  for (const event of events) {
    if (event.tipo === 'notificacao_atualizada') excerpts.set(event.dados.notificacao.id, event.dados.notificacao.trecho);
    if (event.tipo === 'notificacao_removida') removed.add(event.dados.notificacao_id);
    if (event.tipo === 'notificacoes_lidas') {
      for (const id of event.dados.ids ?? []) read.add(id);
      if (event.dados.ate) upTo.push(event.dados.ate);
    }
  }
  if (excerpts.size + removed.size + read.size + upTo.length === 0) return events;

  // A ordem das notificações é por (criação, id), como no "marcar tudo".
  const covered = ({ id, criada_em: at }: { id: string; criada_em: string }) =>
    removed.has(id) || read.has(id) || upTo.some((limit) => at < limit.criada_em || (at === limit.criada_em && id <= limit.id));

  return events.map((event) => {
    if (event.tipo !== 'notificacao_criada' && event.tipo !== 'notificacao_atualizada') return event;
    const { notificacao } = event.dados;
    const trecho = removed.has(notificacao.id) ? '' : (excerpts.get(notificacao.id) ?? notificacao.trecho);
    const lida = notificacao.lida || covered(notificacao);
    if (trecho === notificacao.trecho && lida === notificacao.lida) return event;
    return { ...event, dados: { ...event.dados, notificacao: { ...notificacao, trecho, lida } } } as ChatEvent;
  });
}

function redactMessages(events: ChatEvent[]): ChatEvent[] {
  const deleted = new Set<string>();
  for (const event of events) {
    if (event.tipo === 'mensagem_apagada') deleted.add(`${event.dados.conversa_id}/${event.dados.mensagem_id}`);
  }
  if (deleted.size === 0) return events;

  return events.map((event) => {
    if (event.tipo !== 'mensagem_criada' && event.tipo !== 'mensagem_editada') return event;
    const { conversa_id: conversationId, mensagem: message } = event.dados;
    if (deleted.has(`${conversationId}/${message.id}`)) {
      return { ...event, dados: { ...event.dados, mensagem: redacted(message) } } as ChatEvent;
    }
    const quote = message.citacao;
    if (quote && !quote.apagada && deleted.has(`${conversationId}/${quote.id}`)) {
      const citacao = { ...quote, trecho: '', apagada: true };
      return { ...event, dados: { ...event.dados, mensagem: { ...message, citacao } } } as ChatEvent;
    }
    return event;
  });
}
