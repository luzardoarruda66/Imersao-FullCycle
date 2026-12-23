import type { EntityManager } from 'typeorm';
import { v7 as uuidv7 } from 'uuid';
import { BotActionEntity, type BotActionType } from '../database/entities/bot-action.entity.js';
import { MessageEntity } from '../database/entities/message.entity.js';

/** Uma mensagem do bot sobre um pedido: a resposta ou o aviso de desconexão, citando a mensagem do pedido. */
export interface BotMessageDraft {
  requestId: string;
  botId: string;
  conversationId: string;
  quotedMessageId: string;
  text: string;
  action: BotActionType;
}

/**
 * Grava, na transação de quem chama, a mensagem do bot e a ação que a liga ao pedido, para cada rascunho, e devolve
 * os ids das mensagens na mesma ordem. Os contadores ficam para depois de todas: a citação trava a mensagem do pedido
 * (chave estrangeira), e quem apaga ou edita essa mensagem a trava antes dos contadores da conversa. Gravando todas
 * as citações primeiro, as travas seguem a mesma ordem e não formam ciclo.
 */
export async function insertBotMessages(manager: EntityManager, drafts: BotMessageDraft[]): Promise<string[]> {
  const ids: string[] = [];
  for (const draft of drafts) {
    const messageId = uuidv7();
    // O momento real, como no envio: a mensagem do bot entra depois da mensagem do pedido no histórico.
    const createdAt = new Date();
    await manager.insert(MessageEntity, {
      id: messageId,
      conversationId: draft.conversationId,
      authorId: draft.botId,
      text: draft.text,
      createdAt,
      updatedAt: createdAt,
      quotedMessageId: draft.quotedMessageId,
    });
    await manager.insert(BotActionEntity, { id: uuidv7(), agentRequestId: draft.requestId, type: draft.action, messageId, createdAt, updatedAt: createdAt });
    ids.push(messageId);
  }
  return ids;
}
