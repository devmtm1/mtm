import { Module } from '@nestjs/common';
import { AppelsLoyerService } from './appels-loyer';
import { LettrageService } from './lettrage.service';
import { RapprochementComptableService } from './rapprochement.service';
import { TvaService } from './tva.service';
import { ClotureMoisService } from './cloture-mois.service';
import { ClotureExerciceService } from './cloture-exercice.service';
import { ImmobilisationsService } from './immobilisations.service';
import { CloudinaryService } from '../../common/storage/cloudinary.service';
import { AuditModule } from '../audit/audit.module';
import { SettingsModule } from '../settings/settings.module';
import { ComptabiliteController } from './comptabilite.controller';
import { ComptesService } from './comptes.service';
import { ComptabilisationScheduler } from './comptabilisation.scheduler';
import { ComptabilisationService } from './comptabilisation.service';
import { PropositionsActivites } from './comptabilisation-activites';
import { PropositionsLocatif } from './comptabilisation-locatif';
import { EtatsService } from './etats.service';
import { ExercicesService } from './exercices.service';
import { PiecesService } from './pieces.service';
import { ReferentielsService } from './referentiels.service';
import { RepriseService } from './reprise.service';
import { TiersService } from './tiers.service';
import { EtatsFinanciersService } from './etats-financiers.service';
import { AnalytiqueService } from './analytique.service';
import { SageService } from './sage.service';
import { ParametrageMtmService } from './parametrage-mtm.service';

/** Comptabilité générale SYSCOHADA révisé. Exercices et périodes, plan comptable, journaux, taxes, sections analytiques, articles, rattachements, plan tiers, saisie des pièces, états (journaux, grand livre, balance), moteur de comptabilisation des opérations de l'ERP, et reprise à la date de bascule. */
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
    ComptabilisationService,
    PropositionsLocatif,
    PropositionsActivites,
    ComptabilisationScheduler,
    RepriseService,
    AppelsLoyerService,
    LettrageService,
    RapprochementComptableService,
    TvaService,
    ImmobilisationsService,
    ClotureMoisService,
    ClotureExerciceService,
    EtatsFinanciersService,
    AnalytiqueService,
    SageService,
    ParametrageMtmService,
    CloudinaryService,
  ],
  exports: [
    ExercicesService,
    ComptesService,
    ReferentielsService,
    TiersService,
    PiecesService,
    ComptabilisationService,
    AnalytiqueService,
  ],
})
export class ComptabiliteModule {}
