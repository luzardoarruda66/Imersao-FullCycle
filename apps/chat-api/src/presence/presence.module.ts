import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AWAY_WAIT_MS } from '../config/values.js';
import { PersonEntity } from '../database/entities/person.entity.js';
import { PresenceController } from './presence.controller.js';
import { AWAY_WAIT, PresenceService } from './presence.service.js';

/** Só depende do banco: quem lê a presença (pessoas, conversas) e quem a alimenta (tempo real) importam daqui, sem ciclo. */
@Module({
  imports: [TypeOrmModule.forFeature([PersonEntity])],
  controllers: [PresenceController],
  providers: [PresenceService, { provide: AWAY_WAIT, useValue: AWAY_WAIT_MS }],
  exports: [PresenceService],
})
export class PresenceModule {}
