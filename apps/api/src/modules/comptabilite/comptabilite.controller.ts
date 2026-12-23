import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/auth.types';
import { RequirePermissions } from '../auth/decorators/require-permissions.decorator';
import { ComptesService } from './comptes.service';
import {
  CreerCompteDto,
  ImporterPlanDto,
  ListerComptesDto,
  ModifierCompteDto,
  StatutBrancheDto,
} from './dto/comptes.dto';
import { CreerExerciceDto, RouvrirPeriodeDto } from './dto/exercices.dto';
import { ExercicesService } from './exercices.service';
import {
  CreerArticleDto,
  CreerJournalDto,
  CreerSectionDto,
  CreerTaxeDto,
  ModifierArticleDto,
  ModifierJournalDto,
  ModifierSectionDto,
  ModifierTaxeDto,
  RattacherCategorieDto,
  RattacherTresorerieDto,
} from './dto/referentiels.dto';
import { ReferentielsService } from './referentiels.service';
import {
  CreerFournisseurDto,
  ListerTiersDto,
  ModifierFournisseurDto,
  ModifierTiersDto,
  RattacherCollectifDto,
} from './dto/tiers.dto';
import { TYPES_TIERS, type TypeTiers } from './tiers.regles';
import { TiersService } from './tiers.service';
import { MAX_TAILLE_IMPORT } from '../terrains/import/lecture-tableur';
import { MAX_ASSET_SIZE } from '../../common/storage/asset-validation';
import {
  ContrePasserDto,
  CreerModeleDto,
  EnregistrerPieceDto,
  ListerPiecesDto,
} from './dto/pieces.dto';
import { PiecesService } from './pieces.service';
import {
  ExportComptesDto,
  ExportJournauxDto,
  FiltreComptesDto,
  FiltreJournauxDto,
} from './dto/etats.dto';
import { EtatsService } from './etats.service';
import { ComptabilisationService } from './comptabilisation.service';
import {
  IgnorerEvenementDto,
  ModifierRegleDto,
  ValiderLotDto,
} from './dto/comptabilisation.dto';
import { ChargerBalanceDto } from './dto/reprise.dto';
import { RepriseService } from './reprise.service';
import { AppelsLoyerService } from './appels-loyer';
import {
  BalanceAgeeDto,
  LettrageAutomatiqueDto,
  LettrerDto,
  ListerLettrageDto,
} from './dto/lettrage.dto';
import { LettrageService } from './lettrage.service';
import {
  ComptabiliserReleveDto,
  DateRapprochementDto,
  EnregistrerEtatRapprochementDto,
  PointerDto,
} from './dto/rapprochement.dto';
import { RapprochementComptableService } from './rapprochement.service';
import { LiquiderTvaDto, MoisTvaDto } from './dto/tva.dto';
import { TvaService } from './tva.service';
import {
  EtatImmobilisationsDto,
  ImmobilisationDto,
  MoisDotationsDto,
  PasserDotationsDto,
  SortieImmobilisationDto,
} from './dto/immobilisations.dto';
import { ClotureMoisService } from './cloture-mois.service';
import { ClotureExerciceService } from './cloture-exercice.service';
import {
  AffecterResultatDto,
  CreerRegularisationDto,
} from './dto/cloture-exercice.dto';
import { ImmobilisationsService } from './immobilisations.service';
import { FiltreEtatDto, FiltreEtatsFinanciersDto } from './dto/etats.dto';
import { EtatsFinanciersService } from './etats-financiers.service';
import { AnalytiqueService } from './analytique.service';
import {
  ComparerBalanceSageDto,
  ExportBalanceSageDto,
  ExportEcrituresSageDto,
  FormatSageDto,
  TableauSageDto,
} from './dto/sage.dto';
import { SageService } from './sage.service';
import { ParametrageMtmService } from './parametrage-mtm.service';

@ApiTags('comptabilite')
@Controller('comptabilite')
export class ComptabiliteController {
  constructor(
    private readonly exercices: ExercicesService,
    private readonly comptes: ComptesService,
    private readonly referentiels: ReferentielsService,
    private readonly tiers: TiersService,
    private readonly pieces: PiecesService,
    private readonly etats: EtatsService,
    private readonly moteur: ComptabilisationService,
    private readonly reprise: RepriseService,
    private readonly appels: AppelsLoyerService,
    private readonly lettrage: LettrageService,
    private readonly rapprochement: RapprochementComptableService,
    private readonly tva: TvaService,
    private readonly immobilisations: ImmobilisationsService,
    private readonly clotureMois: ClotureMoisService,
    private readonly clotureExercice: ClotureExerciceService,
    private readonly etatsFinanciers: EtatsFinanciersService,
    private readonly analytiqueService: AnalytiqueService,
    private readonly sage: SageService,
    private readonly parametrageMtm: ParametrageMtmService,
  ) {}

