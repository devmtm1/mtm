import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  CooperativeMedia,
  CooperativeOffer,
  CooperativeProject,
  Prisma,
} from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { parseJpeg, type PdfJpeg } from '../../common/pdf/pdf-document';
import { CloudinaryService } from '../../common/storage/cloudinary.service';
import { validateUploadedAsset } from '../../common/storage/asset-validation';
import { hasAnyRole, PUBLISHER_ROLES } from '../rbac/role-groups';
import { slugDe } from '../content/pole.service';
import { TYPES_DOCUMENT } from './cooperative-libelles';
import type {
  CreateCooperativeOfferDto,
  CreateCooperativeProjectDto,
  UpdateCooperativeOfferDto,
  UpdateCooperativeProjectDto,
} from './dto/cooperative.dto';

/** Au plus dix photos par fiche : au-delà, la galerie se lit mal et la page pèse trop. */
export const MAX_PHOTOS = 10;

const DOSSIER = 'mtm/cooperative';

interface Auteur {
  id: string;
  roles: string[];
  permissions: string[];
}

export interface PhotoPublique {
  id: string;
  url: string;
  legende: string | null;
}

type AvecMedias<T> = T & { medias: CooperativeMedia[] };

const ORDRE_MEDIAS = {
  orderBy: [{ ordre: 'asc' }, { createdAt: 'asc' }],
} satisfies Prisma.CooperativeProject$mediasArgs;

/**
 * Contenus de la page « Coopérative d'habitat » : les réalisations avec des coopératives et les terrains qui leur
 * sont proposés. Rien n'apparaît sur le site avant d'être publié ; créer et publier sont deux droits distincts,
 * comme pour le reste du site (une référence ou un prix inexact ne doit jamais partir en ligne par mégarde).
 */
