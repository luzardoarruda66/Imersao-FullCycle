import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PersonEntity } from '../database/entities/person.entity.js';
import { BotGuard } from './bot.guard.js';
import { CatalogController } from './catalog.controller.js';
import { CatalogService } from './catalog.service.js';

/** Agentes: o guard de bot e o registro do catálogo (F1-08). */
@Module({
  imports: [TypeOrmModule.forFeature([PersonEntity])],
  controllers: [CatalogController],
  providers: [BotGuard, CatalogService],
})
export class AgentsModule {}
