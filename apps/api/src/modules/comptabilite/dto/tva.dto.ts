import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';

const MOIS = /^\d{4}-\d{2}$/;
const JOUR = /^\d{4}-\d{2}-\d{2}$/;

export class MoisTvaDto {
  @ApiProperty({ example: '2026-11' })
  @Matches(MOIS, { message: 'Le mois s’écrit AAAA-MM.' })
  mois!: string;
}

export class LiquiderTvaDto {
  @ApiProperty({ example: '2026-11' })
  @Matches(MOIS, { message: 'Le mois s’écrit AAAA-MM.' })
  mois!: string;

  @ApiProperty({ description: 'Le journal des opérations diverses.' })
  @IsUUID()
  journalId!: string;

  @ApiProperty({ example: '4441', description: 'État, TVA due.' })
  @IsString()
  @MaxLength(20)
  compteDue!: string;

  @ApiProperty({
    example: '4449',
    description: 'État, crédit de TVA à reporter.',
  })
  @IsString()
  @MaxLength(20)
  compteCredit!: string;

  @ApiPropertyOptional({
    example: '2026-11-30',
    description: 'La date de la pièce ; par défaut le dernier jour du mois.',
  })
  @IsOptional()
  @Matches(JOUR, { message: 'La date s’écrit AAAA-MM-JJ.' })
  date?: string;
}
