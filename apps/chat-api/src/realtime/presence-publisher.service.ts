import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Presence } from 'chat-events';
import { Repository } from 'typeorm';
import { PersonEntity } from '../database/entities/person.entity.js';
import { PresenceService } from '../presence/presence.service.js';
import { EventPublisher } from './event-publisher.service.js';

/** Leva cada mudança de presença a todos os membros, só ao vivo. Uma falha não derruba a conexão que a causou. */
@Injectable()
export class PresencePublisher implements OnModuleInit {
  private readonly logger = new Logger(PresencePublisher.name);
  /** As publicações saem na ordem das mudanças, mesmo que a lista de membros demore numa delas. */
  private tail: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly presence: PresenceService,
    private readonly publisher: EventPublisher,
    @InjectRepository(PersonEntity) private readonly people: Repository<PersonEntity>,
  ) {}

  onModuleInit() {
    this.presence.onChange((personId, presence) => {
      this.tail = this.tail.then(() => this.announce(personId, presence));
    });
  }

  private async announce(id: string, presence: Presence) {
    try {
      const members = await this.people.find({ where: { type: 'membro' }, select: { id: true } });
      for (const member of members) this.publisher.publishLive(member.id, { tipo: 'presenca_alterada', dados: { id, presenca: presence } });
    } catch (error) {
      this.logger.warn(`Não foi possível publicar presenca_alterada: ${String(error)}`);
    }
  }
}
