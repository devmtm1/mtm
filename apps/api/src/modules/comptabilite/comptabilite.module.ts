import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { SettingsModule } from '../settings/settings.module';
import { ComptabiliteController } from './comptabilite.controller';
import { ComptesService } from './comptes.service';
import { ExercicesService } from './exercices.service';
import { ReferentielsService } from './referentiels.service';

/** Comptabilité générale SYSCOHADA révisé. Exercices et périodes, plan comptable, journaux, taxes, sections analytiques, articles et rattachements. */
@Module({
  imports: [AuditModule, SettingsModule],
  controllers: [ComptabiliteController],
  providers: [ExercicesService, ComptesService, ReferentielsService],
  exports: [ExercicesService, ComptesService, ReferentielsService],
})
export class ComptabiliteModule {}
