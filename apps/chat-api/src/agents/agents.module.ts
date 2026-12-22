import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AccountsModule } from '../accounts/accounts.module.js';
import { ConversationsModule } from '../conversations/conversations.module.js';
import { PersonEntity } from '../database/entities/person.entity.js';
import { PresenceModule } from '../presence/presence.module.js';
import { RealtimeModule } from '../realtime/realtime.module.js';
import { AgentAnnouncer } from './agent-announcer.service.js';
import { AgentRequestsModule } from './agent-requests.module.js';
import { AgentsController } from './agents.controller.js';
import { AgentsService } from './agents.service.js';
import { CatalogController } from './catalog.controller.js';
import { CatalogService } from './catalog.service.js';

/** Agentes: o registro do catálogo, a lista e a conexão (F1-08). A desconexão avisa pelas peças das conversas. */
@Module({
  imports: [TypeOrmModule.forFeature([PersonEntity]), AccountsModule, PresenceModule, RealtimeModule, AgentRequestsModule, ConversationsModule],
  controllers: [CatalogController, AgentsController],
  providers: [CatalogService, AgentsService, AgentAnnouncer],
})
export class AgentsModule {}
