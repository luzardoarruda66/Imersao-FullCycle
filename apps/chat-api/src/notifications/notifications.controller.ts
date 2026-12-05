import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { listNotificationsSchema, readAllSchema, type ListNotificationsDto, type ReadAllDto } from './notifications.schemas.js';
import { NotificationsService } from './notifications.service.js';

@ApiTags('notificacoes')
@Controller('notificacoes')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @ApiOperation({ summary: 'As não lidas de quem pede, no total e por aba' })
  @Get('nao-lidas')
  async unread(@CurrentUser('id') personId: string) {
    return (await this.notifications.unread([personId])).get(personId);
  }

  @ApiOperation({ summary: 'Marcar tudo como lido, até a notificação mais recente que o cliente viu' })
  @Post('leitura')
  @HttpCode(200)
  markAll(@Body({ schema: readAllSchema }) body: ReadAllDto, @CurrentUser('id') personId: string) {
    return this.notifications.markAll(personId, body.ate);
  }

  @ApiOperation({ summary: 'Marcar uma notificação como lida' })
  @Post(':id/leitura')
  @HttpCode(200)
  markOne(@Param('id') id: string, @CurrentUser('id') personId: string) {
    return this.notifications.markOne(personId, id);
  }

  @ApiOperation({ summary: 'Uma página das notificações de quem pede, por aba, da mais recente à mais antiga' })
  @Get()
  list(@Query({ schema: listNotificationsSchema }) query: ListNotificationsDto, @CurrentUser('id') personId: string) {
    return this.notifications.page(personId, query.aba, query.antes);
  }
}
