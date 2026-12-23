import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AccountsModule } from '../accounts/accounts.module.js';
import { ConversationParticipantEntity } from '../database/entities/conversation-participant.entity.js';
import { ConversationEntity } from '../database/entities/conversation.entity.js';
import { ConversationAccessService } from './conversation-access.service.js';

/**
 * A participação nas conversas, num módulo próprio: o de conversas e o de agentes a usam, e o de agentes não pode
 * importar o de conversas, que já o importa.
 */
@Module({
  imports: [TypeOrmModule.forFeature([ConversationEntity, ConversationParticipantEntity]), AccountsModule],
  providers: [ConversationAccessService],
  exports: [ConversationAccessService, TypeOrmModule],
})
export class ParticipationModule {}
