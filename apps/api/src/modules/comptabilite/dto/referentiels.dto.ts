import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import {
  ACTIVITES,
  SENS_CATEGORIE,
  STATUTS_REFERENTIEL,
  TYPES_JOURNAL,
  TYPES_TAXE,
} from '../referentiels.regles';

class Intitule {
  @ApiProperty({ example: 'Banque CBAO' })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  intitule!: string;
}

// ------------------------------------------------------------------ journaux

export class CreerJournalDto extends Intitule {
  @ApiProperty({ example: 'BQ1' })
  @IsString()
  @MaxLength(10)
  code!: string;

  @ApiProperty({ enum: TYPES_JOURNAL })
  @IsIn(TYPES_JOURNAL)
  type!: (typeof TYPES_JOURNAL)[number];

  @ApiPropertyOptional({
    description: 'Compte de classe 5 (journal de trésorerie)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  compteNumero?: string | null;
}

export class ModifierJournalDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  intitule?: string;

  @ApiPropertyOptional({
    description: 'Compte de classe 5 (journal de trésorerie)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  compteNumero?: string;

  @ApiPropertyOptional({ enum: STATUTS_REFERENTIEL })
  @IsOptional()
  @IsIn(STATUTS_REFERENTIEL)
  statut?: (typeof STATUTS_REFERENTIEL)[number];
}

// ------------------------------------------------------------------ taxes

export class CreerTaxeDto extends Intitule {
  @ApiProperty({ example: 'TVA18' })
  @IsString()
  @MaxLength(10)
  code!: string;

  @ApiProperty({ enum: TYPES_TAXE })
  @IsIn(TYPES_TAXE)
  type!: (typeof TYPES_TAXE)[number];

  @ApiProperty({ example: 18, description: 'En pour cent' })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  taux!: number;

  @ApiProperty({ example: '4432' })
  @IsString()
  @MaxLength(20)
  compteNumero!: string;
}

export class ModifierTaxeDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  intitule?: string;

  @ApiPropertyOptional({ description: 'En pour cent' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  taux?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(20)
  compteNumero?: string;

  @ApiPropertyOptional({ enum: STATUTS_REFERENTIEL })
  @IsOptional()
  @IsIn(STATUTS_REFERENTIEL)
  statut?: (typeof STATUTS_REFERENTIEL)[number];
}

// ------------------------------------------------------------------ sections

export class CreerSectionDto extends Intitule {
  @ApiProperty({ example: 'LOC' })
  @IsString()
  @MaxLength(10)
  code!: string;

  @ApiPropertyOptional({ enum: ACTIVITES })
  @IsOptional()
  @IsIn(ACTIVITES)
  activite?: (typeof ACTIVITES)[number] | null;
}

export class ModifierSectionDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  intitule?: string;

  @ApiPropertyOptional({ enum: ACTIVITES, nullable: true })
  @IsOptional()
  @IsIn([...ACTIVITES, null])
  activite?: (typeof ACTIVITES)[number] | null;

  @ApiPropertyOptional({ enum: STATUTS_REFERENTIEL })
  @IsOptional()
  @IsIn(STATUTS_REFERENTIEL)
  statut?: (typeof STATUTS_REFERENTIEL)[number];
}

// ------------------------------------------------------------------ articles

export class CreerArticleDto extends Intitule {
  @ApiProperty({ example: 'HONGES' })
  @IsString()
  @MaxLength(10)
  code!: string;

  @ApiProperty({ example: '7061' })
  @IsString()
  @MaxLength(20)
  compteNumero!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  taxeId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  sectionId?: string | null;
}

export class ModifierArticleDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  intitule?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(20)
  compteNumero?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsUUID()
  taxeId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsUUID()
  sectionId?: string | null;

  @ApiPropertyOptional({ enum: STATUTS_REFERENTIEL })
  @IsOptional()
  @IsIn(STATUTS_REFERENTIEL)
  statut?: (typeof STATUTS_REFERENTIEL)[number];
}

// ------------------------------------------------------------------ rattachements

export class RattacherTresorerieDto {
  @ApiProperty({ example: '5211', description: 'Compte de classe 5' })
  @IsString()
  @MaxLength(20)
  compteNumero!: string;
}

export class RattacherCategorieDto {
  @ApiProperty({ enum: SENS_CATEGORIE })
  @IsIn(SENS_CATEGORIE)
  sens!: (typeof SENS_CATEGORIE)[number];

  @ApiProperty({ example: 'loyer_bureaux' })
  @IsString()
  @MaxLength(80)
  categorie!: string;

  @ApiProperty({
    example: '6222',
    description: 'Classe 6 (dépense) ou 7 (recette)',
  })
  @IsString()
  @MaxLength(20)
  compteNumero!: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsUUID()
  sectionId?: string | null;
}
