import { Body, Controller, Put } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { updateProfileSchema, type UpdateProfileDto } from './profile.schemas.js';
import { ProfileService } from './profile.service.js';

/** `PUT /v1/eu/perfil`: a rota não leva id, então só o próprio Perfil é editado. */
@ApiTags('eu')
@Controller('eu')
export class ProfileController {
  constructor(private readonly profiles: ProfileService) {}

  @ApiOperation({ summary: 'Editar o próprio Perfil' })
  @Put('perfil')
  update(@Body({ schema: updateProfileSchema }) body: UpdateProfileDto, @CurrentUser('id') personId: string) {
    return this.profiles.update(personId, body);
  }
}
