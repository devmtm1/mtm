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
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags } from '@nestjs/swagger';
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
import { MAX_TAILLE_IMPORT } from '../terrains/import/lecture-tableur';

@ApiTags('comptabilite')
@Controller('comptabilite')
export class ComptabiliteController {
  constructor(
    private readonly exercices: ExercicesService,
    private readonly comptes: ComptesService,
  ) {}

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

  @Post('periodes/:id/cloturer')
  @RequirePermissions('comptabilite:valider')
  cloturer(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.exercices.cloturerPeriode(id, user);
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
}
