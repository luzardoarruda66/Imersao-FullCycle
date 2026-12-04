import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PersonEntity } from '../database/entities/person.entity.js';
import { RealtimeModule } from '../realtime/realtime.module.js';
import { DirectoryModule } from './directory.module.js';
import { ProfileController } from './profile.controller.js';
import { ProfileService } from './profile.service.js';

/** À parte do módulo de pessoas, que a autenticação importa: a publicação depende do tempo real, que depende dela. */
@Module({
  imports: [TypeOrmModule.forFeature([PersonEntity]), DirectoryModule, RealtimeModule],
  controllers: [ProfileController],
  providers: [ProfileService],
})
export class ProfileModule {}
