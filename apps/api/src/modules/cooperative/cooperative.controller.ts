import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FileInterceptor, FilesInterceptor } from '@nestjs/platform-express';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { PublicCache } from '../../common/http/public-cache.decorator';
import { MAX_ASSET_SIZE } from '../../common/storage/asset-validation';
import { AuditService } from '../audit/audit.service';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { RequirePermissions } from '../auth/decorators/require-permissions.decorator';
import { CompanyProfileService } from '../company/company-profile.service';
import { CooperativeDemandesService } from './cooperative-demandes.service';
import { renderFicheTerrain } from './cooperative-fiche-pdf';
import { CooperativeService, MAX_PHOTOS } from './cooperative.service';
import {
  ClicWhatsappDto,
  CreateCooperativeOfferDto,
  CreateCooperativeProjectDto,
  CreateCooperativeRequestDto,
  LegendeMediaDto,
  PublicationDto,
  QueryCooperativeRequestsDto,
  StatutOffreDto,
  UpdateCooperativeOfferDto,
  UpdateCooperativeProjectDto,
  UpdateCooperativeRequestDto,
} from './dto/cooperative.dto';

/** Mêmes limites que les autres formulaires du site (5 envois par minute et par adresse, par défaut). */
const LIMITE_FORMULAIRE = {
  default: {
    limit: Number.parseInt(process.env.CONTACT_RATE_LIMIT_MAX ?? '5', 10),
    ttl: Number.parseInt(process.env.CONTACT_RATE_LIMIT_TTL ?? '60', 10) * 1000,
  },
};

/**
 * Page « Coopérative d'habitat » : lectures publiques (réalisations, terrains, fiche PDF), dépôt d'une demande de
 * partenariat, mesure des clics WhatsApp ; et sous `admin/`, la gestion par l'équipe MTM (Site web › Coopératives).
 * Contenus : droits `content:*` ; demandes reçues : droits `contact:*`, comme les autres demandes du site.
 */
@ApiTags('cooperative')
@Controller('cooperative')
export class CooperativeController {
  constructor(
    private readonly coop: CooperativeService,
    private readonly demandes: CooperativeDemandesService,
    private readonly audit: AuditService,
    private readonly societe: CompanyProfileService,
    private readonly config: ConfigService,
  ) {}

  // --- Site public -------------------------------------------------------

  @Public()
  @PublicCache()
  @Get('realisations')
  realisations() {
    return this.coop.realisationsPubliques();
  }

  @Public()
  @PublicCache()
  @Get('realisations/:slug')
  realisation(@Param('slug') slug: string) {
    return this.coop.realisationPublique(slug);
  }

  @Public()
  @PublicCache()
  @Get('terrains')
  terrains() {
    return this.coop.terrainsPublics();
  }

  @Public()
  @PublicCache()
  @Get('terrains/:slug')
  terrain(@Param('slug') slug: string) {
    return this.coop.terrainPublic(slug);
  }

  @Public()
  @Get('terrains/:slug/fiche.pdf')
  async fiche(
    @Param('slug') slug: string,
    @Res({ passthrough: true }) reponse: Response,
  ) {
    const offre = await this.coop.trouverTerrainPublic(slug);
    const site = (this.config.get<string>('PUBLIC_WEB_URL') ?? '').replace(
      /\/$/,
      '',
    );
    const contenu = renderFicheTerrain(
      {
        nom: offre.nom,
        region: offre.region,
        localisation: offre.localisation,
        superficieParcelle: offre.superficieParcelle,
        superficieTotale: offre.superficieTotale,
        typeDocument: offre.typeDocument,
        prixIndicatif:
          offre.prixIndicatif === null ? null : Number(offre.prixIndicatif),
        nombreParcelles: offre.nombreParcelles,
        modalitesPaiement: offre.modalitesPaiement,
        description: offre.description,
        statut: offre.statut,
        lien: `${site}/cooperative-habitat/terrains/${offre.slug}`,
      },
      await this.societe.getSociete(),
      await this.coop.couvertureJpeg(offre.medias[0]),
    );
    reponse.setHeader('Content-Type', 'application/pdf');
    reponse.setHeader(
      'Content-Disposition',
      `attachment; filename="fiche-terrain-${offre.slug}.pdf"`,
    );
    return new StreamableFile(contenu);
  }

  @Public()
  @Throttle(LIMITE_FORMULAIRE)
  @Post('demandes')
  async deposer(@Body() dto: CreateCooperativeRequestDto) {
    const { enregistre, demande } = await this.demandes.creer(dto);
    if (enregistre && demande) {
      await this.audit.record({
        action: 'cooperative.demande.created',
        entityType: 'CooperativeRequest',
        entityId: demande.id,
        newValue: {
          nomCooperative: demande.nomCooperative,
          offerId: demande.offerId,
        },
      });
    }
    return { success: true };
  }

