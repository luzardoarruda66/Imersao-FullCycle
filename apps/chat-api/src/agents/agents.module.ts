import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AccountsModule } from '../accounts/accounts.module.js';
import { AgentRequestEntity } from '../database/entities/agent-request.entity.js';
import { PersonEntity } from '../database/entities/person.entity.js';
import { PresenceModule } from '../presence/presence.module.js';
import { RealtimeModule } from '../realtime/realtime.module.js';
import { AgentAnnouncer } from './agent-announcer.service.js';
import { AgentRequestsController } from './agent-requests.controller.js';
import { AgentRequestsService } from './agent-requests.service.js';
import { AgentsController } from './agents.controller.js';
import { AgentsService } from './agents.service.js';
import { BotGuard } from './bot.guard.js';
import { CatalogController } from './catalog.controller.js';
import { CatalogService } from './catalog.service.js';

/** Agentes: o guard de bot, o registro do catálogo, a lista, a conexão e os pedidos (F1-08). */
@Module({
  imports: [TypeOrmModule.forFeature([PersonEntity, AgentRequestEntity]), AccountsModule, PresenceModule, RealtimeModule],
  controllers: [CatalogController, AgentsController, AgentRequestsController],
  providers: [BotGuard, CatalogService, AgentsService, AgentAnnouncer, AgentRequestsService],
  exports: [AgentRequestsService],
})
export class AgentsModule {}
