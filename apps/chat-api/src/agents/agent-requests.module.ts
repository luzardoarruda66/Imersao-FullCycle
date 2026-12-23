import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ParticipationModule } from '../conversations/participation.module.js';
import { AgentRequestEntity } from '../database/entities/agent-request.entity.js';
import { BotActionEntity } from '../database/entities/bot-action.entity.js';
import { RealtimeModule } from '../realtime/realtime.module.js';
import { AgentActivityPublisher } from './agent-activity.publisher.js';
import { AgentRequestsController } from './agent-requests.controller.js';
import { AgentRequestsService } from './agent-requests.service.js';
import { BotGuard } from './bot.guard.js';

/**
 * Os pedidos ao agente, num módulo abaixo do de conversas e do de agentes: o de conversas grava pedidos e respostas,
 * o de agentes desconecta e precisa das conversas para o aviso, e nenhum dos dois importa o outro de volta.
 */
@Module({
  imports: [TypeOrmModule.forFeature([AgentRequestEntity, BotActionEntity]), ParticipationModule, RealtimeModule],
  controllers: [AgentRequestsController],
  providers: [AgentRequestsService, AgentActivityPublisher, BotGuard],
  exports: [AgentRequestsService, AgentActivityPublisher, BotGuard],
})
export class AgentRequestsModule {}
