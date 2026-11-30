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
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { MAX_VIDEO_SIZE } from '../../common/storage/asset-validation';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/auth.types';
import { RequirePermissions } from '../auth/decorators/require-permissions.decorator';
import {
  CreateVisiteTerrainDto,
  DeposerFichierVisiteDto,
  ListerVisitesTerrainDto,
  UpdateVisiteTerrainDto,
} from './dto/visites-terrain.dto';
import { VisitesTerrainService } from './visites-terrain.service';

@ApiTags('visites-terrain')
@Controller('visites-terrain')
export class VisitesTerrainController {
  constructor(private readonly visites: VisitesTerrainService) {}

  @Get('options')
  @RequirePermissions('visites:consulter')
  options() {
    return this.visites.options();
  }

  @Get('tableau')
  @RequirePermissions('visites:consulter')
  tableau(@CurrentUser() user: AuthenticatedUser) {
    return this.visites.tableau(user);
  }

  @Get()
  @RequirePermissions('visites:consulter')
  lister(
    @Query() query: ListerVisitesTerrainDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.visites.lister(query, user);
  }

  @Post()
  @RequirePermissions('visites:creer')
  creer(
    @Body() dto: CreateVisiteTerrainDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.visites.creer(dto, user);
  }

  @Get(':id')
  @RequirePermissions('visites:consulter')
  detail(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.visites.detail(id, user);
  }

  @Patch(':id')
  @RequirePermissions('visites:modifier')
  modifier(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateVisiteTerrainDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.visites.modifier(id, dto, user);
  }

  /** Photo, vidéo courte ou rapport (PDF, Word) : le type est reconnu d'après le fichier. */
  @Post(':id/fichiers')
  @RequirePermissions('visites:modifier')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: MAX_VIDEO_SIZE } }),
  )
  ajouterFichier(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DeposerFichierVisiteDto,
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    if (!file) throw new BadRequestException('Un fichier est obligatoire');
    return this.visites.ajouterFichier(id, dto, file, user);
  }

  @Delete(':id/fichiers/:fichierId')
  @RequirePermissions('visites:modifier')
  async retirerFichier(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('fichierId', ParseUUIDPipe) fichierId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    await this.visites.retirerFichier(id, fichierId, user);
    return { retire: true };
  }

  /** Compte rendu PDF de la visite, généré à la demande à partir de la fiche. */
  @Get(':id/rapport')
  @RequirePermissions('visites:consulter')
  async rapport(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Res() res: Response,
  ) {
    const { buffer, nom } = await this.visites.rapport(id, user);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${nom}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.end(buffer);
  }
}
