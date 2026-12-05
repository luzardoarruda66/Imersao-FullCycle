import { Controller, Get, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { listNotificationsSchema, type ListNotificationsDto } from './notifications.schemas.js';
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

  @ApiOperation({ summary: 'Uma página das notificações de quem pede, por aba, da mais recente à mais antiga' })
  @Get()
  list(@Query({ schema: listNotificationsSchema }) query: ListNotificationsDto, @CurrentUser('id') personId: string) {
    return this.notifications.page(personId, query.aba, query.antes);
  }
}
