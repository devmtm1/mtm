import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { SettingsModule } from '../settings/settings.module';
import { ComptabiliteController } from './comptabilite.controller';
import { ComptesService } from './comptes.service';
import { ExercicesService } from './exercices.service';
import { ReferentielsService } from './referentiels.service';
import { TiersService } from './tiers.service';

/** Comptabilité générale SYSCOHADA révisé. Exercices et périodes, plan comptable, journaux, taxes, sections analytiques, articles, rattachements et plan tiers. */
@Module({
  imports: [AuditModule, SettingsModule],
  controllers: [ComptabiliteController],
  providers: [
    ExercicesService,
    ComptesService,
    ReferentielsService,
    TiersService,
  ],
  exports: [
    ExercicesService,
    ComptesService,
    ReferentielsService,
    TiersService,
  ],
})
export class ComptabiliteModule {}
