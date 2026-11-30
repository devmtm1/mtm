import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsDateString,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { CONCLUSIONS_VISITE, MOTIFS_VISITE } from '../visites-terrain.regles';

class ContenuVisiteDto {
  @ApiPropertyOptional({ description: 'Le terrain du catalogue visité.' })
  @IsOptional()
  @IsUUID()
  terrainId?: string;

  @ApiPropertyOptional({
    description: 'Lieu hors catalogue, décrit librement.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  lieu?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  commune?: string;

  @ApiPropertyOptional({ enum: MOTIFS_VISITE })
  @IsOptional()
  @IsIn(MOTIFS_VISITE)
  motif?: (typeof MOTIFS_VISITE)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(10)
  heure?: string;

  @ApiPropertyOptional({ description: 'Les personnes présentes.' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  equipe?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  acces?: string;
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  environnement?: string;
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  occupation?: string;
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  constructions?: string;
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  risques?: string;
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  observations?: string;

  @ApiPropertyOptional({ enum: CONCLUSIONS_VISITE })
  @IsOptional()
  @IsIn(CONCLUSIONS_VISITE)
  conclusion?: (typeof CONCLUSIONS_VISITE)[number];

  @ApiPropertyOptional({ description: 'Ce qu’il reste à faire.' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  suite?: string;
}

export class CreateVisiteTerrainDto extends ContenuVisiteDto {
  @ApiProperty({ description: 'Jour de la visite (AAAA-MM-JJ).' })
  @IsDateString()
  dateVisite!: string;
}

export class UpdateVisiteTerrainDto extends ContenuVisiteDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  dateVisite?: string;
}

export class ListerVisitesTerrainDto {
  @ApiPropertyOptional({
    description: 'Référence, lieu, commune, terrain, équipe.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional() @IsOptional() @IsUUID() terrainId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() auteurId?: string;

  @ApiPropertyOptional({ enum: CONCLUSIONS_VISITE })
  @IsOptional()
  @IsIn(CONCLUSIONS_VISITE)
  conclusion?: (typeof CONCLUSIONS_VISITE)[number];

  @ApiPropertyOptional({ enum: MOTIFS_VISITE })
  @IsOptional()
  @IsIn(MOTIFS_VISITE)
  motif?: (typeof MOTIFS_VISITE)[number];

  @ApiPropertyOptional() @IsOptional() @IsDateString() depuis?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() jusqua?: string;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;
}

export class DeposerFichierVisiteDto {
  @ApiPropertyOptional({
    description: 'Titre de la pièce (le nom du fichier par défaut).',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  titre?: string;
}
