import { Body, Controller, HttpCode, Put, UseGuards } from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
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
  constructor(private readonly catalog: CatalogService) {}

  @ApiOperation({ summary: 'Registrar o catálogo de agentes do Serviço de agentes' })
  @Put()
  @HttpCode(204)
  async register(@Body({ schema: catalogSchema }) body: CatalogDto) {
    await this.catalog.register(body.agentes);
  }
}