  /** Un clic sur un bouton WhatsApp de la page, compté sans rien savoir du visiteur. */
  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('clics-whatsapp')
  @HttpCode(204)
  async clicWhatsapp(@Body() dto: ClicWhatsappDto): Promise<void> {
    await this.demandes.enregistrerClic(dto.offerId);
  }

  // --- Back-office : synthèse et demandes --------------------------------

  @Get('admin/synthese')
  @RequirePermissions('content:consulter')
  synthese() {
    return this.demandes.synthese();
  }

  @Get('admin/demandes')
  @RequirePermissions('contact:consulter')
  listerDemandes(@Query() query: QueryCooperativeRequestsDto) {
    return this.demandes.lister(query);
  }

  @Get('admin/demandes/export.csv')
  @RequirePermissions('contact:consulter')
  async exporterDemandes(
    @Query() query: QueryCooperativeRequestsDto,
    @Res({ passthrough: true }) reponse: Response,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const csv = await this.demandes.exporterCsv(query);
    await this.audit.record({
      userId: user.id,
      action: 'cooperative.demandes.exported',
      entityType: 'CooperativeRequest',
      newValue: { ...query },
    });
    const jour = new Date().toISOString().slice(0, 10);
    reponse.setHeader('Content-Type', 'text/csv; charset=utf-8');
    reponse.setHeader(
      'Content-Disposition',
      `attachment; filename="demandes-cooperatives-${jour}.csv"`,
    );
    return new StreamableFile(Buffer.from(csv, 'utf-8'));
  }

  @Patch('admin/demandes/:id')
  @RequirePermissions('contact:modifier')
  async modifierDemande(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCooperativeRequestDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const { demande, ancienStatut } = await this.demandes.modifier(id, dto);
    await this.audit.record({
      userId: user.id,
      action: 'cooperative.demande.updated',
      entityType: 'CooperativeRequest',
      entityId: id,
      oldValue: { statut: ancienStatut },
      newValue: {
        statut: demande.statut,
        noteModifiee: dto.noteInterne !== undefined,
      },
    });
    return demande;
  }

  // --- Back-office : réalisations ----------------------------------------

  @Get('admin/realisations')
  @RequirePermissions('content:consulter')
  realisationsAdmin() {
    return this.coop.realisationsAdmin();
  }

  @Post('admin/realisations')
  @RequirePermissions('content:creer')
  async creerRealisation(
    @Body() dto: CreateCooperativeProjectDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const projet = await this.coop.creerRealisation(dto, user);
    await this.trace(
      user,
      'cooperative.realisation.created',
      'CooperativeProject',
      projet.id,
      {
        nom: projet.nom,
        isActive: projet.isActive,
      },
    );
    return projet;
  }

  @Patch('admin/realisations/:id')
  @RequirePermissions('content:modifier')
  async modifierRealisation(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCooperativeProjectDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const projet = await this.coop.modifierRealisation(id, dto);
    await this.trace(
      user,
      'cooperative.realisation.updated',
      'CooperativeProject',
      id,
      { ...dto },
    );
    return projet;
  }

  @Patch('admin/realisations/:id/publication')
  @RequirePermissions('content:publier')
  async publierRealisation(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PublicationDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const projet = await this.coop.publierRealisation(id, dto.isActive);
    await this.trace(
      user,
      dto.isActive
        ? 'cooperative.realisation.published'
        : 'cooperative.realisation.unpublished',
      'CooperativeProject',
      id,
    );
    return projet;
  }

  @Delete('admin/realisations/:id')
  @RequirePermissions('content:supprimer')
  async supprimerRealisation(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    await this.coop.supprimerRealisation(id);
    await this.trace(
      user,
      'cooperative.realisation.deleted',
      'CooperativeProject',
      id,
    );
    return { success: true };
  }

  @Post('admin/realisations/:id/photos')
  @RequirePermissions('content:modifier')
  @UseInterceptors(
    FilesInterceptor('files', MAX_PHOTOS, {
      limits: { fileSize: MAX_ASSET_SIZE },
    }),
  )
  async photosRealisation(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFiles() files: Express.Multer.File[] | undefined,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const resultat = await this.coop.ajouterPhotos(
      { projectId: id },
      files ?? [],
    );
    await this.trace(
      user,
      'cooperative.realisation.photos.added',
      'CooperativeProject',
      id,
      resultat,
    );
    return resultat;
  }

