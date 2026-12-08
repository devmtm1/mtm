import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

const JOUR = /^\d{4}-\d{2}-\d{2}$/;

export class DateRapprochementDto {
  @ApiPropertyOptional({ example: '2026-11-30' })
  @IsOptional()
  @Matches(JOUR, { message: 'La date s’écrit AAAA-MM-JJ.' })
  au?: string;
}

export class PointerDto {
  @ApiProperty()
  @IsUUID()
  releveLigneId!: string;

  @ApiProperty()
  @IsUUID()
  ligneId!: string;
}

export class ComptabiliserReleveDto {
  @ApiProperty({
    example: '6311',
    description: 'La contrepartie : frais bancaires, agios, intérêts…',
  })
  @IsString()
  @MaxLength(20)
  compteNumero!: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  tiersCode?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(10)
  sectionCode?: string | null;

  @ApiPropertyOptional({
    nullable: true,
    description: 'Par défaut, le libellé de la ligne du relevé',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  libelle?: string | null;
}

export class EnregistrerEtatRapprochementDto {
  @ApiProperty({ example: '2026-11-30' })
  @Matches(JOUR, { message: 'La date s’écrit AAAA-MM-JJ.' })
  au!: string;

  @ApiProperty({
    example: 12_500_000,
    description:
      'Le solde du relevé de la banque à cette date (négatif : découvert)',
  })
  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'Le solde du relevé est un montant.' },
  )
  @Min(-1e13)
  @Max(1e13)
  soldeReleve!: number;
}
