import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PersonEntity } from '../database/entities/person.entity.js';
import { PresenceModule } from '../presence/presence.module.js';
import { DirectoryController } from './directory.controller.js';
import { DirectoryService } from './directory.service.js';

/** Pessoas: a busca, o Perfil e a edição do próprio. Quem cria e troca contas é o módulo de contas. */
@Module({
  imports: [TypeOrmModule.forFeature([PersonEntity]), PresenceModule],
  controllers: [DirectoryController],
  providers: [DirectoryService],
  exports: [DirectoryService],
})
export class DirectoryModule {}