  /** Le paramétrage par défaut de MTM (choix du 13 décembre 2026) : ce que son application ferait, sans rien changer. */
  @Get('parametrage-mtm')
  @RequirePermissions('comptabilite:consulter')
  apercuParametrageMtm() {
    return this.parametrageMtm.apercu();
  }

  /** Applique le paramétrage par défaut de MTM : ne remplit que ce qui est vide, et peut se relancer. */
  @Post('parametrage-mtm')
  @RequirePermissions('comptabilite:administrer')
  appliquerParametrageMtm(@CurrentUser() user: AuthenticatedUser) {
    return this.parametrageMtm.appliquer(user);
  }

  @Get('exercices')
  @RequirePermissions('comptabilite:consulter')
  listerExercices() {
    return this.exercices.lister();
  }

  /** Les dates proposées pour le prochain exercice (avant « :id »). */
  @Get('exercices/proposition')
  @RequirePermissions('comptabilite:administrer')
  proposition() {
    return this.exercices.proposition();
  }

  @Get('exercices/:id')
  @RequirePermissions('comptabilite:consulter')
  exercice(@Param('id', ParseUUIDPipe) id: string) {
    return this.exercices.detail(id);
  }

  @Post('exercices')
  @RequirePermissions('comptabilite:administrer')
  creerExercice(
    @Body() dto: CreerExerciceDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.exercices.creer(dto, user);
  }

  /** La clôture d'un mois : ses contrôles (s'il est ouvert) et la liste des mois ; sans mois, le prochain à clôturer. */
  @Get('cloture-mois')
  @RequirePermissions('comptabilite:consulter')
  clotureDuMois(@Query('periodeId') periodeId?: string) {
    return this.clotureMois.situation(
      periodeId && /^[0-9a-f-]{36}$/i.test(periodeId) ? periodeId : undefined,
    );
  }

  /** La clôture d'un exercice : contrôles, résultat, régularisations ; sans exercice, le plus ancien encore ouvert. */
  @Get('cloture-exercice')
  @RequirePermissions('comptabilite:consulter')
  clotureDeLExercice(@Query('exerciceId') exerciceId?: string) {
    return this.clotureExercice.situation(
      exerciceId && /^[0-9a-f-]{36}$/i.test(exerciceId)
        ? exerciceId
        : undefined,
    );
  }

  /** Une régularisation de fin d'exercice, au brouillard au dernier jour de l'exercice. */
  @Post('cloture-exercice/regularisations')
  @RequirePermissions('comptabilite:creer')
  creerRegularisation(
    @Body() dto: CreerRegularisationDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.clotureExercice.creerRegularisation(dto, user);
  }

  /** Clôture l'exercice : à-nouveaux de l'exercice suivant, extournes, résultat, verrouillage. */
  @Post('exercices/:id/cloturer')
  @RequirePermissions('comptabilite:administrer')
  cloturerExercice(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.clotureExercice.cloturer(id, user);
  }

  /** L'affectation du résultat d'un exercice clôturé, décidée par l'assemblée. */
  @Post('exercices/:id/affectation')
  @RequirePermissions('comptabilite:administrer')
  affecterResultat(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AffecterResultatDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.clotureExercice.affecter(id, dto, user);
  }

  // ---------------------------------------------------------------- analytique et tableau de bord

  /** Le résultat par activité et par dossier, et les soldes de gestion mois par mois. */
  @Get('analytique')
  @RequirePermissions('comptabilite:consulter')
  analytique(@Query() filtre: FiltreEtatDto) {
    return this.analytiqueService.analytique(filtre);
  }

  /** La vue simplifiée de la comptabilité, pour la Direction. */
  @Get('tableau-de-bord')
  @RequirePermissions('comptabilite:consulter')
  tableauDeBord(@Query() filtre: FiltreEtatsFinanciersDto) {
    return this.analytiqueService.tableauDeBord(filtre);
  }

  // ---------------------------------------------------------------- états financiers

  /** Bilan, compte de résultat, flux de trésorerie et notes, avec l'exercice précédent. */
  @Get('etats-financiers')
  @RequirePermissions('comptabilite:consulter')
  lireEtatsFinanciers(@Query() filtre: FiltreEtatsFinanciersDto) {
    return this.etatsFinanciers.etatsFinanciers(filtre);
  }

