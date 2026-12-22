import { Injectable, Logger } from '@nestjs/common';
import type { ReadCounts } from 'chat-events';
import type { EntityManager } from 'typeorm';
import { v7 as uuidv7 } from 'uuid';
import { AgentActivityPublisher, type StoppedRequest } from '../agents/agent-activity.publisher.js';
import { AgentRequestsService } from '../agents/agent-requests.service.js';
import { BotActionEntity } from '../database/entities/bot-action.entity.js';
import type { ConversationEntity } from '../database/entities/conversation.entity.js';
import { MessageEntity } from '../database/entities/message.entity.js';
import { ConversationAccessService } from './conversation-access.service.js';
import { ConversationEvents } from './conversation-events.service.js';
import { MessagesService } from './messages.service.js';
import { addMessageCounts } from './read-counts.js';

/** O texto do aviso que o bot grava em cada pedido cancelado pela desconexão. */
export const disconnectionNotice = (nome: string) => `O ${nome} foi desconectado e não vai responder a este pedido.`;

/** Um aviso gravado, com o que a `mensagem_criada` dele precisa depois do commit. */
export interface DisconnectionNotice {
  conversation: Pick<ConversationEntity, 'id' | 'type'>;
  messageId: string;
  recipients: string[];
  counts: Map<string, ReadCounts>;
}

/** O que a desconexão gravou e ainda falta publicar: os avisos e os pedidos que saíram de `aberto`. */
export interface DisconnectionResult {
  notices: DisconnectionNotice[];
  stopped: StoppedRequest[];
}

export const NOTHING_DISCONNECTED: DisconnectionResult = { notices: [], stopped: [] };

/**
 * A desconexão no meio do pedido (LLD, "Agentes e conexão", "Desconectar"): na transação de quem desconecta (a rota
 * de conexão ou o registro do catálogo), encerra os pedidos abertos dos bots e grava, para cada cancelado, o aviso do
 * bot citando a mensagem do pedido, como a resposta: sem menção nem notificação, somando `nao_lidas` de todos os
 * participantes. Os eventos saem depois do commit, por `publish`.
 */
@Injectable()
export class AgentDisconnectionService {
  private readonly logger = new Logger(AgentDisconnectionService.name);

  constructor(
    private readonly agentRequests: AgentRequestsService,
    private readonly access: ConversationAccessService,
    private readonly events: ConversationEvents,
    private readonly messages: MessagesService,
    private readonly activity: AgentActivityPublisher,
  ) {}

  /** Quem chama já travou as linhas dos bots (o `UPDATE` da conexão ou o `FOR UPDATE` do catálogo). */
  async disconnectIn(manager: EntityManager, botIds: string[]): Promise<DisconnectionResult> {
    const { cancelled, expired } = await this.agentRequests.endOpenOfBotsIn(manager, botIds);
    const participants = new Map<string, string[]>();
    const notices: DisconnectionNotice[] = [];
    for (const request of cancelled) {
      const conversation = { id: request.conversationId, type: request.conversationType };
      const messageId = uuidv7();
      // O momento real, como na resposta: o aviso entra depois da mensagem do pedido no histórico.
      const createdAt = new Date();
      await manager.insert(MessageEntity, {
        id: messageId,
        conversationId: conversation.id,
        authorId: request.agente.id,
        text: disconnectionNotice(request.agente.nome),
        createdAt,
        updatedAt: createdAt,
        quotedMessageId: request.messageId,
      });
      await manager.insert(BotActionEntity, {
        id: uuidv7(),
        agentRequestId: request.pedido_id,
        type: 'aviso_desconexao',
        messageId,
        createdAt,
        updatedAt: createdAt,
      });
      // Os participantes já deixam o bot de fora; a ordem fixa evita impasse com um envio que some nas mesmas linhas.
      if (!participants.has(conversation.id)) participants.set(conversation.id, (await this.access.participantIds(conversation)).sort());
      const recipients = participants.get(conversation.id)!;
      const counts = await addMessageCounts(manager, conversation.id, recipients, new Set());
      notices.push({ conversation, messageId, recipients, counts });
    }
    const stopped = [...cancelled, ...expired].map(({ conversationId, pedido_id, agente }) => ({ conversationId, pedido_id, agente }));
    return { notices, stopped };
  }

  /** Depois do commit e do `agente_atualizado`: os avisos, um a um, e então o `agente_respondendo` falso. */
  async publish(result: DisconnectionResult): Promise<void> {
    for (const notice of result.notices) {
      try {
        const message = await this.messages.messageById(notice.conversation.id, notice.messageId);
        await this.events.messageCreated(notice.conversation, message, notice.recipients, (personId) => notice.counts.get(personId) ?? { nao_lidas: 0, mencoes: 0 });
      } catch (error) {
        this.logger.warn(`Não foi possível publicar o aviso de desconexão: ${String(error)}`);
      }
    }
    await this.activity.stopped(result.stopped);
  }
}
