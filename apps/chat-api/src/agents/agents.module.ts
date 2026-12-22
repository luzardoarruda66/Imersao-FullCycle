import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AccountsModule } from '../accounts/accounts.module.js';
import { AgentRequestEntity } from '../database/entities/agent-request.entity.js';
import { BotActionEntity } from '../database/entities/bot-action.entity.js';
import { PersonEntity } from '../database/entities/person.entity.js';
import { PresenceModule } from '../presence/presence.module.js';
import { RealtimeModule } from '../realtime/realtime.module.js';
import { ParticipationModule } from '../conversations/participation.module.js';
import { AgentActivityPublisher } from './agent-activity.publisher.js';
import { AgentAnnouncer } from './agent-announcer.service.js';
import { AgentRequestsController } from './agent-requests.controller.js';
import { AgentRequestsService } from './agent-requests.service.js';
import { AgentsController } from './agents.controller.js';
import { AgentsService } from './agents.service.js';
import { BotGuard } from './bot.guard.js';
import { CatalogController } from './catalog.controller.js';
import { CatalogService } from './catalog.service.js';

/** Agentes: o guard de bot, o registro do catálogo, a lista, a conexão, os pedidos, as ações de bot e o indicador do agente (F1-08). */
@Module({
  imports: [TypeOrmModule.forFeature([PersonEntity, AgentRequestEntity, BotActionEntity]), AccountsModule, PresenceModule, RealtimeModule, ParticipationModule],
  controllers: [CatalogController, AgentsController, AgentRequestsController],
  providers: [BotGuard, CatalogService, AgentsService, AgentAnnouncer, AgentRequestsService, AgentActivityPublisher],
  exports: [AgentRequestsService, AgentActivityPublisher, BotGuard],
})
export class AgentsModule {}
