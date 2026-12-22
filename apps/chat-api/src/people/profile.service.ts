import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { PersonEntity } from '../database/entities/person.entity.js';
import { EventPublisher } from '../realtime/event-publisher.service.js';
import { DirectoryService, type Profile } from './directory.service.js';
import type { UpdateProfileDto } from './profile.schemas.js';

/** A edição do próprio Perfil: grava e avisa todos os membros, depois do commit (ADR 0025). */
@Injectable()
export class ProfileService {
  private readonly logger = new Logger(ProfileService.name);

  constructor(
    private readonly directory: DirectoryService,
    private readonly publisher: EventPublisher,
    @InjectRepository(PersonEntity) private readonly people: Repository<PersonEntity>,
  ) {}

  /** Salvar sem mudança não grava nem publica. */
  async update(personId: string, data: UpdateProfileDto): Promise<Profile> {
    const before = await this.directory.profile(personId);
    const after = await this.directory.update(personId, data, before);
    if (after !== before) await this.announce(after);
    return after;
  }

  /** Uma falha de publicação não derruba a edição: o Perfil já está gravado, e a próxima leitura o traz. */
  private async announce(profile: Profile) {
    try {
      const members = await this.people.find({ where: { type: 'membro' }, select: { id: true } });
      const results = await Promise.allSettled(members.map(({ id }) => this.publisher.publish(id, { tipo: 'perfil_atualizado', dados: profile })));
      const failed = results.filter((result) => result.status === 'rejected').length;
      if (failed > 0) this.logger.warn(`perfil_atualizado não saiu para ${failed} de ${members.length} pessoas.`);
    } catch (error) {
      this.logger.warn(`Não foi possível publicar perfil_atualizado: ${String(error)}`);
    }
  }
}
