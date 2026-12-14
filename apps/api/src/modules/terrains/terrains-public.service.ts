import type { Prisma } from '@prisma/client';
import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { CloudinaryService } from '../../common/storage/cloudinary.service';
import { SettingsService } from '../settings/settings.service';
import { QueryTerrainDto } from './dto/query-terrain.dto';
import type {
  PublicPointInteret,
  PublicTerrainResponse,
} from './dto/public-terrain.dto';
import { DEFAULT_TERRAIN_OPTIONS } from './terrains.service';
import { publicTerrainSelect, publicVenduSelect } from './terrain-queries';
import { filtreCategorie } from './terrain-categories';

/**
 * Catalogue public des terrains (J1.2, sections 5-7 et 11 CDC). Sont exposés les
 * terrains « Disponible » et, à titre de référence, les biens « Vendu » que MTM
 * a choisi d'afficher (fiche réduite : ni prix, ni position exacte, ni
 * documents). Uniquement via les projections `publicTerrainSelect` et
 * `publicVenduSelect` : ce service est le seul point de sortie des données
 * terrain vers le site vitrine.
 */
/**
 * Zones saisies librement au back-office : « Ndayane », « NDAYANE » et
 * « Ndayane  » ne doivent faire qu'une seule option dans les filtres du site.
 * On garde l'écriture la plus fréquente, en évitant les majuscules pleines.
 */
export function zonesDistinctes(values: (string | null)[]): string[] {
  const groupes = new Map<string, Map<string, number>>();
  for (const brute of values) {
    const valeur = brute?.replace(/\s+/g, ' ').trim();
    if (!valeur) continue;
    const cle = valeur.toLocaleLowerCase('fr');
    const groupe = groupes.get(cle) ?? new Map<string, number>();
    groupe.set(valeur, (groupe.get(valeur) ?? 0) + 1);
    groupes.set(cle, groupe);
  }
  const majuscules = (valeur: string): boolean =>
    valeur === valeur.toLocaleUpperCase('fr') && /\p{L}/u.test(valeur);
  return [...groupes.values()]
    .map(
      (groupe) =>
        [...groupe.entries()].sort(
          ([a, na], [b, nb]) =>
            Number(majuscules(a)) - Number(majuscules(b)) ||
            nb - na ||
            a.localeCompare(b, 'fr'),
        )[0][0],
    )
    .sort((a, b) => a.localeCompare(b, 'fr'));
}

