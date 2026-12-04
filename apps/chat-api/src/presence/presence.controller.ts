import { Body, Controller, Put } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { setPresenceSchema, type SetPresenceDto } from './presence.schemas.js';
import { PresenceService } from './presence.service.js';

/** `PUT /v1/eu/presenca`: a rota não leva id, então só a própria marca muda. */
@ApiTags('eu')
@Controller('eu')
export class PresenceController {
  constructor(private readonly presence: PresenceService) {}

  @ApiOperation({ summary: 'Marcar-se como ausente ou voltar ao automático' })
  @Put('presenca')
  async set(@Body({ schema: setPresenceSchema }) body: SetPresenceDto, @CurrentUser('id') personId: string) {
    await this.presence.setMarkedAway(personId, body.ausente);
    return { ausente_manual: body.ausente, presenca: this.presence.of(personId) };
  }
}
