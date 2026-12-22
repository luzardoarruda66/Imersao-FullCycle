import type { ExecutionContext } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';
import { AppError } from '../errors/app-error.js';
import { BotGuard } from './bot.guard.js';

const TOKEN = 't'.repeat(40);
const guard = new BotGuard({ get: () => TOKEN } as unknown as ConfigService<Env, true>);
const contextWith = (authorization?: string) =>
  ({ switchToHttp: () => ({ getRequest: () => ({ headers: authorization === undefined ? {} : { authorization } }) }) }) as unknown as ExecutionContext;
const outcome = (authorization?: string) => {
  try {
    return guard.canActivate(contextWith(authorization));
  } catch (error) {
    return error instanceof AppError ? `${error.code}:${error.getStatus()}` : 'outro';
  }
};

describe('BotGuard', () => {
  it('libera o Bearer com o BOT_TOKEN', () => {
    expect(outcome(`Bearer ${TOKEN}`)).toBe(true);
  });

  it.each([
    ['sem cabeçalho', undefined],
    ['token errado', `Bearer ${'x'.repeat(40)}`],
    ['token com outro tamanho', `Bearer ${TOKEN}a`],
    ['outro esquema', `Basic ${TOKEN}`],
    ['Bearer vazio', 'Bearer '],
  ])('recusa com credencial_invalida: %s', (_, header) => {
    expect(outcome(header)).toBe('credencial_invalida:401');
  });
});
