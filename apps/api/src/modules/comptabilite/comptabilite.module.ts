import { Module } from '@nestjs/common';
import { CloudinaryService } from '../../common/storage/cloudinary.service';
import { AuditModule } from '../audit/audit.module';
import { SettingsModule } from '../settings/settings.module';
import { ComptabiliteController } from './comptabilite.controller';
import { ComptesService } from './comptes.service';
import { EtatsService } from './etats.service';
import { ExercicesService } from './exercices.service';
import { PiecesService } from './pieces.service';
import { ReferentielsService } from './referentiels.service';
import { TiersService } from './tiers.service';

/** Comptabilité générale SYSCOHADA révisé. Exercices et périodes, plan comptable, journaux, taxes, sections analytiques, articles, rattachements, plan tiers, saisie des pièces, et états (journaux, grand livre, balance). */
@Module({
  imports: [AuditModule, SettingsModule],
  controllers: [ComptabiliteController],
  providers: [
    ExercicesService,
    ComptesService,
    ReferentielsService,
    TiersService,
    PiecesService,
    EtatsService,
    CloudinaryService,
  ],
  exports: [
    ExercicesService,
    ComptesService,
    ReferentielsService,
    TiersService,
    PiecesService,
  ],
})
export class ComptabiliteModule {}
