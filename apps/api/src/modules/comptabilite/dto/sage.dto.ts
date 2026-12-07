import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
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
import {
  CHAMPS_SAGE,
  ENCODAGES,
  FORMATS_DATE,
  SEPARATEURS,
  type ChampSage,
  type FormatSage,
} from '../sage.regles';

const JOUR = /^\d{4}-\d{2}-\d{2}$/;
const MESSAGE_JOUR = 'Une date s’écrit AAAA-MM-JJ.';
const CODES = CHAMPS_SAGE.map((c) => c.code);

/** Le format du fichier d'écritures pour Sage. */
export class FormatSageDto implements FormatSage {
  @ApiProperty({ isArray: true, enum: CODES })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(CODES.length)
  @IsIn(CODES, { each: true, message: 'Cette colonne n’existe pas.' })
  colonnes!: ChampSage[];

  @ApiProperty({ enum: SEPARATEURS })
  @IsIn(SEPARATEURS)
  separateur!: FormatSage['separateur'];

  @ApiProperty({ enum: FORMATS_DATE })
  @IsIn(FORMATS_DATE)
  formatDate!: FormatSage['formatDate'];

  @ApiProperty({ enum: [',', '.'] })
  @IsIn([',', '.'])
  separateurDecimal!: FormatSage['separateurDecimal'];

  @ApiProperty()
  @IsBoolean()
  entete!: boolean;

  @ApiPropertyOptional({
    nullable: true,
    description:
      'Numéros complétés par des zéros à droite jusqu’à cette longueur',
  })
  @IsOptional()
  @IsInt()
  @Min(4)
  @Max(13)
  longueurCompte!: number | null;

  @ApiProperty({ enum: ENCODAGES })
  @IsIn(ENCODAGES)
  encodage!: FormatSage['encodage'];

  @ApiProperty()
  @IsBoolean()
  tronquerTextes!: boolean;
}

/** Le fichier d'écritures d'une période. */
export class ExportEcrituresSageDto {
  @ApiPropertyOptional({ description: 'Par défaut, l’exercice en cours' })
  @IsOptional()
  @IsUUID()
  exerciceId?: string;

  @ApiPropertyOptional({ example: '2026-11-01' })
  @IsOptional()
  @Matches(JOUR, { message: MESSAGE_JOUR })
  du?: string;

  @ApiPropertyOptional({ example: '2026-11-30' })
  @IsOptional()
  @Matches(JOUR, { message: MESSAGE_JOUR })
  au?: string;

  @ApiPropertyOptional({
    description: 'Codes des journaux, séparés par des virgules ; vide : tous',
    example: 'VT,BQE',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    Array.isArray(value)
      ? value
      : typeof value === 'string'
        ? value.split(',').filter((v) => v.trim())
        : value,
  )
  @IsArray()
  @IsString({ each: true })
  @MaxLength(10, { each: true })
  journaux?: string[];

  @ApiPropertyOptional({ description: 'Exporter aussi les à-nouveaux' })
  @IsOptional()
  @Transform(versBooleen)
  @IsBoolean()
  aNouveaux?: boolean;
}

/** La balance à une date. */
export class ExportBalanceSageDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  exerciceId?: string;

  @ApiPropertyOptional({ example: '2026-11-30' })
  @IsOptional()
  @Matches(JOUR, { message: MESSAGE_JOUR })
  au?: string;
}

export class TableauSageDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  exerciceId?: string;
}

/** La balance de Sage à comparer, à la fin d'un mois. */
export class ComparerBalanceSageDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  exerciceId?: string;

  @ApiProperty({ example: '2026-11' })
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, { message: 'Le mois s’écrit AAAA-MM.' })
  mois!: string;
}
