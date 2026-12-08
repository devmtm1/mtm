import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { LIGNES_MAX, STATUTS_PIECE } from '../pieces.regles';

const JOUR = /^\d{4}-\d{2}-\d{2}$/;
const MONTANT = /^\d{1,13}([.,]\d{1,2})?$/;
const MESSAGE_MONTANT =
  'Un montant est un nombre positif, avec deux décimales au plus.';

/** 150000 ou « 150 000 » → « 150000 » : les montants voyagent en texte, jamais en nombre à virgule. */
const enTexte = ({ value }: { value: unknown }) =>
  value === null || value === undefined || value === ''
    ? undefined
    : typeof value === 'number' || typeof value === 'string'
      ? String(value).replace(/\s/g, '')
      : value;

export class LignePieceDto {
  @ApiProperty({ example: '6052' })
  @IsString()
  @MaxLength(10)
  compteNumero!: string;

  @ApiPropertyOptional({ example: 'FRS00001', nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(12)
  tiersCode?: string | null;

  @ApiPropertyOptional({ example: 'LOC', nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(10)
  sectionCode?: string | null;

  @ApiPropertyOptional({ description: 'Sinon, le libellé de la pièce' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  libelle?: string;

  @ApiPropertyOptional({ example: '150000' })
  @IsOptional()
  @Transform(enTexte)
  @IsString()
  @MaxLength(30)
  debit?: string;

  @ApiPropertyOptional({ example: '0' })
  @IsOptional()
  @Transform(enTexte)
  @IsString()
  @MaxLength(30)
  credit?: string;

  @ApiPropertyOptional({ example: '2026-12-31', nullable: true })
  @IsOptional()
  @Matches(JOUR, { message: 'L’échéance est une date (AAAA-MM-JJ).' })
  echeance?: string | null;
}

export class EnregistrerPieceDto {
  @ApiProperty()
  @IsUUID()
  journalId!: string;

  @ApiProperty({ example: '2026-11-30' })
  @Matches(JOUR, { message: 'La date est une date (AAAA-MM-JJ).' })
  date!: string;

  @ApiProperty({ example: 'Facture électricité novembre' })
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  libelle!: string;

  @ApiPropertyOptional({ example: 'FAC-2026-118', nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  reference?: string | null;

  @ApiProperty({ type: [LignePieceDto] })
  @IsArray()
  @ArrayMaxSize(LIGNES_MAX)
  @ValidateNested({ each: true })
  @Type(() => LignePieceDto)
  lignes!: LignePieceDto[];
}

export class ListerPiecesDto {
  @ApiPropertyOptional({ enum: STATUTS_PIECE })
  @IsOptional()
  @IsIn(STATUTS_PIECE)
  statut?: (typeof STATUTS_PIECE)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  journalId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  exerciceId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  periodeId?: string;

  @ApiPropertyOptional({
    description: 'Libellé, référence, numéro de pièce ou compte',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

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

export class ContrePasserDto {
  @ApiProperty({
    example: '2026-12-01',
    description: 'Date de la contre-passation',
  })
  @Matches(JOUR, { message: 'La date est une date (AAAA-MM-JJ).' })
  date!: string;

  @ApiProperty({ example: 'Erreur de compte de charge' })
  @IsString()
  @MaxLength(300)
  motif!: string;
}

export class LigneModeleDto {
  @ApiProperty()
  @IsString()
  @MaxLength(10)
  compteNumero!: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(12)
  tiersCode?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(10)
  sectionCode?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  libelle?: string;

  @ApiProperty({ enum: ['debit', 'credit'] })
  @IsIn(['debit', 'credit'])
  sens!: 'debit' | 'credit';

  @ApiPropertyOptional({
    description: 'Montant habituel, s’il ne change pas',
    nullable: true,
  })
  @IsOptional()
  @Transform(enTexte)
  @Matches(MONTANT, { message: MESSAGE_MONTANT })
  montant?: string | null;
}

export class CreerModeleDto {
  @ApiProperty({ example: 'Loyer des bureaux' })
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  intitule!: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsUUID()
  journalId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  libelle?: string | null;

  @ApiProperty({ type: [LigneModeleDto] })
  @IsArray()
  @ArrayMaxSize(LIGNES_MAX)
  @ValidateNested({ each: true })
  @Type(() => LigneModeleDto)
  lignes!: LigneModeleDto[];
}
