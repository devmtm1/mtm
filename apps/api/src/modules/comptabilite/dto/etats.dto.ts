import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { versBooleen } from '../../../common/utils/booleen.transform';

const JOUR = /^\d{4}-\d{2}-\d{2}$/;
const MESSAGE_JOUR = 'Une date s’écrit AAAA-MM-JJ.';

/** Ce que tous les états partagent : l'exercice, la période, le brouillard, et le format de l'export. */
export class FiltreEtatDto {
  @ApiPropertyOptional({ description: 'Par défaut, l’exercice en cours' })
  @IsOptional()
  @IsUUID()
  exerciceId?: string;

  @ApiPropertyOptional({
    example: '2026-11-01',
    description: 'Par défaut, le début de l’exercice',
  })
  @IsOptional()
  @Matches(JOUR, { message: MESSAGE_JOUR })
  du?: string;

  @ApiPropertyOptional({
    example: '2026-11-30',
    description: 'Par défaut, la fin de l’exercice',
  })
  @IsOptional()
  @Matches(JOUR, { message: MESSAGE_JOUR })
  au?: string;

  @ApiPropertyOptional({
    description: 'Compter aussi les pièces au brouillard (simulation)',
  })
  @IsOptional()
  @Transform(versBooleen)
  @IsBoolean()
  brouillard?: boolean;
}

export class FiltreJournauxDto extends FiltreEtatDto {
  @ApiPropertyOptional({ description: 'Un seul journal' })
  @IsOptional()
  @IsUUID()
  journalId?: string;
}

export class FiltreComptesDto extends FiltreEtatDto {
  @ApiPropertyOptional({
    enum: ['general', 'tiers'],
    description: 'general par défaut',
  })
  @IsOptional()
  @IsIn(['general', 'tiers'])
  type?: 'general' | 'tiers';

  @ApiPropertyOptional({
    example: '4',
    description: 'Du compte (ou début de numéro)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  compteDe?: string;

  @ApiPropertyOptional({
    example: '4',
    description: 'Au compte (« 4 » comprend 4011)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  compteA?: string;

  @ApiPropertyOptional({ description: 'Une seule classe, de 1 à 8' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(8)
  classe?: number;

  @ApiPropertyOptional({
    example: 'FRS00001',
    description: 'Un seul tiers (grand livre des tiers)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  tiersCode?: string;
}

export const FORMATS_EXPORT = ['pdf', 'xlsx'] as const;
export type FormatExport = (typeof FORMATS_EXPORT)[number];

const MESSAGE_FORMAT = 'Le format est pdf ou xlsx.';

export class ExportJournauxDto extends FiltreJournauxDto {
  @ApiPropertyOptional({ enum: FORMATS_EXPORT })
  @IsIn(FORMATS_EXPORT, { message: MESSAGE_FORMAT })
  format!: FormatExport;
}

export class ExportComptesDto extends FiltreComptesDto {
  @ApiPropertyOptional({ enum: FORMATS_EXPORT })
  @IsIn(FORMATS_EXPORT, { message: MESSAGE_FORMAT })
  format!: FormatExport;
}

/** Les états financiers : un exercice, arrêtés à une date (sa fin par défaut). */
export class FiltreEtatsFinanciersDto {
  @ApiPropertyOptional({ description: 'Par défaut, l’exercice en cours' })
  @IsOptional()
  @IsUUID()
  exerciceId?: string;

  @ApiPropertyOptional({
    example: '2026-11-30',
    description: 'Par défaut, la fin de l’exercice',
  })
  @IsOptional()
  @Matches(JOUR, { message: MESSAGE_JOUR })
  au?: string;
}
