import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import type { Presence } from 'chat-events';

/** A `espera para ficar ausente`, injetada para o teste usar um valor curto. */
export const AWAY_WAIT = Symbol('AWAY_WAIT');

export type PresenceListener = (personId: string, presence: Presence) => void;

/**
 * A presença de cada pessoa, o único lugar que a calcula (LLD, 6.3): disponível com conexão em tempo real aberta, ou
 * fechada há menos que a espera. Em memória, porque a API roda numa instância só (HLD, seção 6.2).
 */
@Injectable()
export class PresenceService implements OnModuleDestroy {
  /** Conexões abertas por pessoa; quem está na espera continua aqui, com zero. */
  private readonly open = new Map<string, number>();
  private readonly waiting = new Map<string, NodeJS.Timeout>();
  private listener: PresenceListener = () => {};

  constructor(@Inject(AWAY_WAIT) private readonly awayWaitMs: number) {}

  /** Quem avisa os outros das mudanças; só é chamado quando o valor muda. */
  onChange(listener: PresenceListener) {
    this.listener = listener;
  }

  of(personId: string): Presence {
    return this.open.has(personId) ? 'online' : 'ausente';
  }

  connected(personId: string) {
    this.changing(personId, () => {
      clearTimeout(this.waiting.get(personId));
      this.waiting.delete(personId);
      this.open.set(personId, (this.open.get(personId) ?? 0) + 1);
    });
  }

  disconnected(personId: string) {
    const left = (this.open.get(personId) ?? 0) - 1;
    if (left < 0) return;
    this.open.set(personId, left);
    if (left > 0) return;
    const timer = setTimeout(() => {
      this.waiting.delete(personId);
      this.changing(personId, () => this.open.delete(personId));
    }, this.awayWaitMs);
    timer.unref();
    this.waiting.set(personId, timer);
  }

  onModuleDestroy() {
    this.listener = () => {};
    for (const timer of this.waiting.values()) clearTimeout(timer);
    this.waiting.clear();
  }

  private changing(personId: string, change: () => void) {
    const before = this.of(personId);
    change();
    const after = this.of(personId);
    if (after !== before) this.listener(personId, after);
  }
}
