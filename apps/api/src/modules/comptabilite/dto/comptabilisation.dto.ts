import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class IgnorerEvenementDto {
  @ApiProperty({
    example: 'Dépense déjà passée à la main dans la pièce HA-2026-00004',
  })
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  motif!: string;
}

export class ValiderLotDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMinSize(1, { message: 'Choisissez au moins une pièce.' })
  @ArrayMaxSize(200, { message: 'Au plus 200 pièces à la fois.' })
  @IsUUID('all', { each: true })
  ids!: string[];
}

export class ModifierRegleDto {
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsUUID()
  journalId?: string | null;

  @ApiPropertyOptional({ example: '4211', nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  compteNumero?: string | null;

  @ApiPropertyOptional({ example: 'SAL00001', nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  tiersCode?: string | null;

  @ApiPropertyOptional({ example: 'STR', nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(10)
  sectionCode?: string | null;

  @ApiPropertyOptional({ example: 'TVA18', nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  taxeCode?: string | null;

  @ApiPropertyOptional({ example: '2027-01-01', nullable: true })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'La date s’écrit AAAA-MM-JJ.' })
  depuis?: string | null;
}
