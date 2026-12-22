import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AccountsModule } from '../accounts/accounts.module.js';
import { AgentRequestsModule } from '../agents/agent-requests.module.js';
import { ConversationParticipantEntity } from '../database/entities/conversation-participant.entity.js';
import { ConversationEntity } from '../database/entities/conversation.entity.js';
import { MentionEntity } from '../database/entities/mention.entity.js';
import { MessageEntity } from '../database/entities/message.entity.js';
import { PersonEntity } from '../database/entities/person.entity.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { PresenceModule } from '../presence/presence.module.js';
import { RealtimeModule } from '../realtime/realtime.module.js';
import { AgentDisconnectionService } from './agent-disconnection.service.js';
import { BotRepliesController } from './bot-replies.controller.js';
import { BotRepliesService } from './bot-replies.service.js';
import { ConversationEvents } from './conversation-events.service.js';
import { ConversationsController } from './conversations.controller.js';
import { ConversationsService } from './conversations.service.js';
import { MembersController } from './members.controller.js';
import { MentionsService } from './mentions.service.js';
import { MessagesService } from './messages.service.js';
import { ParticipationModule } from './participation.module.js';
import { TypingService } from './typing.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([ConversationEntity, ConversationParticipantEntity, MessageEntity, MentionEntity, PersonEntity]),
    AccountsModule,
    RealtimeModule,
    PresenceModule,
    NotificationsModule,
    AgentRequestsModule,
    ParticipationModule,
  ],
  controllers: [ConversationsController, MembersController, BotRepliesController],
  providers: [AgentDisconnectionService, BotRepliesService, ConversationEvents, ConversationsService, MentionsService, MessagesService, TypingService],
  exports: [ParticipationModule, AgentDisconnectionService],
})
export class ConversationsModule {}
