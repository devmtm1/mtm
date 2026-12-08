import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { versBooleen } from '../../../common/utils/booleen.transform';
import { NATURES, REPORTS, STATUTS_COMPTE } from '../comptes.regles';

export class ListerComptesDto {
  @ApiPropertyOptional({ description: 'Classe de 1 à 9 (1 par défaut)' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(9)
  classe?: number;

  @ApiPropertyOptional({ description: 'Début du numéro, ou mot de l’intitulé' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({ description: 'Montrer aussi les comptes en sommeil' })
  @IsOptional()
  @Transform(versBooleen)
  @IsBoolean()
  sommeil?: boolean;
}

class ReglagesCompteDto {
  @ApiPropertyOptional({ enum: NATURES })
  @IsOptional()
  @IsIn(NATURES)
  nature?: (typeof NATURES)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  collectif?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  lettrable?: boolean;

  @ApiPropertyOptional({ enum: REPORTS })
  @IsOptional()
  @IsIn(REPORTS)
  reportANouveau?: (typeof REPORTS)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  analytiqueObligatoire?: boolean;

  @ApiPropertyOptional({
    example: 'BJ/DK',
    description:
      'Rubrique des états financiers (débiteur/créditeur) ; vide : celle du référentiel SYSCOHADA',
  })
  @IsOptional()
  @IsString()
  @MaxLength(5)
  rubrique?: string;
}

export class CreerCompteDto extends ReglagesCompteDto {
  @ApiProperty({ example: '473110' })
  @IsString()
  @MaxLength(20)
  numero!: string;

  @ApiProperty({ example: 'Mandants — loyers à reverser' })
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  intitule!: string;
}

export class ModifierCompteDto extends ReglagesCompteDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  intitule?: string;

  @ApiPropertyOptional({ enum: STATUTS_COMPTE })
  @IsOptional()
  @IsIn(STATUTS_COMPTE)
  statut?: (typeof STATUTS_COMPTE)[number];
}

export class ImporterPlanDto {
  @ApiPropertyOptional({
    description: 'Sans cette option, l’import montre seulement ce qu’il ferait',
  })
  @IsOptional()
  @Transform(versBooleen)
  @IsBoolean()
  appliquer?: boolean;

  @ApiPropertyOptional({
    description: 'Remplacer les intitulés différents par ceux du fichier',
  })
  @IsOptional()
  @Transform(versBooleen)
  @IsBoolean()
  remplacerIntitules?: boolean;
}

export class StatutBrancheDto {
  @ApiProperty({
    enum: STATUTS_COMPTE,
    description:
      'sommeil : le compte et ses sous-comptes ; actif : la branche et les comptes au-dessus',
  })
  @IsIn(STATUTS_COMPTE)
  statut!: (typeof STATUTS_COMPTE)[number];
}
