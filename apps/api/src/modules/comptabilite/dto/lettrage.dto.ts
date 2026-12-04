import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';
import { versBooleen } from '../../../common/utils/booleen.transform';
import { TYPES_TIERS } from '../tiers.regles';

export class ListerLettrageDto {
  @ApiProperty({ example: '411100' })
  @IsString()
  @MaxLength(20)
  compte!: string;

  @ApiPropertyOptional({ example: 'LOC00001' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  tiers?: string;

  @ApiPropertyOptional({
    description:
      'Seulement les lignes non lettrées (et celles d’un lettrage partiel)',
  })
  @IsOptional()
  @Transform(versBooleen)
  @IsBoolean()
  nonLettrees?: boolean;
}

export class LettrerDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMinSize(2, { message: 'Choisissez au moins deux lignes.' })
  @ArrayMaxSize(500, { message: 'Au plus 500 lignes à la fois.' })
  @IsUUID('all', { each: true })
  ligneIds!: string[];
}

export class LettrageAutomatiqueDto {
  @ApiPropertyOptional({
    example: '411100',
    description: 'Sans compte : tous les comptes lettrables',
  })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  compteNumero?: string;

  @ApiPropertyOptional({ example: 'LOC00001' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  tiersCode?: string;
}

export class BalanceAgeeDto {
  @ApiPropertyOptional({ example: '2026-12-31' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'La date s’écrit AAAA-MM-JJ.' })
  au?: string;

  @ApiPropertyOptional({ enum: TYPES_TIERS })
  @IsOptional()
  @IsIn(TYPES_TIERS)
  type?: string;

  @ApiPropertyOptional({ example: '411100' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  compte?: string;
}
