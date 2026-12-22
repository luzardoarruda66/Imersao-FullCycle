import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { ConversationAccessService } from '../conversations/conversation-access.service.js';
import { ConversationEntity } from '../database/entities/conversation.entity.js';
import { EventPublisher } from '../realtime/event-publisher.service.js';
import type { OpenedRequest } from './agent-requests.service.js';

/** Um pedido aberto como a leitura da conversa e `agente_respondendo` o carregam: `agente.id` é o da linha do bot. */
export interface RespondingAgent {
  pedido_id: string;
  agente: { id: string; nome: string; usuario: string };
}

/** Um pedido que acabou de sair de `aberto`, com a conversa dele. */
export type StoppedRequest = { conversationId: string } & RespondingAgent;

/**
 * O ponto único que publica `agente_respondendo` (LLD, "Pedido ao agente"), sempre depois do commit: `started` na
 * abertura, `stopped` em todo fechamento. Vai para os participantes da conversa, quem pediu inclusive, sem o limite
 * do "digitando". Uma falha de publicação vai para o log e não desfaz a transição.
 */
@Injectable()
export class AgentActivityPublisher {
  private readonly logger = new Logger(AgentActivityPublisher.name);

  constructor(
    private readonly publisher: EventPublisher,
    private readonly access: ConversationAccessService,
    @InjectRepository(ConversationEntity) private readonly conversations: Repository<ConversationEntity>,
  ) {}

  /** Os pedidos abertos pelo envio, aos destinatários da `mensagem_criada` dele. */
  async started(conversationId: string, requests: OpenedRequest[], recipients: string[]): Promise<void> {
    const items = requests.map(({ id, agente: { id: agentId, nome, usuario } }) => ({ pedido_id: id, agente: { id: agentId, nome, usuario } }));
    await this.publishAll(conversationId, items, recipients, true);
  }

  /** Os pedidos que saíram de `aberto`, agrupados por conversa, aos participantes de cada uma. */
  async stopped(requests: StoppedRequest[]): Promise<void> {
    if (requests.length === 0) return;
    try {
      const byConversation = new Map<string, RespondingAgent[]>();
      for (const { conversationId, ...item } of requests) byConversation.set(conversationId, [...(byConversation.get(conversationId) ?? []), item]);
      const conversations = await this.conversations.findBy({ id: In([...byConversation.keys()]) });
      await Promise.all(
        conversations.map(async (conversation) =>
          this.publishAll(conversation.id, byConversation.get(conversation.id)!, await this.access.participantIds(conversation), false),
        ),
      );
    } catch (error) {
      this.logger.warn(`Não foi possível publicar agente_respondendo: ${String(error)}`);
    }
  }

  private async publishAll(conversationId: string, items: RespondingAgent[], recipients: string[], respondendo: boolean) {
    const results = await Promise.allSettled(
      items.flatMap((item) =>
        recipients.map((personId) => this.publisher.publish(personId, { tipo: 'agente_respondendo', dados: { conversa_id: conversationId, ...item, respondendo } })),
      ),
    );
    const failed = results.filter((result) => result.status === 'rejected').length;
    if (failed > 0) this.logger.warn(`agente_respondendo não saiu em ${failed} de ${results.length} publicações.`);
  }
}
