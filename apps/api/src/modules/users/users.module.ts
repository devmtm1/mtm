import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';
import { ComptabiliteModule } from '../comptabilite/comptabilite.module';

@Module({
  imports: [AuditModule, ComptabiliteModule],
  controllers: [UsersController],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
