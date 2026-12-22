import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { ChatMessage, ReadCounts } from 'chat-events';
import { DataSource } from 'typeorm';
import { v7 as uuidv7 } from 'uuid';
import { AgentActivityPublisher, type StoppedRequest } from '../agents/agent-activity.publisher.js';
import { AgentRequestsService, requestClosed, requestNotFound } from '../agents/agent-requests.service.js';
import { UUID } from '../common/uuid.js';
import { BotActionEntity } from '../database/entities/bot-action.entity.js';
import type { ConversationEntity } from '../database/entities/conversation.entity.js';
import { MessageEntity } from '../database/entities/message.entity.js';
import type { BotReplyDto } from './bot-replies.schemas.js';
import { ConversationAccessService } from './conversation-access.service.js';
import { ConversationEvents } from './conversation-events.service.js';
import { MessagesService } from './messages.service.js';
import { addMessageCounts } from './read-counts.js';

interface RequestRow {
  message_id: string;
  bot_id: string;
  conversation_id: string;
  conversation_type: ConversationEntity['type'];
}

type Outcome =
  | { kind: 'inexistente' }
  | { kind: 'encerrado'; stopped: StoppedRequest | null }
  | { kind: 'repetida'; conversationId: string; messageId: string }
  | {
      kind: 'criada';
      conversation: Pick<ConversationEntity, 'id' | 'type'>;
      messageId: string;
      recipients: string[];
      counts: Map<string, ReadCounts>;
      stopped: StoppedRequest;
    };

/**
 * A resposta do bot ao pedido (LLD, "Pedido ao agente", "Resposta"): a mensagem do bot citando a mensagem do pedido,
 * sem menção nem notificação, somando `nao_lidas` de todos os participantes (quem pediu inclusive). Uma só por
 * pedido, garantida pela ação `resposta` em `bot_actions`.
 */
@Injectable()
export class BotRepliesService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly agentRequests: AgentRequestsService,
    private readonly access: ConversationAccessService,
    private readonly events: ConversationEvents,
    private readonly messages: MessagesService,
    private readonly activity: AgentActivityPublisher,
  ) {}

  /**
   * Numa transação, trava a linha do pedido (`FOR UPDATE`), confere a ação `resposta` (a repetição devolve a mensagem
   * dela, antes de olhar o estado), fecha pelo `UPDATE` condicional da T03, grava a mensagem, a ação e as não lidas.
   * `mensagem_criada` sai depois do commit (ADR 0025) e só quando a mensagem nasceu agora. O pedido fechado por outra
   * transição, ou vencido (gravado `expirado` antes de recusar), é `pedido_encerrado`.
   */
  async reply(requestId: string, dto: BotReplyDto): Promise<{ message: ChatMessage; created: boolean }> {
    if (!UUID.test(requestId)) throw requestNotFound();
    const id = requestId.toLowerCase();
    const outcome = await this.dataSource.transaction(async (manager): Promise<Outcome> => {
      const [request] = await manager.query<RequestRow[]>(
        `SELECT r.message_id, r.bot_id, r.conversation_id, c.type AS conversation_type
           FROM agent_requests r JOIN conversations c ON c.id = r.conversation_id
          WHERE r.id = $1
            FOR UPDATE OF r`,
        [id],
      );
      if (!request) return { kind: 'inexistente' };
      const [action] = await manager.query<{ message_id: string }[]>(
        `SELECT message_id FROM bot_actions WHERE agent_request_id = $1 AND type = 'resposta'`,
        [id],
      );
      if (action) return { kind: 'repetida', conversationId: request.conversation_id, messageId: action.message_id };
      const closed = await this.agentRequests.closeIn(manager, id, dto.desfecho);
      if (closed.result === 'inexistente') return { kind: 'inexistente' };
      if (closed.result === 'encerrado' || !closed.stopped) return { kind: 'encerrado', stopped: closed.stopped };

      const conversation = { id: request.conversation_id, type: request.conversation_type };
      const messageId = uuidv7();
      // O momento real, como no envio: a mensagem do bot entra depois da mensagem do pedido no histórico.
      const createdAt = new Date();
      await manager.insert(MessageEntity, {
        id: messageId,
        conversationId: conversation.id,
        authorId: request.bot_id,
        text: dto.texto,
        createdAt,
        updatedAt: createdAt,
        quotedMessageId: request.message_id,
      });
      await manager.insert(BotActionEntity, { id: uuidv7(), agentRequestId: id, type: 'resposta', messageId, createdAt, updatedAt: createdAt });
      // Os participantes já deixam o bot de fora; a ordem fixa evita impasse com um envio que some nas mesmas linhas.
      const recipients = (await this.access.participantIds(conversation)).sort();
      const counts = await addMessageCounts(manager, conversation.id, recipients, new Set());
      return { kind: 'criada', conversation, messageId, recipients, counts, stopped: closed.stopped };
    });

    if (outcome.kind === 'inexistente') throw requestNotFound();
    if (outcome.kind === 'encerrado') {
      if (outcome.stopped) await this.activity.stopped([outcome.stopped]);
      throw requestClosed();
    }
    if (outcome.kind === 'repetida') {
      return { message: await this.messages.messageById(outcome.conversationId, outcome.messageId), created: false };
    }
    const message = await this.messages.messageById(outcome.conversation.id, outcome.messageId);
    // A publicação nunca derruba a resposta: o dado já está gravado.
    await this.events.messageCreated(outcome.conversation, message, outcome.recipients, (personId) => outcome.counts.get(personId) ?? { nao_lidas: 0, mencoes: 0 });
    // Depois da mensagem: a tela já tem a resposta quando o indicador some.
    await this.activity.stopped([outcome.stopped]);
    return { message, created: true };
  }
}
