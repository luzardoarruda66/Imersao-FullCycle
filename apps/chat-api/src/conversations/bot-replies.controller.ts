import { Body, Controller, HttpCode, Param, Post, UseGuards } from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { BotGuard } from '../agents/bot.guard.js';
import { botReplySchema, type BotReplyDto } from './bot-replies.schemas.js';
import { BotRepliesService } from './bot-replies.service.js';

/** A resposta do bot ao pedido. Fora do guard de sessão (`@Public()`): só a credencial de bot abre a rota. */
@ApiTags('bot')
@ApiBearerAuth('bot')
@Public()
@UseGuards(BotGuard)
@Controller('bot/pedidos')
export class BotRepliesController {
  constructor(private readonly replies: BotRepliesService) {}

  @ApiOperation({ summary: 'Gravar a resposta do bot ao pedido (a repetição devolve a mesma mensagem)' })
  @Post(':id/resposta')
  @HttpCode(201)
  async reply(@Param('id') id: string, @Body({ schema: botReplySchema }) body: BotReplyDto) {
    return (await this.replies.reply(id, body)).message;
  }
}
