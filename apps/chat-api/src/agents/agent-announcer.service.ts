import { Injectable, Logger } from '@nestjs/common';
import { PeopleService } from '../accounts/people.service.js';
import { EventPublisher } from '../realtime/event-publisher.service.js';

/** O que `agente_atualizado` carrega: `id` é o da linha do bot. */
export interface AgentRef {
  id: string;
  nome: string;
  usuario: string;
  conectado: boolean;
}

/**
 * Publica `agente_atualizado` para todos os membros, depois do commit da conexão, da desconexão ou da saída do
 * catálogo. Uma falha de publicação não derruba quem chamou: o estado já está gravado, e a próxima leitura o traz.
 */
@Injectable()
export class AgentAnnouncer {
  private readonly logger = new Logger(AgentAnnouncer.name);

  constructor(
    private readonly people: PeopleService,
    private readonly publisher: EventPublisher,
  ) {}

  async announce(agents: AgentRef[]): Promise<void> {
    if (agents.length === 0) return;
    try {
      const members = await this.people.memberIds();
      const results = await Promise.allSettled(
        agents.flatMap(({ id, nome, usuario, conectado }) =>
          members.map((member) => this.publisher.publish(member, { tipo: 'agente_atualizado', dados: { id, nome, usuario, conectado } })),
        ),
      );
      const failed = results.filter((result) => result.status === 'rejected').length;
      if (failed > 0) this.logger.warn(`agente_atualizado não saiu em ${failed} de ${results.length} publicações.`);
    } catch (error) {
      this.logger.warn(`Não foi possível publicar agente_atualizado: ${String(error)}`);
    }
  }
}
