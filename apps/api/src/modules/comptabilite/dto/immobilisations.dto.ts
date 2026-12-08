import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

const JOUR = /^\d{4}-\d{2}-\d{2}$/;
const MOIS = /^\d{4}-\d{2}$/;

export class ImmobilisationDto {
  @ApiProperty({ example: 'Toyota Hilux' })
  @IsString()
  @MaxLength(200)
  designation!: string;

  @ApiProperty({ example: '2451' })
  @IsString()
  @MaxLength(20)
  compteNumero!: string;

  @ApiPropertyOptional({ example: '2845', nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  compteAmortissementNumero?: string | null;

  @ApiPropertyOptional({ example: '6813', nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  compteDotationNumero?: string | null;

  @ApiPropertyOptional({ example: 'STR', nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  sectionCode?: string | null;

  @ApiPropertyOptional({
    description: 'L’objet du patrimoine matériel (« MTM 0003 »).',
    nullable: true,
  })
  @IsOptional()
  @IsUUID()
  materielId?: string | null;

  @ApiPropertyOptional({
    description: 'L’immobilisation dont celle-ci est un composant.',
    nullable: true,
  })
  @IsOptional()
  @IsUUID()
  parentId?: string | null;

  @ApiProperty({ example: '2026-03-02' })
  @Matches(JOUR, { message: 'La date s’écrit AAAA-MM-JJ.' })
  dateAcquisition!: string;

  @ApiProperty({ example: '2026-03-10' })
  @Matches(JOUR, { message: 'La date s’écrit AAAA-MM-JJ.' })
  dateMiseEnService!: string;

  @ApiProperty({ example: 14500000 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  valeurOrigine!: number;

  @ApiPropertyOptional({ example: 0 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  valeurResiduelle?: number;

  @ApiPropertyOptional({
    example: 60,
    nullable: true,
    description: 'En mois ; vide pour un bien qui ne s’amortit pas.',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1200)
  dureeMois?: number | null;

  @ApiPropertyOptional({
    example: '2026-03',
    description:
      'Le premier mois dont la dotation se passe ici ; par défaut, celui de la mise en service.',
  })
  @IsOptional()
  @Matches(MOIS, { message: 'Le mois s’écrit AAAA-MM.' })
  comptabiliseDepuis?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  fournisseur?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  reference?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string | null;
}

export class MoisDotationsDto {
  @ApiProperty({ example: '2026-11' })
  @Matches(MOIS, { message: 'Le mois s’écrit AAAA-MM.' })
  jusqua!: string;
}

export class PasserDotationsDto extends MoisDotationsDto {
  @ApiProperty({ description: 'Le journal des opérations diverses.' })
  @IsUUID()
  journalId!: string;
}

export class SortieImmobilisationDto {
  @ApiProperty({ enum: ['cession', 'rebut'] })
  @IsIn(['cession', 'rebut'])
  type!: 'cession' | 'rebut';

  @ApiProperty({ example: '2026-11-30' })
  @Matches(JOUR, { message: 'La date s’écrit AAAA-MM-JJ.' })
  date!: string;

  @ApiPropertyOptional({
    example: 10000000,
    description: 'Le prix de cession.',
  })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  prix?: number;

  @ApiPropertyOptional({
    example: '4852',
    description:
      'Le compte qui reçoit le prix : créance sur cession (par défaut) ou trésorerie.',
    nullable: true,
  })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  compteContrepartie?: string | null;

  @ApiProperty()
  @IsUUID()
  journalId!: string;

  @ApiProperty({ example: 'Véhicule vendu à un particulier' })
  @IsString()
  @MaxLength(500)
  motif!: string;
}

export class EtatImmobilisationsDto {
  @ApiPropertyOptional({ example: '2026-11-30' })
  @IsOptional()
  @Matches(JOUR, { message: 'La date s’écrit AAAA-MM-JJ.' })
  au?: string;
}
