import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches, MaxLength, MinLength } from 'class-validator';

const FORMAT_JOUR = /^\d{4}-\d{2}-\d{2}$/;

export class CreerExerciceDto {
  @ApiProperty({
    example: '2026-01-01',
    description: 'Premier jour de l’exercice',
  })
  @IsString()
  @Matches(FORMAT_JOUR, { message: 'La date de début s’écrit AAAA-MM-JJ' })
  debut!: string;

  @ApiProperty({
    example: '2026-12-31',
    description: 'Dernier jour de l’exercice',
  })
  @IsString()
  @Matches(FORMAT_JOUR, { message: 'La date de fin s’écrit AAAA-MM-JJ' })
  fin!: string;
}

export class RouvrirPeriodeDto {
  @ApiProperty({
    description: 'Pourquoi le mois est rouvert (consigné dans l’historique)',
  })
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  motif!: string;
}