  @Post('admin/realisations/:id/logo')
  @RequirePermissions('content:modifier')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: MAX_ASSET_SIZE } }),
  )
  async logoRealisation(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    if (!file) throw new BadRequestException('Un logo est obligatoire');
    const projet = await this.coop.logoRealisation(id, file);
    await this.trace(
      user,
      'cooperative.realisation.logo.updated',
      'CooperativeProject',
      id,
    );
    return projet;
  }

  @Delete('admin/realisations/:id/logo')
  @RequirePermissions('content:modifier')
  async retirerLogo(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const projet = await this.coop.retirerLogo(id);
    await this.trace(
      user,
      'cooperative.realisation.logo.deleted',
      'CooperativeProject',
      id,
    );
    return projet;
  }

  // --- Back-office : terrains --------------------------------------------

  @Get('admin/terrains')
  @RequirePermissions('content:consulter')
  terrainsAdmin() {
    return this.coop.terrainsAdmin();
  }

  @Post('admin/terrains')
  @RequirePermissions('content:creer')
  async creerTerrain(
    @Body() dto: CreateCooperativeOfferDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const offre = await this.coop.creerTerrain(dto, user);
    await this.trace(
      user,
      'cooperative.terrain.created',
      'CooperativeOffer',
      offre.id,
      {
        nom: offre.nom,
        prixIndicatif:
          offre.prixIndicatif === null ? null : Number(offre.prixIndicatif),
        isActive: offre.isActive,
      },
    );
    return offre;
  }

  @Patch('admin/terrains/:id')
  @RequirePermissions('content:modifier')
  async modifierTerrain(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCooperativeOfferDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const offre = await this.coop.modifierTerrain(id, dto);
    await this.trace(
      user,
      'cooperative.terrain.updated',
      'CooperativeOffer',
      id,
      { ...dto },
    );
    return offre;
  }

  @Patch('admin/terrains/:id/statut')
  @RequirePermissions('content:modifier')
  async statutTerrain(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: StatutOffreDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const { offre, ancienStatut } = await this.coop.statutTerrain(
      id,
      dto.statut,
    );
    await this.audit.record({
      userId: user.id,
      action: 'cooperative.terrain.status',
      entityType: 'CooperativeOffer',
      entityId: id,
      oldValue: { statut: ancienStatut },
      newValue: { statut: offre.statut },
    });
    return offre;
  }

  @Patch('admin/terrains/:id/publication')
  @RequirePermissions('content:publier')
  async publierTerrain(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PublicationDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const offre = await this.coop.publierTerrain(id, dto.isActive);
    await this.trace(
      user,
      dto.isActive
        ? 'cooperative.terrain.published'
        : 'cooperative.terrain.unpublished',
      'CooperativeOffer',
      id,
    );
    return offre;
  }

  @Delete('admin/terrains/:id')
  @RequirePermissions('content:supprimer')
  async supprimerTerrain(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    await this.coop.supprimerTerrain(id);
    await this.trace(
      user,
      'cooperative.terrain.deleted',
      'CooperativeOffer',
      id,
    );
    return { success: true };
  }

  @Post('admin/terrains/:id/photos')
  @RequirePermissions('content:modifier')
  @UseInterceptors(
    FilesInterceptor('files', MAX_PHOTOS, {
      limits: { fileSize: MAX_ASSET_SIZE },
    }),
  )
  async photosTerrain(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFiles() files: Express.Multer.File[] | undefined,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const resultat = await this.coop.ajouterPhotos(
      { offerId: id },
      files ?? [],
    );
    await this.trace(
      user,
      'cooperative.terrain.photos.added',
      'CooperativeOffer',
      id,
      resultat,
    );
    return resultat;
  }

  // --- Back-office : photos ----------------------------------------------

  @Patch('admin/photos/:id')
  @RequirePermissions('content:modifier')
  legendePhoto(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: LegendeMediaDto,
  ) {
    return this.coop.legendePhoto(id, dto.legende);
  }

  @Post('admin/photos/:id/couverture')
  @RequirePermissions('content:modifier')
  couverture(@Param('id', ParseUUIDPipe) id: string) {
    return this.coop.photoEnCouverture(id);
  }

  @Delete('admin/photos/:id')
  @RequirePermissions('content:modifier')
  async supprimerPhoto(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    await this.coop.supprimerPhoto(id);
    await this.trace(user, 'cooperative.photo.deleted', 'CooperativeMedia', id);
    return { success: true };
  }

  // --- Interne -----------------------------------------------------------

  private trace(
    user: AuthenticatedUser,
    action: string,
    entityType: string,
    entityId: string,
    newValue?: Record<string, unknown>,
  ) {
    return this.audit.record({
      userId: user.id,
      action,
      entityType,
      entityId,
      newValue,
    });
  }
}
