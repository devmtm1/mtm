import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional, Matches } from 'class-validator';
import { versBooleen } from '../../../common/utils/booleen.transform';

export class ChargerBalanceDto {
  @ApiProperty({
    description: 'Date de bascule : le premier jour d’un mois (AAAA-MM-01)',
    example: '2027-01-01',
  })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'La date de bascule est au format AAAA-MM-JJ.',
  })
  date!: string;

  @ApiPropertyOptional({
    description:
      'Sans cette option, rien n’est écrit : on voit seulement ce que donnerait la balance',
  })
  @IsOptional()
  @Transform(versBooleen)
  @IsBoolean()
  appliquer?: boolean;
}
