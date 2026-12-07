import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { TYPES_REGULARISATION_LISTE } from '../cloture-exercice.regles';

const JOUR = /^\d{4}-\d{2}-\d{2}$/;
const MONTANT = /^\d{1,13}([.,]\d{1,2})?$/;

export class CreerRegularisationDto {
  @ApiProperty()
  @IsUUID()
  exerciceId!: string;

  @ApiProperty({ enum: TYPES_REGULARISATION_LISTE })
  @IsIn(TYPES_REGULARISATION_LISTE)
  type!: (typeof TYPES_REGULARISATION_LISTE)[number];

  @ApiProperty({ description: 'Le journal des opérations diverses.' })
  @IsUUID()
  journalId!: string;

  @ApiProperty({
    example: '6052',
    description: 'Le compte de charge ou de produit.',
  })
  @IsString()
  @MaxLength(20)
  compteGestion!: string;

  @ApiProperty({ example: '100000' })
  @Matches(MONTANT, { message: 'Le montant n’est pas valable.' })
  montant!: string;

  @ApiProperty({ example: 'Électricité de décembre' })
  @IsString()
  @MaxLength(160)
  libelle!: string;

  @ApiPropertyOptional({ example: 'FRS00001' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  tiersCode?: string | null;

  @ApiPropertyOptional({ example: 'STR' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  sectionCode?: string | null;
}

export class LigneAffectationDto {
  @ApiProperty({ example: '121' })
  @IsString()
  @MaxLength(20)
  compteNumero!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(20)
  tiersCode?: string | null;

  @ApiProperty({ example: '250000' })
  @Matches(MONTANT, { message: 'Le montant n’est pas valable.' })
  montant!: string;
}

export class AffecterResultatDto {
  @ApiProperty({ description: 'Le journal des opérations diverses.' })
  @IsUUID()
  journalId!: string;

  @ApiProperty({
    example: '2026-06-30',
    description: 'La date de l’assemblée.',
  })
  @Matches(JOUR, { message: 'La date s’écrit AAAA-MM-JJ.' })
  date!: string;

  @ApiProperty({ type: [LigneAffectationDto] })
  @ValidateNested({ each: true })
  @Type(() => LigneAffectationDto)
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  lignes!: LigneAffectationDto[];
}
