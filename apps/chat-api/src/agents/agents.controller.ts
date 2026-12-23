import { Body, Controller, Get, Param, Put } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Member } from '../auth/member.js';
import { connectionSchema, type ConnectionDto } from './agents.schemas.js';
import { AgentsService } from './agents.service.js';

/** A lista dos agentes, para todo membro, e a conexão, só para o administrador. */
@ApiTags('agentes')
@Controller('agentes')
export class AgentsController {
  constructor(private readonly agents: AgentsService) {}

  @ApiOperation({ summary: 'Listar os agentes do catálogo e os administradores' })
  @Get()
  list() {
    return this.agents.list();
  }

  @ApiOperation({ summary: 'Conectar ou desconectar um agente (só administrador)' })
  @Put(':id/conexao')
  setConnection(@Param('id') id: string, @Body({ schema: connectionSchema }) body: ConnectionDto, @CurrentUser() member: Member) {
    return this.agents.setConnection(member, id, body.conectado);
  }
}
