import { Body, Controller, HttpCode, Put, UseGuards } from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AgentDisconnectionService } from '../conversations/agent-disconnection.service.js';
import { AgentAnnouncer } from './agent-announcer.service.js';
import { BotGuard } from './bot.guard.js';
import { catalogSchema, type CatalogDto } from './catalog.schemas.js';
import { CatalogService } from './catalog.service.js';

/** Fora do guard de sessão (`@Public()`): só a credencial de bot abre a rota. */
@ApiTags('bot')
@ApiBearerAuth('bot')
@Public()
@UseGuards(BotGuard)
@Controller('bot/catalogo')
export class CatalogController {
  constructor(
    private readonly catalog: CatalogService,
    private readonly announcer: AgentAnnouncer,
    private readonly disconnection: AgentDisconnectionService,
  ) {}

  @ApiOperation({ summary: 'Registrar o catálogo de agentes do Serviço de agentes' })
  @Put()
  @HttpCode(204)
  async register(@Body({ schema: catalogSchema }) body: CatalogDto) {
    const { disconnected, disconnection } = await this.catalog.register(body.agentes);
    // Depois do commit, na ordem da rota de conexão: os bots desconectados, os avisos e o respondendo falso.
    await this.announcer.announce(disconnected);
    await this.disconnection.publish(disconnection);
  }
}