@Injectable()
export class CooperativeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cloudinary: CloudinaryService,
  ) {}

  // --- Site public -------------------------------------------------------

  async realisationsPubliques() {
    const projets = await this.prisma.cooperativeProject.findMany({
      where: { isActive: true },
      include: { medias: ORDRE_MEDIAS },
      orderBy: [{ ordre: 'asc' }, { annee: 'desc' }, { createdAt: 'desc' }],
    });
    return projets.map((p) => this.versRealisationPublique(p));
  }

  async realisationPublique(slug: string) {
    const projet = await this.prisma.cooperativeProject.findFirst({
      where: { slug, isActive: true },
      include: { medias: ORDRE_MEDIAS },
    });
    if (!projet) throw new NotFoundException('Réalisation introuvable');
    return this.versRealisationPublique(projet);
  }

  async terrainsPublics() {
    const offres = await this.prisma.cooperativeOffer.findMany({
      where: { isActive: true, typeDocument: { in: [...TYPES_DOCUMENT] } },
      include: { medias: ORDRE_MEDIAS },
      orderBy: [{ ordre: 'asc' }, { createdAt: 'desc' }],
    });
    return offres.map((o) => this.versTerrainPublic(o));
  }

  async terrainPublic(slug: string) {
    const offre = await this.trouverTerrainPublic(slug);
    return this.versTerrainPublic(offre);
  }

  /** Un terrain publié, avec ses photos (fiche, PDF, demande d'offre). */
  async trouverTerrainPublic(slugOuId: string) {
    const offre = await this.prisma.cooperativeOffer.findFirst({
      where: {
        isActive: true,
        typeDocument: { in: [...TYPES_DOCUMENT] },
        OR: [
          { slug: slugOuId },
          ...(estUuid(slugOuId) ? [{ id: slugOuId }] : []),
        ],
      },
      include: { medias: ORDRE_MEDIAS },
    });
    if (!offre) throw new NotFoundException('Terrain introuvable');
    return offre;
  }

  /** La photo de couverture en JPEG pour la fiche PDF ; illisible ou absente, la fiche part sans elle. */
  async couvertureJpeg(
    media: Pick<CooperativeMedia, 'storageKey'> | undefined,
  ): Promise<PdfJpeg | null> {
    if (!media) return null;
    const octets = await this.cloudinary.downloadJpeg(media.storageKey, true);
    return octets ? parseJpeg(octets) : null;
  }

  // --- Back-office : réalisations ----------------------------------------

  async realisationsAdmin() {
    const projets = await this.prisma.cooperativeProject.findMany({
      include: { medias: ORDRE_MEDIAS },
      orderBy: [{ ordre: 'asc' }, { createdAt: 'desc' }],
    });
    return projets.map((p) => ({
      ...this.versRealisationPublique(p),
      ordre: p.ordre,
      isActive: p.isActive,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
    }));
  }

  async creerRealisation(dto: CreateCooperativeProjectDto, auteur: Auteur) {
    const projet = await this.prisma.cooperativeProject.create({
      data: {
        slug: await this.slugLibre('project', slugDe(dto.nom) || 'realisation'),
        nom: dto.nom.trim(),
        annee: dto.annee ?? null,
        localisation: texte(dto.localisation),
        nombreParcelles: dto.nombreParcelles ?? null,
        surfaceParcelle: texte(dto.surfaceParcelle),
        description: texte(dto.description),
        statut: dto.statut ?? 'livre',
        ordre: dto.ordre ?? 0,
        isActive: Boolean(dto.isActive) && peutPublier(auteur),
        createdById: auteur.id,
      },
    });
    return projet;
  }

  async modifierRealisation(id: string, dto: UpdateCooperativeProjectDto) {
    await this.realisation(id);
    return this.prisma.cooperativeProject.update({
      where: { id },
      data: {
        nom: dto.nom?.trim(),
        annee: dto.annee,
        localisation:
          dto.localisation === undefined ? undefined : texte(dto.localisation),
        nombreParcelles: dto.nombreParcelles,
        surfaceParcelle:
          dto.surfaceParcelle === undefined
            ? undefined
            : texte(dto.surfaceParcelle),
        description:
          dto.description === undefined ? undefined : texte(dto.description),
        statut: dto.statut,
        ordre: dto.ordre,
      },
    });
  }

  async publierRealisation(id: string, isActive: boolean) {
    await this.realisation(id);
    return this.prisma.cooperativeProject.update({
      where: { id },
      data: { isActive },
    });
  }

  async supprimerRealisation(id: string): Promise<void> {
    const projet = await this.realisation(id);
    await this.prisma.cooperativeProject.delete({ where: { id } });
    await this.detruire(projet.medias);
    if (projet.logoKey)
      await this.cloudinary.destroy(projet.logoKey, 'image', true);
  }

  async logoRealisation(id: string, file: Express.Multer.File) {
    const projet = await this.realisation(id);
    verifierImage(file);
    const envoye = await this.cloudinary.upload(file, DOSSIER, true);
    if (projet.logoKey)
      await this.cloudinary.destroy(projet.logoKey, 'image', true);
    return this.prisma.cooperativeProject.update({
      where: { id },
      data: { logoKey: envoye.publicId },
    });
  }

  async retirerLogo(id: string) {
    const projet = await this.realisation(id);
    if (projet.logoKey)
      await this.cloudinary.destroy(projet.logoKey, 'image', true);
    return this.prisma.cooperativeProject.update({
      where: { id },
      data: { logoKey: null },
    });
  }

  // --- Back-office : terrains --------------------------------------------

  async terrainsAdmin() {
    const offres = await this.prisma.cooperativeOffer.findMany({
      include: {
        medias: ORDRE_MEDIAS,
        _count: { select: { demandes: true, clics: true } },
      },
      orderBy: [{ ordre: 'asc' }, { createdAt: 'desc' }],
    });
    return offres.map((o) => ({
      ...this.versTerrainPublic(o),
      ordre: o.ordre,
      isActive: o.isActive,
      createdAt: o.createdAt,
      updatedAt: o.updatedAt,
      nombreDemandes: o._count.demandes,
      nombreClicsWhatsapp: o._count.clics,
    }));
  }

  async creerTerrain(dto: CreateCooperativeOfferDto, auteur: Auteur) {
    return this.prisma.cooperativeOffer.create({
      data: {
        slug: await this.slugLibre('offer', slugDe(dto.nom) || 'terrain'),
        nom: dto.nom.trim(),
        region: dto.region.trim(),
        localisation: texte(dto.localisation),
        superficieParcelle: dto.superficieParcelle,
        superficieTotale: dto.superficieTotale ?? null,
        typeDocument: dto.typeDocument,
        prixIndicatif: dto.prixIndicatif ?? null,
        nombreParcelles: dto.nombreParcelles ?? null,
        modalitesPaiement: texte(dto.modalitesPaiement),
        description: texte(dto.description),
        statut: dto.statut ?? 'disponible',
        ordre: dto.ordre ?? 0,
        isActive: Boolean(dto.isActive) && peutPublier(auteur),
        createdById: auteur.id,
      },
    });
  }

  async modifierTerrain(id: string, dto: UpdateCooperativeOfferDto) {
    await this.terrain(id);
    // Les champs obligatoires ne se vident pas : un `null` reçu est ignoré.
    return this.prisma.cooperativeOffer.update({
      where: { id },
      data: {
        nom: dto.nom?.trim() || undefined,
        region: dto.region?.trim() || undefined,
        localisation:
          dto.localisation === undefined ? undefined : texte(dto.localisation),
        superficieParcelle: dto.superficieParcelle ?? undefined,
        superficieTotale: dto.superficieTotale,
        typeDocument: dto.typeDocument ?? undefined,
        prixIndicatif: dto.prixIndicatif,
        nombreParcelles: dto.nombreParcelles,
        modalitesPaiement:
          dto.modalitesPaiement === undefined
            ? undefined
            : texte(dto.modalitesPaiement),
        description:
          dto.description === undefined ? undefined : texte(dto.description),
        statut: dto.statut ?? undefined,
        ordre: dto.ordre ?? undefined,
      },
    });
  }

  async statutTerrain(id: string, statut: string) {
    const avant = await this.terrain(id);
    const offre = await this.prisma.cooperativeOffer.update({
      where: { id },
      data: { statut },
    });
    return { offre, ancienStatut: avant.statut };
  }

  async publierTerrain(id: string, isActive: boolean) {
    await this.terrain(id);
    return this.prisma.cooperativeOffer.update({
      where: { id },
      data: { isActive },
    });
  }

  async supprimerTerrain(id: string): Promise<void> {
    const offre = await this.terrain(id);
    // Les demandes déjà reçues restent : elles perdent seulement leur lien au terrain.
    await this.prisma.cooperativeOffer.delete({ where: { id } });
    await this.detruire(offre.medias);
  }

  // --- Photos (réalisations et terrains) ---------------------------------

  async ajouterPhotos(
    cible: { projectId: string } | { offerId: string },
    files: Express.Multer.File[],
  ) {
    if (!files?.length) throw new BadRequestException('Aucune photo reçue');
    const existantes =
      'projectId' in cible
        ? (await this.realisation(cible.projectId)).medias
        : (await this.terrain(cible.offerId)).medias;
    if (existantes.length + files.length > MAX_PHOTOS) {
      throw new BadRequestException(
        `Au plus ${MAX_PHOTOS} photos par fiche (${existantes.length} déjà en ligne).`,
      );
    }
    files.forEach(verifierImage);
    let ordre = existantes.reduce((max, m) => Math.max(max, m.ordre + 1), 0);
    for (const file of files) {
      const envoye = await this.cloudinary.upload(file, DOSSIER, true);
      await this.prisma.cooperativeMedia.create({
        data: {
          ...cible,
          storageKey: envoye.publicId,
          resourceType: envoye.resourceType,
          ordre: ordre++,
        },
      });
    }
    return { ajoutees: files.length };
  }

  async legendePhoto(mediaId: string, legende: string | undefined) {
    await this.media(mediaId);
    return this.prisma.cooperativeMedia.update({
      where: { id: mediaId },
      data: { legende: texte(legende) },
    });
  }

  /** La photo passe en tête de la galerie : c'est elle que montrent la carte et la fiche PDF. */
  async photoEnCouverture(mediaId: string) {
    const media = await this.media(mediaId);
    const premiere = await this.prisma.cooperativeMedia.findFirst({
      where: media.projectId
        ? { projectId: media.projectId }
        : { offerId: media.offerId },
      orderBy: { ordre: 'asc' },
      select: { ordre: true },
    });
    return this.prisma.cooperativeMedia.update({
      where: { id: mediaId },
      data: { ordre: (premiere?.ordre ?? 0) - 1 },
    });
  }

  async supprimerPhoto(mediaId: string): Promise<void> {
    const media = await this.media(mediaId);
    await this.prisma.cooperativeMedia.delete({ where: { id: mediaId } });
    await this.detruire([media]);
  }

  // --- Interne -----------------------------------------------------------

  private versRealisationPublique(p: AvecMedias<CooperativeProject>) {
    const photos = this.photos(p.medias);
    return {
      id: p.id,
      slug: p.slug,
      nom: p.nom,
      annee: p.annee,
      localisation: p.localisation,
      nombreParcelles: p.nombreParcelles,
      surfaceParcelle: p.surfaceParcelle,
      description: p.description,
      statut: p.statut,
      logoUrl: p.logoKey ? this.cloudinary.url(p.logoKey, 'image', true) : null,
      coverUrl: photos[0]?.url ?? null,
      photos,
    };
  }

  private versTerrainPublic(o: AvecMedias<CooperativeOffer>) {
    const photos = this.photos(o.medias);
    return {
      id: o.id,
      slug: o.slug,
      nom: o.nom,
      region: o.region,
      localisation: o.localisation,
      superficieParcelle: o.superficieParcelle,
      superficieTotale: o.superficieTotale,
      typeDocument: o.typeDocument,
      prixIndicatif: o.prixIndicatif === null ? null : Number(o.prixIndicatif),
      nombreParcelles: o.nombreParcelles,
      modalitesPaiement: o.modalitesPaiement,
      description: o.description,
      statut: o.statut,
      coverUrl: photos[0]?.url ?? null,
      photos,
    };
  }

  private photos(medias: CooperativeMedia[]): PhotoPublique[] {
    return medias.map((m) => ({
      id: m.id,
      url: this.cloudinary.url(m.storageKey, m.resourceType, true),
      legende: m.legende,
    }));
  }

  private async realisation(id: string) {
    const projet = await this.prisma.cooperativeProject.findUnique({
      where: { id },
      include: { medias: ORDRE_MEDIAS },
    });
    if (!projet) throw new NotFoundException('Réalisation introuvable');
    return projet;
  }

  private async terrain(id: string) {
    const offre = await this.prisma.cooperativeOffer.findUnique({
      where: { id },
      include: { medias: ORDRE_MEDIAS },
    });
    if (!offre) throw new NotFoundException('Terrain introuvable');
    return offre;
  }

  private async media(id: string) {
    const media = await this.prisma.cooperativeMedia.findUnique({
      where: { id },
    });
    if (!media) throw new NotFoundException('Photo introuvable');
    return media;
  }

  private async detruire(medias: CooperativeMedia[]): Promise<void> {
    for (const m of medias) {
      await this.cloudinary.destroy(m.storageKey, m.resourceType, true);
    }
  }

  /** « ndayane-petite-cote », puis « ndayane-petite-cote-2 »… : une adresse ne désigne jamais deux fiches. */
  private async slugLibre(
    table: 'project' | 'offer',
    base: string,
  ): Promise<string> {
    for (let n = 1; ; n += 1) {
      const candidat = n === 1 ? base : `${base}-${n}`;
      const pris =
        table === 'project'
          ? await this.prisma.cooperativeProject.findUnique({
              where: { slug: candidat },
              select: { id: true },
            })
          : await this.prisma.cooperativeOffer.findUnique({
              where: { slug: candidat },
              select: { id: true },
            });
      if (!pris) return candidat;
    }
  }
}

function peutPublier(auteur: Auteur): boolean {
  return (
    hasAnyRole(auteur.roles, PUBLISHER_ROLES) ||
    auteur.permissions.includes('content:publier')
  );
}

/** Un texte vide (ou fait d'espaces) s'enregistre comme absent. */
function texte(valeur: string | null | undefined): string | null {
  const propre = valeur?.trim();
  return propre ? propre : null;
}

function verifierImage(file: Express.Multer.File): void {
  validateUploadedAsset(file, 'media');
  if (!file.mimetype.startsWith('image/')) {
    throw new BadRequestException(
      'Seules les photos (JPG, PNG ou WebP) sont acceptées',
    );
  }
}

function estUuid(valeur: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    valeur,
  );
}
