import { Module } from '@nestjs/common';
import { ClientAccountsModule } from '../client-accounts/client-accounts.module';
import { CloudinaryService } from '../../common/storage/cloudinary.service';
import { AuditModule } from '../audit/audit.module';
import { ProprietairesController } from './proprietaires.controller';
import { ProprietairesService } from './proprietaires.service';
import { ComptabiliteModule } from '../comptabilite/comptabilite.module';

@Module({
  imports: [AuditModule, ClientAccountsModule, ComptabiliteModule],
  controllers: [ProprietairesController],
  providers: [ProprietairesService, CloudinaryService],
  exports: [ProprietairesService],
})
export class ProprietairesModule {}