@Injectable()
export class TerrainsPublicService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cloudinary: CloudinaryService,
    private readonly settings: SettingsService,
  ) {}

  async findPublic(query: QueryTerrainDto) {
    const page = query.page > 0 ? query.page : 1;
    const pageSize = Math.min(query.pageSize > 0 ? query.pageSize : 25, 200);
    const search = query.search?.trim();
    const mode = query.statut ?? 'disponible';
    const base: Prisma.TerrainWhereInput = {
      // Un bien archivé ne paraît jamais sur le site, quel que soit son statut.
      archiveLe: null,
      // Les lots d'un programme ne sont pas annoncés un par un : une annonce
      // par programme viendra, 30 lots ne doivent pas noyer le catalogue.
      programmeId: null,
      // Recherche libre du catalogue public : restreinte aux champs publics
      // (jamais parcelleMatricule ni notes internes).
      ...(search
        ? {
            OR: [
              { nom: { contains: search, mode: 'insensitive' as const } },
              {
                referenceInterne: {
                  contains: search,
                  mode: 'insensitive' as const,
                },
              },
              { commune: { contains: search, mode: 'insensitive' as const } },
              { region: { contains: search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
      ...(query.misEnAvant !== undefined
        ? { misEnAvant: query.misEnAvant }
        : {}),
      ...(query.statutJuridique
        ? { statutJuridique: query.statutJuridique }
        : {}),
      ...(query.niveauVerification
        ? { niveauVerification: query.niveauVerification }
        : {}),
      // Sans casse, comme pour les lotissements : « Ndayane » retrouve aussi
      // une fiche saisie « NDAYANE », que les options ne proposent plus à part.
      ...(query.region
        ? {
            region: {
              equals: query.region.trim(),
              mode: 'insensitive' as const,
            },
          }
        : {}),
      ...(query.commune
        ? {
            commune: {
              equals: query.commune.trim(),
              mode: 'insensitive' as const,
            },
          }
        : {}),
      ...(query.vocation ? { vocation: query.vocation } : {}),
      ...(query.typeBien ? { typeBien: query.typeBien } : {}),
      // « Nos hectares » ou « Terrains et villas » : en AND, pour ne pas écraser la recherche libre (OR).
      ...(query.categorie ? { AND: [filtreCategorie(query.categorie)] } : {}),
      ...(query.nombrePieces ? { nombrePieces: query.nombrePieces } : {}),
      ...(query.superficieMin !== undefined || query.superficieMax !== undefined
        ? {
            superficie: {
              ...(query.superficieMin !== undefined
                ? { gte: query.superficieMin }
                : {}),
              ...(query.superficieMax !== undefined
                ? { lte: query.superficieMax }
                : {}),
            },
          }
        : {}),
      ...(query.prixPublicMin !== undefined || query.prixPublicMax !== undefined
        ? {
            prixPublic: {
              ...(query.prixPublicMin !== undefined
                ? { gte: query.prixPublicMin }
                : {}),
              ...(query.prixPublicMax !== undefined
                ? { lte: query.prixPublicMax }
                : {}),
            },
          }
        : {}),
    };
    const filtreParPrix =
      query.prixPublicMin !== undefined || query.prixPublicMax !== undefined;
    const disponible: Prisma.TerrainWhereInput = {
      ...base,
      statutCommercial: 'Disponible',
    };
    // Une référence vendue n'a pas de prix public : aucun filtre de prix ne
    // s'applique à elle, et elle n'apparaît pas quand le visiteur filtre sur le prix.
    const sansPrix = { ...base };
    delete sansPrix.prixPublic;
    const vendu: Prisma.TerrainWhereInput = {
      ...sansPrix,
      statutCommercial: 'Vendu',
      referenceVendue: true,
    };
    const avecVendus = mode === 'vendu' || (mode === 'tous' && !filtreParPrix);
    const where: Prisma.TerrainWhereInput =
      mode === 'vendu'
        ? vendu
        : avecVendus
          ? { OR: [disponible, vendu] }
          : disponible;
    const tri: Prisma.TerrainOrderByWithRelationInput = {
      [query.sortBy]: query.sortOrder,
    };
    const orderBy: Prisma.TerrainOrderByWithRelationInput[] =
      mode === 'vendu'
        ? [{ updatedAt: 'desc' }]
        : mode === 'tous' && avecVendus
          ? // « Disponible » précède « Vendu » : les biens à vendre d'abord.
            [{ statutCommercial: 'asc' }, tri]
          : [tri];
    const [items, total] = await Promise.all([
      this.prisma.terrain.findMany({
        where,
        select: avecVendus ? publicVenduSelect : publicTerrainSelect,
        orderBy,
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.terrain.count({ where }),
    ]);
    return {
      items: items.map((item) =>
        item.statutCommercial === 'Vendu'
          ? this.toPublicVendu(item)
          : this.toPublic(item),
      ),
      total,
      page,
      pageSize,
    };
  }

  async findPublicOne(id: string) {
    const terrain = await this.prisma.terrain.findFirst({
      where: {
        id,
        archiveLe: null,
        OR: [
          { statutCommercial: 'Disponible' },
          { statutCommercial: 'Vendu', referenceVendue: true },
        ],
        // Un lot d'un programme que MTM n'a pas publié (ou a archivé) n'existe pas pour le public.
        AND: [
          {
            OR: [
              { programmeId: null },
              {
                programme: {
                  publie: true,
                  type: 'lotissement',
                  archiveLe: null,
                },
              },
            ],
          },
        ],
      },
      select: publicVenduSelect,
    });
    if (!terrain) throw new NotFoundException('Bien introuvable');
    return terrain.statutCommercial === 'Vendu'
      ? this.toPublicVendu(terrain)
      : this.toPublic(terrain);
  }

  /**
   * Options des filtres du catalogue public. Les statuts juridiques viennent
   * du paramétrage administrable (section 25 CDC) ; les zones et vocations
   * sont dérivées des terrains réellement publiés, pour que les filtres
   * proposés correspondent toujours aux données disponibles.
   */
  async getPublicFilterOptions() {
    const [legal, pieces, published, vendus, programmes] = await Promise.all([
      this.settings.getRawValue('terrains.statutJuridique'),
      this.settings.getRawValue('terrains.nombrePieces'),
      this.prisma.terrain.findMany({
        where: {
          statutCommercial: 'Disponible',
          archiveLe: null,
          programmeId: null,
        },
        select: {
          region: true,
          commune: true,
          vocation: true,
          typeBien: true,
        },
      }),
      this.prisma.terrain.count({
        where: {
          statutCommercial: 'Vendu',
          referenceVendue: true,
          archiveLe: null,
        },
      }),
      // Les lotissements ont leurs zones, eux aussi : sans elles, « Thiès » ne serait pas proposé
      // alors qu'un lotissement y vend des lots.
      this.prisma.programmeLotissement.findMany({
        where: {
          publie: true,
          archiveLe: null,
          lots: { some: { statutCommercial: 'Disponible', archiveLe: null } },
        },
        select: { region: true, commune: true },
      }),
    ]);
    const zonesProgrammes = programmes ?? [];

    const distinct = (values: (string | null)[]): string[] =>
      [
        ...new Set(
          values.filter((value): value is string => Boolean(value?.trim())),
        ),
      ].sort((a, b) => a.localeCompare(b, 'fr'));

    return {
      statutJuridique: SettingsService.asStringList(
        legal,
        DEFAULT_TERRAIN_OPTIONS.statutJuridique,
      ),
      region: zonesDistinctes([
        ...published.map((terrain) => terrain.region),
        ...zonesProgrammes.map((programme) => programme.region),
      ]),
      commune: zonesDistinctes([
        ...published.map((terrain) => terrain.commune),
        ...zonesProgrammes.map((programme) => programme.commune),
      ]),
      vocation: distinct(published.map((terrain) => terrain.vocation)),
      // Dérivée des biens publiés, comme les zones : le catalogue ne doit pas
      // proposer « villa » quand il n'en reste aucune à vendre.
      typeBien: distinct([
        ...published.map((terrain) => terrain.typeBien),
        // Un lotissement vend des terrains.
        ...(zonesProgrammes.length > 0 ? ['terrain'] : []),
      ]),
      // Servie par le référentiel, elle, et non dérivée : F1 à F6 est une
      // liste fermée et connue d'avance. La déduire des biens publiés faisait
      // disparaître le filtre tant qu'aucune fiche ne portait sa typologie —
      // le visiteur ne pouvait pas chercher un F3, et rien ne lui disait
      // pourquoi. Même traitement que le statut juridique juste au-dessus.
      nombrePieces: SettingsService.asStringList(
        pieces,
        DEFAULT_TERRAIN_OPTIONS.nombrePieces,
      ),
      // Le site propose l'onglet « Vendus » seulement s'il y en a à montrer.
      vendus,
    };
  }

  /**
   * Fiche réduite d'un bien vendu affiché comme référence : de quoi inspirer
   * confiance (le bien, sa photo, sa zone, la date de vente), rien de ce qui
   * révélerait la transaction ou permettrait de localiser le bien exactement
   * (prix, GPS, adresse, documents).
   */
  toPublicVendu(terrain: Record<string, unknown>): PublicTerrainResponse {
    const base = this.toPublic(terrain);
    const dossiers = terrain.dossiers as
      Array<{ dateVente: Date | string | null }> | undefined;
    const date = dossiers?.[0]?.dateVente;
    return {
      ...base,
      statutCommercial: 'Vendu',
      venduLe: date ? new Date(date).toISOString() : null,
      prixPublic: null,
      latitude: null,
      longitude: null,
      localisationDetail: null,
      dimensions: null,
      description: null,
      accesRoutier: null,
      voisinage: null,
      proximiteAxes: null,
      pointsInteret: null,
      misEnAvant: false,
      documents: [],
      // Photos seulement, et en nombre limité : une vitrine, pas la fiche complète.
      medias: base.medias.filter((media) => media.type === 'photo').slice(0, 6),
    };
  }

  toPublic(terrain: Record<string, unknown>): PublicTerrainResponse {
    const source = terrain as {
      id: string;
      statutCommercial?: string;
      referenceInterne: string;
      numeroLot?: string | null;
      categorieLot?: { nom: string } | null;
      programme?: {
        id: string;
        nom: string;
        publie: boolean;
        archiveLe: Date | null;
      } | null;
      nom: string;
      statutJuridique: string;
      niveauVerification: string;
      region: string | null;
      commune: string | null;
      localisationDetail: string | null;
      latitude: number | null;
      longitude: number | null;
      typeBien: string;
      superficie: number | null;
      uniteSuperficie: string | null;
      dimensions: Record<string, unknown> | null;
      surfaceHabitable: number | null;
      nombrePieces: string | null;
      nombreChambres: number | null;
      nombreSallesEau: number | null;
      niveaux: number | null;
      anneeConstruction: number | null;
      etatBien: string | null;
      prixPublic: number | null;
      misEnAvant: boolean;
      description: string | null;
      accesRoutier: string | null;
      eauDisponible: boolean | null;
      electriciteDisponible: boolean | null;
      voisinage: string | null;
      vocation: string | null;
      proximiteAxes: string | null;
      pointsInteret: PublicPointInteret[] | null;
      medias: Array<{
        id: string;
        type: string;
        title: string | null;
        isPublic: boolean;
        sortOrder: number;
        storageKey: string;
        resourceType: string;
        capturedAt: string | null;
        createdAt: string;
      }> | null;
      documents: Array<{
        id: string;
        type: string;
        title: string | null;
        isPublic: boolean;
        version: number;
        storageKey: string;
        resourceType: string;
        createdAt: string;
      }> | null;
      createdAt: string;
      updatedAt: string;
    };

    const medias =
      source.medias?.map((media) => ({
        id: media.id,
        type: media.type,
        title: media.title,
        isPublic: media.isPublic,
        sortOrder: media.sortOrder,
        secureUrl: this.cloudinary.url(
          media.storageKey,
          media.resourceType,
          true,
        ),
        capturedAt: media.capturedAt,
        createdAt: media.createdAt,
      })) ?? [];

    const documents =
      source.documents?.map((document) => ({
        id: document.id,
        type: document.type,
        title: document.title,
        isPublic: document.isPublic,
        version: document.version,
        secureUrl: this.cloudinary.url(
          document.storageKey,
          document.resourceType,
          true,
        ),
        createdAt: document.createdAt,
      })) ?? [];

    return {
      id: source.id,
      statutCommercial: source.statutCommercial ?? 'Disponible',
      venduLe: null,
      referenceInterne: source.referenceInterne,
      numeroLot: source.numeroLot ?? null,
      categorieLot: source.categorieLot ?? null,
      // Le lien n'est proposé que si la page du programme existe : un programme retiré ou archivé n'a plus de page.
      programme:
        source.programme &&
        source.programme.publie &&
        !source.programme.archiveLe
          ? { id: source.programme.id, nom: source.programme.nom }
          : null,
      nom: source.nom,
      statutJuridique: source.statutJuridique,
      niveauVerification: source.niveauVerification,
      region: source.region,
      commune: source.commune,
      localisationDetail: source.localisationDetail,
      latitude: source.latitude,
      longitude: source.longitude,
      typeBien: source.typeBien,
      superficie: source.superficie,
      uniteSuperficie: source.uniteSuperficie,
      dimensions: source.dimensions,
      surfaceHabitable: source.surfaceHabitable,
      nombrePieces: source.nombrePieces,
      nombreChambres: source.nombreChambres,
      nombreSallesEau: source.nombreSallesEau,
      niveaux: source.niveaux,
      anneeConstruction: source.anneeConstruction,
      etatBien: source.etatBien,
      prixPublic: source.prixPublic,
      misEnAvant: source.misEnAvant,
      description: source.description,
      accesRoutier: source.accesRoutier,
      eauDisponible: source.eauDisponible,
      electriciteDisponible: source.electriciteDisponible,
      voisinage: source.voisinage,
      vocation: source.vocation,
      proximiteAxes: source.proximiteAxes,
      pointsInteret: source.pointsInteret,
      medias,
      documents,
      createdAt: source.createdAt,
      updatedAt: source.updatedAt,
    };
  }
}
