import { Module } from '@nestjs/common';
import { AWAY_WAIT_MS } from '../config/values.js';
import { AWAY_WAIT, PresenceService } from './presence.service.js';

/** Sem dependências: quem lê a presença (pessoas, conversas) e quem a alimenta (tempo real) importam daqui, sem ciclo. */
@Module({
  providers: [PresenceService, { provide: AWAY_WAIT, useValue: AWAY_WAIT_MS }],
  exports: [PresenceService],
})
export class PresenceModule {}
