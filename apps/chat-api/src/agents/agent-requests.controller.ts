import { Body, Controller, HttpCode, Param, Post } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { refusalSchema, type RefusalDto } from './agent-requests.schemas.js';
import { AgentRequestsService } from './agent-requests.service.js';

/** Os pedidos ao agente: por enquanto, só a recusa pelo cliente de quem pediu. */
@ApiTags('pedidos')
@Controller('pedidos')
export class AgentRequestsController {
  constructor(private readonly requests: AgentRequestsService) {}

  @ApiOperation({ summary: 'Recusar o próprio pedido ao agente (o disparo não chegou ou bateu no limite)' })
  @Post(':id/recusa')
  @HttpCode(204)
  async refuse(@Param('id') id: string, @Body({ schema: refusalSchema }) body: RefusalDto, @CurrentUser('id') personId: string) {
    await this.requests.refuse(personId, id, body.motivo);
  }
}