  @Get('etats-financiers/export')
  @RequirePermissions('comptabilite:exporter')
  exporterEtatsFinanciers(
    @Query() filtre: FiltreEtatsFinanciersDto,
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) reponse: Response,
  ) {
    return this.envoyer(this.etatsFinanciers.exporter(filtre, user), reponse);
  }

  /** Fige les états définitifs d'un exercice clôturé, avec leur empreinte. */
  @Post('exercices/:id/etats-financiers/archiver')
  @RequirePermissions('comptabilite:administrer')
  archiverEtatsFinanciers(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.etatsFinanciers.archiver(id, user);
  }

  /** Ferme un mois : refusé tant qu'un contrôle de la clôture est rouge. */
  @Post('periodes/:id/cloturer')
  @RequirePermissions('comptabilite:valider')
  cloturer(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.clotureMois.fermer(id, user);
  }

  @Post('periodes/:id/rouvrir')
  @RequirePermissions('comptabilite:rouvrir')
  rouvrir(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RouvrirPeriodeDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.exercices.rouvrirPeriode(id, dto.motif, user);
  }

  // ------------------------------------------------------------ plan comptable

  @Get('comptes/classes')
  @RequirePermissions('comptabilite:consulter')
  classes() {
    return this.comptes.classes();
  }

  @Get('comptes')
  @RequirePermissions('comptabilite:consulter')
  listerComptes(@Query() filtre: ListerComptesDto) {
    return this.comptes.lister(filtre);
  }

  @Post('comptes')
  @RequirePermissions('comptabilite:administrer')
  creerCompte(
    @Body() dto: CreerCompteDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.comptes.creer(dto, user);
  }

  /** Importe un plan exporté de Sage ou d'Excel (.xlsx, .csv, .txt) ; sans `appliquer`, montre seulement ce qui serait fait. */
  @Post('comptes/import')
  @RequirePermissions('comptabilite:administrer')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: MAX_TAILLE_IMPORT } }),
  )
  importerPlan(
    @Body() dto: ImporterPlanDto,
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    if (!file) throw new BadRequestException('Un fichier est obligatoire');
    return this.comptes.importer(
      file,
      {
        appliquer: dto.appliquer ?? false,
        remplacerIntitules: dto.remplacerIntitules ?? false,
      },
      user,
    );
  }

  /** Ajoute les comptes du plan SYSCOHADA de référence qui manquent, sans toucher aux autres. */
  @Post('comptes/completer')
  @RequirePermissions('comptabilite:administrer')
  completerPlan(@CurrentUser() user: AuthenticatedUser) {
    return this.comptes.completerAvecLeReferentiel(user);
  }

  @Get('comptes/:numero')
  @RequirePermissions('comptabilite:consulter')
  compte(@Param('numero') numero: string) {
    return this.comptes.detail(numero);
  }

  @Patch('comptes/:numero')
  @RequirePermissions('comptabilite:administrer')
  modifierCompte(
    @Param('numero') numero: string,
    @Body() dto: ModifierCompteDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.comptes.modifier(numero, dto, user);
  }

  /** Met en sommeil, ou réactive, un compte avec toute sa branche. */
  @Post('comptes/:numero/statut')
  @RequirePermissions('comptabilite:administrer')
  changerStatutBranche(
    @Param('numero') numero: string,
    @Body() dto: StatutBrancheDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.comptes.changerStatutBranche(numero, dto.statut, user);
  }

  @Delete('comptes/:numero')
  @RequirePermissions('comptabilite:administrer')
  supprimerCompte(
    @Param('numero') numero: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.comptes.supprimer(numero, user);
  }

  // ------------------------------------------------------------ journaux

  @Get('journaux')
  @RequirePermissions('comptabilite:consulter')
  journaux() {
    return this.referentiels.journaux();
  }

  @Post('journaux')
  @RequirePermissions('comptabilite:administrer')
  creerJournal(
    @Body() dto: CreerJournalDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.referentiels.creerJournal(dto, user);
  }

  /** Crée les journaux usuels qui manquent (VT, HA, GL, OD, AN), avant « :id ». */
  @Post('journaux/usuels')
  @RequirePermissions('comptabilite:administrer')
  journauxUsuels(@CurrentUser() user: AuthenticatedUser) {
    return this.referentiels.creerJournauxUsuels(user);
  }

  @Patch('journaux/:id')
  @RequirePermissions('comptabilite:administrer')
  modifierJournal(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ModifierJournalDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.referentiels.modifierJournal(id, dto, user);
  }

  // ------------------------------------------------------------ taxes

  @Get('taxes')
  @RequirePermissions('comptabilite:consulter')
  taxes() {
    return this.referentiels.taxes();
  }

  @Post('taxes')
  @RequirePermissions('comptabilite:administrer')
  creerTaxe(@Body() dto: CreerTaxeDto, @CurrentUser() user: AuthenticatedUser) {
    return this.referentiels.creerTaxe(dto, user);
  }

  @Patch('taxes/:id')
  @RequirePermissions('comptabilite:administrer')
  modifierTaxe(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ModifierTaxeDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.referentiels.modifierTaxe(id, dto, user);
  }

  // ------------------------------------------------------------ sections analytiques

  @Get('sections')
  @RequirePermissions('comptabilite:consulter')
  sections() {
    return this.referentiels.sections();
  }

  @Post('sections')
  @RequirePermissions('comptabilite:administrer')
  creerSection(
    @Body() dto: CreerSectionDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.referentiels.creerSection(dto, user);
  }

  /** Crée les sections usuelles qui manquent (VEN, LOC, SEJ, DEM, LOT, CON, STR), avant « :id ». */
  @Post('sections/usuelles')
  @RequirePermissions('comptabilite:administrer')
  sectionsUsuelles(@CurrentUser() user: AuthenticatedUser) {
    return this.referentiels.creerSectionsUsuelles(user);
  }

  @Patch('sections/:id')
  @RequirePermissions('comptabilite:administrer')
  modifierSection(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ModifierSectionDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.referentiels.modifierSection(id, dto, user);
  }

  // ------------------------------------------------------------ articles

  @Get('articles')
  @RequirePermissions('comptabilite:consulter')
  articles() {
    return this.referentiels.articles();
  }

  @Post('articles')
  @RequirePermissions('comptabilite:administrer')
  creerArticle(
    @Body() dto: CreerArticleDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.referentiels.creerArticle(dto, user);
  }

  @Patch('articles/:id')
  @RequirePermissions('comptabilite:administrer')
  modifierArticle(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ModifierArticleDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.referentiels.modifierArticle(id, dto, user);
  }

  // ------------------------------------------------------------ rattachements

  /** Comptes de trésorerie et catégories de Finances, avec leur compte comptable ou ce qu'il manque. */
  @Get('rattachements')
  @RequirePermissions('comptabilite:consulter')
  rattachements() {
    return this.referentiels.rattachements();
  }

  @Post('rattachements/tresorerie/:id')
  @RequirePermissions('comptabilite:administrer')
  rattacherTresorerie(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RattacherTresorerieDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.referentiels.rattacherTresorerie(id, dto.compteNumero, user);
  }

  @Post('rattachements/categories')
  @RequirePermissions('comptabilite:administrer')
  rattacherCategorie(
    @Body() dto: RattacherCategorieDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.referentiels.rattacherCategorie(dto, user);
  }

  /** Le compte collectif d'un type de tiers. */
  @Post('rattachements/collectifs/:type')
  @RequirePermissions('comptabilite:administrer')
  rattacherCollectif(
    @Param('type') type: string,
    @Body() dto: RattacherCollectifDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    if (!TYPES_TIERS.includes(type as TypeTiers))
      throw new BadRequestException('Type de tiers inconnu.');
    return this.referentiels.rattacherCollectif(
      type as TypeTiers,
      dto.compteNumero,
      user,
    );
  }

  // ------------------------------------------------------------ plan tiers

  @Get('tiers')
  @RequirePermissions('comptabilite:consulter')
  listerTiers(@Query() filtre: ListerTiersDto) {
    return this.tiers.lister(filtre);
  }

  /** Crée les comptes des fiches qui n'en ont pas encore, et remet les noms à jour (avant « :code »). */
  @Post('tiers/synchroniser')
  @RequirePermissions('comptabilite:administrer')
  synchroniserTiers(@CurrentUser() user: AuthenticatedUser) {
    return this.tiers.synchroniser(user);
  }

  @Post('tiers/fournisseurs')
  @RequirePermissions('comptabilite:creer')
  creerFournisseur(
    @Body() dto: CreerFournisseurDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.tiers.creerFournisseur(dto, user);
  }

  @Get('tiers/:code')
  @RequirePermissions('comptabilite:consulter')
  tiersDetail(@Param('code') code: string) {
    return this.tiers.detail(code);
  }

  @Patch('tiers/:code')
  @RequirePermissions('comptabilite:modifier')
  modifierTiers(
    @Param('code') code: string,
    @Body() dto: ModifierTiersDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.tiers.modifier(code, dto, user);
  }

  @Patch('tiers/:code/fournisseur')
  @RequirePermissions('comptabilite:modifier')
  modifierFournisseur(
    @Param('code') code: string,
    @Body() dto: ModifierFournisseurDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.tiers.modifierFournisseur(code, dto, user);
  }

  // ------------------------------------------------------------ saisie des pièces

  @Get('pieces')
  @RequirePermissions('comptabilite:consulter')
  listerPieces(@Query() filtre: ListerPiecesDto) {
    return this.pieces.lister(filtre);
  }

  @Post('pieces')
  @RequirePermissions('comptabilite:creer')
  creerPiece(
    @Body() dto: EnregistrerPieceDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.pieces.creer(dto, user);
  }

  /** Plusieurs pièces du brouillard d'un coup (les pièces proposées par le moteur, en général). */
  @Post('pieces/valider-lot')
  @RequirePermissions('comptabilite:valider')
  validerLot(
    @Body() dto: ValiderLotDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.pieces.validerLot(dto.ids, user);
  }

  @Get('pieces/:id')
  @RequirePermissions('comptabilite:consulter')
  piece(@Param('id', ParseUUIDPipe) id: string) {
    return this.pieces.detail(id);
  }

  /** Remplace la pièce au brouillard (en-tête et lignes). */
  @Put('pieces/:id')
  @RequirePermissions('comptabilite:modifier')
  modifierPiece(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: EnregistrerPieceDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.pieces.modifier(id, dto, user);
  }

  @Delete('pieces/:id')
  @RequirePermissions('comptabilite:modifier')
  supprimerPiece(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.pieces.supprimer(id, user);
  }

  @Post('pieces/:id/valider')
  @RequirePermissions('comptabilite:valider')
  validerPiece(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.pieces.valider(id, user);
  }

  @Post('pieces/:id/contre-passer')
  @RequirePermissions('comptabilite:valider')
  contrePasser(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ContrePasserDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.pieces.contrePasser(id, dto, user);
  }

  @Post('pieces/:id/justificatif')
  @RequirePermissions('comptabilite:modifier')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: MAX_ASSET_SIZE } }),
  )
  joindreJustificatif(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.pieces.joindreJustificatif(id, file, user);
  }

  @Get('modeles-saisie')
  @RequirePermissions('comptabilite:consulter')
  modelesSaisie() {
    return this.pieces.modeles();
  }

  @Post('modeles-saisie')
  @RequirePermissions('comptabilite:creer')
  creerModele(
    @Body() dto: CreerModeleDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.pieces.creerModele(dto, user);
  }

  @Delete('modeles-saisie/:id')
  @RequirePermissions('comptabilite:modifier')
  supprimerModele(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.pieces.supprimerModele(id, user);
  }

  // ---------------------------------------------------------------- états

  @Get('etats/balance')
  @RequirePermissions('comptabilite:consulter')
  balance(@Query() filtre: FiltreComptesDto) {
    return this.etats.balance(filtre);
  }

  @Get('etats/grand-livre')
  @RequirePermissions('comptabilite:consulter')
  grandLivre(@Query() filtre: FiltreComptesDto) {
    return this.etats.grandLivre(filtre);
  }

  @Get('etats/journaux')
  @RequirePermissions('comptabilite:consulter')
  etatJournaux(@Query() filtre: FiltreJournauxDto) {
    return this.etats.journaux(filtre);
  }

  @Get('etats/balance/export')
  @RequirePermissions('comptabilite:exporter')
  exporterBalance(
    @Query() { format, ...filtre }: ExportComptesDto,
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) reponse: Response,
  ) {
    return this.envoyer(
      this.etats.exporter('balance', filtre, format, user),
      reponse,
    );
  }

  @Get('etats/grand-livre/export')
  @RequirePermissions('comptabilite:exporter')
  exporterGrandLivre(
    @Query() { format, ...filtre }: ExportComptesDto,
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) reponse: Response,
  ) {
    return this.envoyer(
      this.etats.exporter('grand-livre', filtre, format, user),
      reponse,
    );
  }

  @Get('etats/journaux/export')
  @RequirePermissions('comptabilite:exporter')
  exporterJournaux(
    @Query() { format, ...filtre }: ExportJournauxDto,
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) reponse: Response,
  ) {
    return this.envoyer(
      this.etats.exporter('journaux', filtre, format, user),
      reponse,
    );
  }

  // ---------------------------------------------------------------- comptabilisation

  /** Les pièces proposées par le moteur, et les événements en attente, en erreur ou ignorés. */
  @Get('a-comptabiliser')
  @RequirePermissions('comptabilite:consulter')
  aComptabiliser() {
    return this.moteur.tableau();
  }

  @Post('a-comptabiliser/traiter')
  @RequirePermissions('comptabilite:valider')
  async traiterEvenements() {
    // Les loyers échus depuis le dernier passage sont appelés avant le traitement.
    await this.appels.deposer();
    return this.moteur.traiter();
  }

  @Post('evenements/:id/retraiter')
  @RequirePermissions('comptabilite:valider')
  retraiterEvenement(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.moteur.retraiter(id, user);
  }

  @Post('evenements/:id/ignorer')
  @RequirePermissions('comptabilite:valider')
  ignorerEvenement(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: IgnorerEvenementDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.moteur.ignorer(id, dto.motif, user);
  }

  @Get('regles-comptabilisation')
  @RequirePermissions('comptabilite:consulter')
  reglesComptabilisation() {
    return this.moteur.regles();
  }

  @Put('regles-comptabilisation/:code')
  @RequirePermissions('comptabilite:administrer')
  modifierRegle(
    @Param('code') code: string,
    @Body() dto: ModifierRegleDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.moteur.modifierRegle(code, dto, user);
  }

  private async envoyer(
    fichier: Promise<{ nom: string; type: string; contenu: Buffer }>,
    reponse: Response,
  ) {
    const f = await fichier;
    reponse.setHeader('Content-Type', f.type);
    reponse.setHeader('Content-Disposition', `attachment; filename="${f.nom}"`);
    return new StreamableFile(f.contenu);
  }

  // ---------------------------------------------------------------- échanges avec Sage

  /** Pour un exercice : les journaux, les exports déjà faits et la comparaison de chaque mois. */
  @Get('sage')
  @RequirePermissions('comptabilite:consulter')
  tableauSage(@Query() { exerciceId }: TableauSageDto) {
    return this.sage.tableau(exerciceId);
  }

  @Get('sage/format')
  @RequirePermissions('comptabilite:consulter')
  formatSage() {
    return this.sage.lireFormat();
  }

  @Put('sage/format')
  @RequirePermissions('comptabilite:administrer')
  enregistrerFormatSage(
    @Body() dto: FormatSageDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.sage.enregistrerFormat(
      { ...dto, longueurCompte: dto.longueurCompte ?? null },
      user,
    );
  }

  /** Le fichier des écritures validées d'une période, à importer dans Sage. */
  @Get('sage/ecritures/export')
  @RequirePermissions('comptabilite:exporter')
  exporterEcrituresSage(
    @Query() dto: ExportEcrituresSageDto,
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) reponse: Response,
  ) {
    return this.envoyer(this.sage.exporterEcritures(dto, user), reponse);
  }

  @Get('sage/balance/export')
  @RequirePermissions('comptabilite:exporter')
  exporterBalanceSage(
    @Query() dto: ExportBalanceSageDto,
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) reponse: Response,
  ) {
    return this.envoyer(this.sage.exporterBalance(dto, user), reponse);
  }

  /** Compare la balance de Sage à la fin d'un mois avec celle de l'ERP. */
  @Post('sage/comparaisons')
  @RequirePermissions('comptabilite:administrer')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: MAX_TAILLE_IMPORT } }),
  )
  comparerBalanceSage(
    @Body() dto: ComparerBalanceSageDto,
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    if (!file) throw new BadRequestException('Un fichier est obligatoire');
    return this.sage.comparer(
      file,
      { exerciceId: dto.exerciceId, mois: dto.mois },
      user,
    );
  }

  @Get('sage/comparaisons/:id')
  @RequirePermissions('comptabilite:consulter')
  comparaisonSage(@Param('id', ParseUUIDPipe) id: string) {
    return this.sage.comparaison(id);
  }

  // ---------------------------------------------------------------- reprise à la date de bascule

  /** Où en est la reprise : la pièce des soldes d'ouverture, et chaque mois depuis la bascule. */
  @Get('reprise')
  @RequirePermissions('comptabilite:consulter')
  etatReprise() {
    return this.reprise.etat();
  }

  /** Charge la balance d'ouverture exportée de Sage ; sans `appliquer`, montre seulement ce qu'elle donnerait. */
  @Post('reprise/balance')
  @RequirePermissions('comptabilite:administrer')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: MAX_TAILLE_IMPORT } }),
  )
  chargerBalance(
    @Body() dto: ChargerBalanceDto,
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    if (!file) throw new BadRequestException('Un fichier est obligatoire');
    return this.reprise.chargerBalance(
      file,
      { date: dto.date, appliquer: dto.appliquer ?? false },
      user,
    );
  }

  /** Reprend un mois (« 2026-12 ») : les opérations de l'ERP sans événement en reçoivent un, puis sont comptabilisées. */
  @Post('reprise/mois/:mois')
  @RequirePermissions('comptabilite:administrer')
  reprendreMois(
    @Param('mois') mois: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mois))
      throw new BadRequestException('Le mois s’écrit AAAA-MM.');
    return this.reprise.reprendreMois(mois, user);
  }

  // ---------------------------------------------------------------- lettrage et suivi des tiers

  /** Les comptes lettrables qui ont des écritures validées. */
  @Get('lettrage/comptes')
  @RequirePermissions('comptabilite:consulter')
  comptesLettrables() {
    return this.lettrage.comptes();
  }

  /** Les tiers d'un compte collectif, avec ce qui leur reste à lettrer. */
  @Get('lettrage/comptes/:numero/tiers')
  @RequirePermissions('comptabilite:consulter')
  tiersDuCompte(@Param('numero') numero: string) {
    return this.lettrage.tiersDuCompte(numero);
  }

  /** Les lignes validées d'un compte (et d'un tiers), avec leur lettrage. */
  @Get('lettrage')
  @RequirePermissions('comptabilite:consulter')
  lignesALettrer(@Query() q: ListerLettrageDto) {
    return this.lettrage.lignes({
      compteNumero: q.compte,
      tiersCode: q.tiers,
      nonLettrees: q.nonLettrees ?? false,
    });
  }

  /** Lettre une sélection : complète si elle est soldée, partielle sinon. */
  @Post('lettrage')
  @RequirePermissions('comptabilite:valider')
  lettrer(@Body() dto: LettrerDto, @CurrentUser() user: AuthenticatedUser) {
    return this.lettrage.lettrer(dto.ligneIds, user);
  }

  /** Lettrage automatique par référence puis par montant, sur un compte (et un tiers) ou sur tous. */
  @Post('lettrage/automatique')
  @RequirePermissions('comptabilite:valider')
  lettrageAutomatique(
    @Body() dto: LettrageAutomatiqueDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.lettrage.automatique(dto, user);
  }

  @Delete('lettrage/:id')
  @RequirePermissions('comptabilite:valider')
  delettrer(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.lettrage.delettrer(id, user);
  }

  /** La balance âgée des tiers, arrêtée à une date. */
  @Get('balance-agee')
  @RequirePermissions('comptabilite:consulter')
  balanceAgee(@Query() q: BalanceAgeeDto) {
    return this.lettrage.balanceAgee({
      au: q.au,
      type: q.type,
      compteNumero: q.compte,
    });
  }

  /** Le relevé du compte d'un tiers en PDF ; pour un propriétaire, le compte rendu de gestion. */
  @Get('tiers/:code/releve')
  @RequirePermissions('comptabilite:exporter')
  releveTiers(
    @Param('code') code: string,
    @Query() filtre: FiltreEtatDto,
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) reponse: Response,
  ) {
    return this.envoyer(this.etats.releveTiers(code, filtre, user), reponse);
  }

  // ---------------------------------------------------------------- rapprochement bancaire

  /** Les comptes bancaires et portefeuilles, avec leur compte 52x/55x et ce qui reste à pointer. */
  @Get('rapprochement/comptes')
  @RequirePermissions('comptabilite:consulter')
  comptesRapprochement() {
    return this.rapprochement.comptes();
  }

  /** L'état du rapprochement d'un compte à une date : suspens de part et d'autre, pointages du mois, état conservé. */
  @Get('rapprochement/:compteId')
  @RequirePermissions('comptabilite:consulter')
  etatRapprochement(
    @Param('compteId', ParseUUIDPipe) compteId: string,
    @Query() q: DateRapprochementDto,
  ) {
    return this.rapprochement.etat(compteId, q.au);
  }

  @Post('rapprochement/:compteId/automatique')
  @RequirePermissions('comptabilite:valider')
  pointageAutomatique(
    @Param('compteId', ParseUUIDPipe) compteId: string,
    @Body() dto: DateRapprochementDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.rapprochement.automatique(compteId, dto.au, user);
  }

  @Post('rapprochement/pointages')
  @RequirePermissions('comptabilite:valider')
  pointer(@Body() dto: PointerDto, @CurrentUser() user: AuthenticatedUser) {
    return this.rapprochement.pointer(dto.releveLigneId, dto.ligneId, user);
  }

  @Delete('rapprochement/pointages/:releveLigneId')
  @RequirePermissions('comptabilite:valider')
  depointer(
    @Param('releveLigneId', ParseUUIDPipe) releveLigneId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.rapprochement.depointer(releveLigneId, user);
  }

  /** Comptabilise une ligne du relevé sans écriture (frais, agios) : pièce validée dans le journal de la banque. */
  @Post('rapprochement/releve/:releveLigneId/comptabiliser')
  @RequirePermissions('comptabilite:valider')
  comptabiliserReleve(
    @Param('releveLigneId', ParseUUIDPipe) releveLigneId: string,
    @Body() dto: ComptabiliserReleveDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.rapprochement.comptabiliser(releveLigneId, dto, user);
  }

  /** Arrête et conserve l'état de rapprochement à une date, avec le solde du relevé. */
  @Post('rapprochement/:compteId/etats')
  @RequirePermissions('comptabilite:valider')
  enregistrerEtatRapprochement(
    @Param('compteId', ParseUUIDPipe) compteId: string,
    @Body() dto: EnregistrerEtatRapprochementDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.rapprochement.enregistrer(compteId, dto, user);
  }

  @Get('rapprochement/etats/:id/pdf')
  @RequirePermissions('comptabilite:exporter')
  pdfEtatRapprochement(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) reponse: Response,
  ) {
    return this.envoyer(this.rapprochement.pdf(id, user), reponse);
  }

  // ---------------------------------------------------------------- TVA et retenues

  /** La TVA collectée et déductible du mois, les retenues à la source, et la liquidation faite ou à faire. */
  @Get('tva')
  @RequirePermissions('comptabilite:consulter')
  etatTva(@Query() q: MoisTvaDto) {
    return this.tva.etat(q.mois);
  }

  /** Liquide la TVA du mois : une pièce validée qui solde la TVA du mois sur la TVA due ou le crédit à reporter. */
  @Post('tva/liquidation')
  @RequirePermissions('comptabilite:valider')
  liquiderTva(
    @Body() dto: LiquiderTvaDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.tva.liquider(dto, user);
  }

  @Get('tva/pdf')
  @RequirePermissions('comptabilite:exporter')
  pdfTva(
    @Query() q: MoisTvaDto,
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) reponse: Response,
  ) {
    return this.envoyer(this.tva.pdf(q.mois, user), reponse);
  }

  @Get('tva/excel')
  @RequirePermissions('comptabilite:exporter')
  excelTva(
    @Query() q: MoisTvaDto,
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) reponse: Response,
  ) {
    return this.envoyer(this.tva.excel(q.mois, user), reponse);
  }

  // ---------------------------------------------------------------- immobilisations et amortissements

  /** Le registre des immobilisations à une date : valeurs, amortissements passés, valeur nette. */
  @Get('immobilisations')
  @RequirePermissions('comptabilite:consulter')
  listerImmobilisations(@Query() q: EtatImmobilisationsDto) {
    return this.immobilisations.liste(q.au);
  }

  /** Les comptes proposés pour un compte d'immobilisation (amortissement, dotation, sortie). */
  @Get('immobilisations/propositions')
  @RequirePermissions('comptabilite:consulter')
  propositionsImmobilisation(@Query('compte') compte = '') {
    return this.immobilisations.propositions(compte);
  }

  /** Les objets du patrimoine matériel qui n'ont pas encore de fiche. */
  @Get('immobilisations/materiels')
  @RequirePermissions('comptabilite:consulter')
  materielsImmobilisables(@Query('q') q?: string) {
    return this.immobilisations.materielsLibres(q);
  }

  @Get('immobilisations/dotations')
  @RequirePermissions('comptabilite:consulter')
  previsionDotations(@Query() q: MoisDotationsDto) {
    return this.immobilisations.previsionDotations(q.jusqua);
  }

  /** Passe les dotations de toutes les fiches jusqu'à la fin du mois : une pièce validée. */
  @Post('immobilisations/dotations')
  @RequirePermissions('comptabilite:valider')
  passerDotations(
    @Body() dto: PasserDotationsDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.immobilisations.passerDotations(dto, user);
  }

  @Get('immobilisations/etat/pdf')
  @RequirePermissions('comptabilite:exporter')
  pdfEtatImmobilisations(
    @Query() q: EtatImmobilisationsDto,
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) reponse: Response,
  ) {
    return this.envoyer(this.immobilisations.pdfEtat(q.au, user), reponse);
  }

  @Post('immobilisations')
  @RequirePermissions('comptabilite:creer')
  creerImmobilisation(
    @Body() dto: ImmobilisationDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.immobilisations.creer(dto, user);
  }

  @Get('immobilisations/:id')
  @RequirePermissions('comptabilite:consulter')
  immobilisation(@Param('id', ParseUUIDPipe) id: string) {
    return this.immobilisations.detail(id);
  }

  @Put('immobilisations/:id')
  @RequirePermissions('comptabilite:modifier')
  modifierImmobilisation(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ImmobilisationDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.immobilisations.modifier(id, dto, user);
  }

  @Delete('immobilisations/:id')
  @RequirePermissions('comptabilite:modifier')
  supprimerImmobilisation(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.immobilisations.supprimer(id, user);
  }

  /** Cession ou mise au rebut : une pièce validée qui complète les dotations puis solde la fiche. */
  @Post('immobilisations/:id/sortie')
  @RequirePermissions('comptabilite:valider')
  sortirImmobilisation(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SortieImmobilisationDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.immobilisations.sortir(id, dto, user);
  }

  @Get('immobilisations/:id/pdf')
  @RequirePermissions('comptabilite:exporter')
  pdfTableauAmortissement(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) reponse: Response,
  ) {
    return this.envoyer(this.immobilisations.pdfTableau(id, user), reponse);
  }
}
