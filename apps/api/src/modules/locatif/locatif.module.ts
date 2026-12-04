import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { SettingsModule } from '../settings/settings.module';
import { ClientAccountsModule } from '../client-accounts/client-accounts.module';
import { CloudinaryService } from '../../common/storage/cloudinary.service';
import { BiensController } from './biens.controller';
import { ImmeublesController } from './immeubles.controller';
import { ImmeublesService } from './immeubles.service';
import { ImmeubleRelevesService } from './immeuble-releves.service';
import { BauxController } from './baux.controller';
import { LocatairesController } from './locataires.controller';
import { RelancesController } from './relances.controller';
import { LocatifPortailController } from './locatif-portail.controller';
import { SejoursController } from './sejours.controller';
import { EtatsDesLieuxController } from './etats-des-lieux.controller';
import { ResiliationsController } from './resiliations.controller';
import { LocatifAccessService } from './locatif-access.service';
import { LocatifOptionsService } from './locatif-options.service';
import { LocatairesService } from './locataires.service';
import { BiensService } from './biens.service';
import { BienMediasService } from './bien-medias.service';
import { LocatifPublicService } from './locatif-public.service';
import { LocatifPublicController } from './locatif-public.controller';
import { BauxService } from './baux.service';
import { PaiementsLoyerService } from './paiements.service';
import { CautionService } from './caution.service';
import { IncidentsLocatifService } from './incidents.service';
import { DocumentsLocatifService } from './documents.service';
import { RelancesLoyerService } from './relances.service';
import { LocatifSchedulerService } from './locatif-scheduler.service';
import { ProprietairePortalService } from './proprietaire-portal.service';
import { LocatairePortalService } from './locataire-portal.service';
import { SejoursService } from './sejours.service';
import { EtatsDesLieuxService } from './etats-des-lieux.service';
import { ResiliationsService } from './resiliations.service';
import { ComptabiliteModule } from '../comptabilite/comptabilite.module';

/** Gestion locative (J2.1, section 15 du cahier des charges). */
@Module({
  imports: [
    AuditModule,
    SettingsModule,
    ClientAccountsModule,
    ComptabiliteModule,
  ],
  controllers: [
    BiensController,
    ImmeublesController,
    BauxController,
    LocatairesController,
    RelancesController,
    LocatifPortailController,
    LocatifPublicController,
    SejoursController,
    EtatsDesLieuxController,
    ResiliationsController,
  ],
  providers: [
    LocatifAccessService,
    LocatifOptionsService,
    LocatairesService,
    BiensService,
    ImmeublesService,
    ImmeubleRelevesService,
    BienMediasService,
    LocatifPublicService,
    BauxService,
    PaiementsLoyerService,
    CautionService,
    IncidentsLocatifService,
    DocumentsLocatifService,
    RelancesLoyerService,
    LocatifSchedulerService,
    ProprietairePortalService,
    LocatairePortalService,
    SejoursService,
    EtatsDesLieuxService,
    ResiliationsService,
    CloudinaryService,
  ],
  exports: [
    BiensService,
    BauxService,
    LocatifAccessService,
    LocatifPublicService,
  ],
})
export class LocatifModule {}
