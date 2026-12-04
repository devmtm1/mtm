import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags } from '@nestjs/swagger';
import { MAX_ASSET_SIZE } from '../../common/storage/asset-validation';
import { AuditService } from '../audit/audit.service';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RequirePermissions } from '../auth/decorators/require-permissions.decorator';
import {
  AutoriserReversementDto,
  CreateReversementLoyerDto,
  MotifDto,
  PayerDto,
  QueryReversementsDto,
  QuerySituationsDto,
} from './dto/tresorerie.dto';
import { ReversementsLoyersService } from './reversements-loyers.service';

/**
 * Gestion locative : ce qui revient à chaque propriétaire (loyers et séjours encaissés, moins les honoraires de
 * gestion), et les reversements de loyers (demande, autorisation, paiement avec preuve).
 */
@ApiTags('finances')
@Controller('finances')
export class ReversementsLoyersController {
  constructor(
    private readonly reversements: ReversementsLoyersService,
    private readonly audit: AuditService,
  ) {}

  @Get('proprietaires/situation-loyers')
  @RequirePermissions('finances:consulter')
  situations(@Query() query: QuerySituationsDto) {
    return this.reversements.situations(query.proprietaireId);
  }

  @Get('reversements-loyers')
  @RequirePermissions('finances:consulter')
  lister(@Query() query: QueryReversementsDto) {
    return this.reversements.lister(query);
  }

  @Post('reversements-loyers')
  @RequirePermissions('finances:creer')
  async creer(
    @Body() dto: CreateReversementLoyerDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const reversement = await this.reversements.creer(dto, user);
    await this.audit.record({
      userId: user.id,
      action: 'finances.reversement_loyer_demande',
      entityType: 'ReversementLoyer',
      entityId: reversement.id,
      newValue: {
        montant: reversement.montant,
        proprietaireId: dto.proprietaireId,
      },
      justification: dto.motif,
    });
    return reversement;
  }

  /** La Direction (ou un délégué) autorise ; le contrôle du pouvoir est dans le service. */
  @Post('reversements-loyers/:id/autoriser')
  @RequirePermissions('finances:consulter')
  async autoriser(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AutoriserReversementDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const reversement = await this.reversements.autoriser(id, dto, user);
    await this.audit.record({
      userId: user.id,
      action: 'finances.reversement_loyer_autorise',
      entityType: 'ReversementLoyer',
      entityId: id,
      newValue: { montant: reversement.montant },
      justification: dto.motif,
    });
    return reversement;
  }

  @Post('reversements-loyers/:id/rejeter')
  @RequirePermissions('finances:valider')
  async rejeter(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: MotifDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const reversement = await this.reversements.rejeter(id, dto.motif);
    await this.audit.record({
      userId: user.id,
      action: 'finances.reversement_loyer_rejete',
      entityType: 'ReversementLoyer',
      entityId: id,
      justification: dto.motif,
    });
    return reversement;
  }

  @Post('reversements-loyers/:id/payer')
  @RequirePermissions('finances:payer')
  async payer(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PayerDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const reversement = await this.reversements.payer(id, dto, user);
    await this.audit.record({
      userId: user.id,
      action: 'finances.reversement_loyer_paye',
      entityType: 'ReversementLoyer',
      entityId: id,
      newValue: {
        montant: reversement.montant,
        mode: dto.modePaiement,
        reference: dto.reference,
        datePaiement: dto.datePaiement,
      },
    });
    return reversement;
  }

  @Post('reversements-loyers/:id/justificatif')
  @RequirePermissions('finances:payer')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: MAX_ASSET_SIZE } }),
  )
  joindre(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: Express.Multer.File | undefined,
  ) {
    return this.reversements.joindreJustificatif(id, file);
  }
}
