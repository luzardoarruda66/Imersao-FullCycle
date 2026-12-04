import { Body, Controller, Get, HttpCode, Put } from '@nestjs/common';
import { CurrentSession, CurrentUser, type SessionRecord } from '@nestjs/authentication';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { DirectoryService } from '../people/directory.service.js';
import { updateProfileSchema, type UpdateProfileDto } from '../people/profile.schemas.js';
import { changePasswordSchema, type ChangePasswordDto } from './auth.schemas.js';
import type { Member } from './member.js';
import { PasswordService } from './password.service.js';

@ApiTags('eu')
@Controller('eu')
export class MeController {
  constructor(
    private readonly passwords: PasswordService,
    private readonly directory: DirectoryService,
  ) {}

  @ApiOperation({ summary: 'O membro da sessão, com o próprio Perfil' })
  @Get()
  async me(@CurrentUser() member: Member) {
    return { ...member, perfil: await this.directory.profile(member.id) };
  }

  @ApiOperation({ summary: 'Editar o próprio Perfil' })
  @Put('perfil')
  updateProfile(@Body({ schema: updateProfileSchema }) body: UpdateProfileDto, @CurrentUser('id') personId: string) {
    return this.directory.update(personId, body);
  }

  @ApiOperation({ summary: 'Trocar a própria senha' })
  @Put('senha')
  @HttpCode(204)
  async changePassword(
    @Body({ schema: changePasswordSchema }) body: ChangePasswordDto,
    @CurrentUser('id') personId: string,
    @CurrentSession() session: SessionRecord,
  ) {
    await this.passwords.change(personId, session.id, body.senha_atual, body.nova_senha);
  }
}
