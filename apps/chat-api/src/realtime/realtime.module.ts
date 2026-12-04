import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module.js';
import { PersonEntity } from '../database/entities/person.entity.js';
import { PresenceModule } from '../presence/presence.module.js';
import { ClientMessageRouter } from './client-message-router.js';
import { ConnectionRegistry } from './connection-registry.js';
import { DiagnosticsService } from './diagnostics.service.js';
import { EventPublisher } from './event-publisher.service.js';
import { PersonEventsStore } from './person-events.store.js';
import { PresencePublisher } from './presence-publisher.service.js';
import { RealtimeGateway } from './realtime.gateway.js';
import { RedisModule } from './redis.module.js';

@Module({
  imports: [RedisModule, AuthModule, PresenceModule, TypeOrmModule.forFeature([PersonEntity])],
  providers: [ConnectionRegistry, PersonEventsStore, EventPublisher, ClientMessageRouter, DiagnosticsService, PresencePublisher, RealtimeGateway],
  exports: [EventPublisher, ClientMessageRouter, DiagnosticsService],
})
export class RealtimeModule {}
