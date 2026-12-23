import { createHash, timingSafeEqual } from 'node:crypto';
import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import type { Env } from '../config/env.js';
import { AppError } from '../errors/app-error.js';

const digest = (value: string) => createHash('sha256').update(value).digest();

/**
 * Guard de bot (LLD, "Segurança"): só o `Authorization: Bearer <BOT_TOKEN>` abre as rotas `/v1/bot/`; o cookie de
 * sessão não conta. A comparação é sobre os SHA-256, em tempo constante e sem depender do tamanho do recebido.
 */
@Injectable()
export class BotGuard implements CanActivate {
  private readonly expected: Buffer;

  constructor(config: ConfigService<Env, true>) {
    this.expected = digest(config.get('BOT_TOKEN'));
  }

  canActivate(context: ExecutionContext): boolean {
    const header = context.switchToHttp().getRequest<Request>().headers.authorization ?? '';
    const match = /^Bearer (.+)$/.exec(header);
    if (!match || !timingSafeEqual(digest(match[1]!), this.expected)) {
      throw new AppError('credencial_invalida', 401, 'Credencial de bot inválida.');
    }
    return true;
  }
}
