import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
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
import { STATUTS_REFERENTIEL } from '../referentiels.regles';
import {
  DELAI_REGLEMENT_MAX,
  MODES_REGLEMENT,
  TYPES_TIERS,
} from '../tiers.regles';

export class ListerTiersDto {
  @ApiPropertyOptional({ enum: TYPES_TIERS })
  @IsOptional()
  @IsIn(TYPES_TIERS)
  type?: (typeof TYPES_TIERS)[number];

  @ApiPropertyOptional({ description: 'Début du code, ou mot du nom' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({ description: 'Montrer aussi les comptes en sommeil' })
  @IsOptional()
  @Transform(versBooleen)
  @IsBoolean()
  sommeil?: boolean;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(10)
  @Max(200)
  taille?: number;
}

class ConditionsReglementDto {
  @ApiPropertyOptional({ nullable: true, description: 'En jours' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(DELAI_REGLEMENT_MAX)
  delaiReglementJours?: number | null;

  @ApiPropertyOptional({ enum: MODES_REGLEMENT, nullable: true })
  @IsOptional()
  @IsIn([...MODES_REGLEMENT, null])
  modeReglement?: (typeof MODES_REGLEMENT)[number] | null;
}

export class ModifierTiersDto extends ConditionsReglementDto {
  @ApiPropertyOptional({
    nullable: true,
    description: 'Compte collectif propre ; null pour reprendre celui du type',
  })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  compteCollectifNumero?: string | null;

  @ApiPropertyOptional({ enum: STATUTS_REFERENTIEL })
  @IsOptional()
  @IsIn(STATUTS_REFERENTIEL)
  statut?: (typeof STATUTS_REFERENTIEL)[number];
}

class CoordonneesFournisseurDto extends ConditionsReglementDto {
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  ninea?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  rccm?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  telephone?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (value === '' ? null : value))
  @IsEmail()
  @MaxLength(160)
  email?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  adresse?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string | null;
}

export class CreerFournisseurDto extends CoordonneesFournisseurDto {
  @ApiProperty({ example: 'SARL Bâtir Sénégal' })
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  nom!: string;
}

export class ModifierFournisseurDto extends CoordonneesFournisseurDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  nom?: string;
}

export class RattacherCollectifDto {
  @ApiProperty({ example: '4731', description: 'Compte de détail de classe 4' })
  @IsString()
  @MaxLength(20)
  compteNumero!: string;
}
