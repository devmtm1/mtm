import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  Equals,
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  Min,
} from 'class-validator';
import { versBooleen } from '../../../common/utils/booleen.transform';
import { EstTelephone } from '../../../common/validators/est-telephone';
import {
  STATUTS_DEMANDE,
  STATUTS_OFFRE,
  STATUTS_REALISATION,
  TYPES_DOCUMENT,
  TYPES_TITRE_SOUHAITE,
} from '../cooperative-libelles';

const ANNEE_MAX = 2100;

/** Une réalisation avec une coopérative (fiche « Nos réalisations avec les coopératives »). */
export class CreateCooperativeProjectDto {
  @ApiProperty({ example: 'Coopérative d’habitat des enseignants' })
  @IsString()
  @Length(2, 200)
  nom!: string;

  @ApiPropertyOptional({ example: 2024 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1950)
  @Max(ANNEE_MAX)
  annee?: number | null;

  @ApiPropertyOptional({ example: 'Diender' })
  @IsOptional()
  @IsString()
  @Length(0, 200)
  localisation?: string | null;

  @ApiPropertyOptional({ example: 150 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100000)
  nombreParcelles?: number | null;

  @ApiPropertyOptional({ example: '300 m²' })
  @IsOptional()
  @IsString()
  @Length(0, 100)
  surfaceParcelle?: string | null;

  @ApiPropertyOptional({ description: 'La mission réalisée par MTM.' })
  @IsOptional()
  @IsString()
  @Length(0, 5000)
  description?: string | null;

  @ApiPropertyOptional({ enum: STATUTS_REALISATION })
  @IsOptional()
  @IsIn(STATUTS_REALISATION)
  statut?: string;

  @ApiPropertyOptional({ example: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(9999)
  ordre?: number;

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @Transform(versBooleen)
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateCooperativeProjectDto extends PartialType(
  CreateCooperativeProjectDto,
) {}

/** Un terrain proposé aux coopératives (catalogue de la page). */
export class CreateCooperativeOfferDto {
  @ApiProperty({ example: 'Ndayane – Petite Côte' })
  @IsString()
  @Length(2, 200)
  nom!: string;

  @ApiProperty({ example: 'Thiès' })
  @IsString()
  @Length(2, 120)
  region!: string;

  @ApiPropertyOptional({ example: 'Ndayane, à 5 minutes du port' })
  @IsOptional()
  @IsString()
  @Length(0, 200)
  localisation?: string | null;

  @ApiProperty({
    example: 300,
    description: 'Superficie d’une parcelle, en m².',
  })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000000)
  superficieParcelle!: number;

  @ApiPropertyOptional({ example: 45000, description: 'En m², si connue.' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  superficieTotale?: number | null;

  @ApiProperty({ enum: TYPES_DOCUMENT })
  @IsIn(TYPES_DOCUMENT, {
    message:
      'Seuls les terrains sous Titre Foncier ou Bail sont proposés aux coopératives.',
  })
  typeDocument!: string;

  @ApiPropertyOptional({
    example: 5500000,
    description: 'Prix indicatif par parcelle, en FCFA.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100_000_000_000)
  prixIndicatif?: number | null;

  @ApiPropertyOptional({ example: 120 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100000)
  nombreParcelles?: number | null;

  @ApiPropertyOptional({
    description: 'Affiché seulement une fois validé par MTM.',
  })
  @IsOptional()
  @IsString()
  @Length(0, 2000)
  modalitesPaiement?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Length(0, 5000)
  description?: string | null;

  @ApiPropertyOptional({ enum: STATUTS_OFFRE })
  @IsOptional()
  @IsIn(STATUTS_OFFRE)
  statut?: string;

  @ApiPropertyOptional({ example: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(9999)
  ordre?: number;

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @Transform(versBooleen)
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateCooperativeOfferDto extends PartialType(
  CreateCooperativeOfferDto,
) {}

export class StatutOffreDto {
  @ApiProperty({ enum: STATUTS_OFFRE })
  @IsIn(STATUTS_OFFRE)
  statut!: string;
}

export class PublicationDto {
  @Transform(versBooleen)
  @IsBoolean()
  isActive!: boolean;
}

export class LegendeMediaDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Length(0, 200)
  legende?: string;
}

/** Demande de partenariat d'une coopérative (cahier des charges, § 4.8). */
export class CreateCooperativeRequestDto {
  @ApiProperty({ example: 'Coopérative d’habitat des enseignants de Thiès' })
  @IsString()
  @Length(2, 200)
  nomCooperative!: string;

  @ApiProperty({ example: 'Awa Diop' })
  @IsString()
  @Length(2, 200)
  nomRepresentant!: string;

  @ApiProperty({ example: 'Présidente' })
  @IsString()
  @Length(2, 100)
  fonction!: string;

  @ApiProperty({ example: '+221 77 000 00 00' })
  @IsString()
  @Length(4, 30)
  @EstTelephone()
  telephone!: string;

  @ApiProperty({ example: 'contact@cooperative.sn' })
  @IsEmail({}, { message: 'L’adresse e-mail n’est pas valide.' })
  @Length(3, 200)
  email!: string;

  @ApiPropertyOptional({ example: 'Thiès, Petite Côte' })
  @IsOptional()
  @IsString()
  @Length(0, 200)
  region?: string;

  @ApiPropertyOptional({ example: 250 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000000)
  nombreMembres?: number;

  @ApiPropertyOptional({ example: 200 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000000)
  nombreParcelles?: number;

  @ApiPropertyOptional({ example: '300 m²' })
  @IsOptional()
  @IsString()
  @Length(0, 100)
  superficieSouhaitee?: string;

  @ApiPropertyOptional({
    example: 4000000,
    description: 'Budget prévu par membre, en FCFA.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100_000_000_000)
  budgetParMembre?: number;

  @ApiPropertyOptional({ enum: TYPES_TITRE_SOUHAITE })
  @IsOptional()
  @IsIn(TYPES_TITRE_SOUHAITE)
  typeTitre?: string;

  @ApiPropertyOptional({ example: 'D’ici 6 mois' })
  @IsOptional()
  @IsString()
  @Length(0, 100)
  delai?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Length(0, 3000)
  informations?: string;

  /** Le terrain depuis lequel la demande est faite (« Demander une offre »). */
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  offerId?: string;

  @ApiProperty({ example: true })
  @Equals(true, {
    message:
      'Votre accord est nécessaire pour que nous puissions traiter votre demande.',
  })
  consentement!: boolean;

  /** Piège à robots : rempli, la demande est ignorée sans le dire. */
  @IsOptional()
  @IsString()
  siteWeb?: string;
}

/** Suivi d'une demande par l'équipe commerciale. */
export class UpdateCooperativeRequestDto {
  @ApiPropertyOptional({ enum: STATUTS_DEMANDE })
  @IsOptional()
  @IsIn(STATUTS_DEMANDE)
  statut?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Length(0, 3000)
  noteInterne?: string;
}

export class QueryCooperativeRequestsDto {
  @IsOptional()
  @IsIn(STATUTS_DEMANDE)
  statut?: string;

  @IsOptional()
  @IsUUID()
  offerId?: string;
}

/** Clic sur un bouton WhatsApp de la page (mesure des conversions). */
export class ClicWhatsappDto {
  @IsOptional()
  @IsUUID()
  offerId?: string;
}
