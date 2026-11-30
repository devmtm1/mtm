import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import {
  MAX_ASSET_SIZE,
  MAX_VIDEO_SIZE,
  validateUploadedAsset,
} from '../../common/storage/asset-validation';
import { CloudinaryService } from '../../common/storage/cloudinary.service';
import { parseJpeg, type PdfJpeg } from '../../common/pdf/pdf-document';
import { AuditService } from '../audit/audit.service';
import { CompanyProfileService } from '../company/company-profile.service';
import { NotificationsService } from '../notifications/notifications.service';
import { TerrainsAccessService } from '../terrains/terrains-access.service';
import {
  CreateVisiteTerrainDto,
  DeposerFichierVisiteDto,
  ListerVisitesTerrainDto,
  UpdateVisiteTerrainDto,
} from './dto/visites-terrain.dto';
import { renderVisiteTerrain } from './visite-terrain-renderer';
import {
  CONCLUSIONS_VISITE,
  LIBELLES_CONCLUSION,
  LIBELLES_MOTIF,
  MAX_FICHIERS_PAR_VISITE,
  MAX_PHOTOS_RAPPORT,
  MOTIFS_VISITE,
  dateVisiteValide,
  referenceSuivante,
  roleDuFichier,
} from './visites-terrain.regles';

export type VisiteUser = {
  id: string;
  roles: string[];
  permissions: string[];
};

const PERSONNE = { firstName: true, lastName: true } as const;

const INCLUSIONS = {
  terrain: {
    select: { id: true, nom: true, referenceInterne: true, commune: true },
  },
  auteur: { select: PERSONNE },
  _count: { select: { fichiers: true } },
} satisfies Prisma.VisiteTerrainInclude;

type VisiteListee = Prisma.VisiteTerrainGetPayload<{
  include: typeof INCLUSIONS;
}>;

const nomComplet = (
  p?: { firstName: string | null; lastName: string | null } | null,
) => [p?.firstName, p?.lastName].filter(Boolean).join(' ').trim() || null;

const texte = (valeur: string | undefined | null): string | null =>
  valeur?.trim() ? valeur.trim() : null;

/**
 * Visites de terrain : l'équipe, de retour du site, enregistre ce qu'elle a vu (constats, conclusion), ses photos, ses vidéos
 * courtes et ses rapports. Une visite est visible de son auteur, du commercial responsable du terrain visité et de
 * l'encadrement ; elle reste interne. Un fichier retiré l'est vraiment (stockage compris) et l'action est tracée.
 */
@Injectable()
export class VisitesTerrainService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cloudinary: CloudinaryService,
    private readonly audit: AuditService,
    private readonly terrainsAccess: TerrainsAccessService,
    private readonly notifications: NotificationsService,
    private readonly company: CompanyProfileService,
  ) {}

  // ---------------------------------------------------------------- droits

  /** Ce que l'utilisateur voit : tout pour l'encadrement ; sinon ses visites et celles de ses terrains. */
  private portee(user: VisiteUser): Prisma.VisiteTerrainWhereInput {
    if (this.terrainsAccess.hasGlobalScope(user)) return {};
    return {
      OR: [
        { auteurId: user.id },
        { terrain: { commercialResponsableId: user.id } },
      ],
    };
  }

  private peutModifier(
    visite: { auteurId: string | null },
    user: VisiteUser,
  ): boolean {
    return (
      this.terrainsAccess.hasGlobalScope(user) || visite.auteurId === user.id
    );
  }

  private async charger(id: string, user: VisiteUser) {
    const visite = await this.prisma.visiteTerrain.findFirst({
      where: { id, ...this.portee(user) },
    });
    if (!visite) throw new NotFoundException('Visite introuvable');
    return visite;
  }

  // ---------------------------------------------------------------- présentation

  private lieuDe(v: {
    terrain: { nom: string; referenceInterne: string } | null;
    lieu: string | null;
  }): string {
    return v.terrain
      ? `${v.terrain.nom} (${v.terrain.referenceInterne})`
      : (v.lieu ?? 'Lieu non précisé');
  }

  private vers(v: VisiteListee) {
    return {
      id: v.id,
      reference: v.referenceInterne,
      dateVisite: v.dateVisite,
      heure: v.heure,
      motif: v.motif,
      libelleMotif:
        LIBELLES_MOTIF[v.motif as keyof typeof LIBELLES_MOTIF] ?? v.motif,
      terrain: v.terrain,
      lieu: v.lieu,
      commune: v.commune ?? v.terrain?.commune ?? null,
      libelleLieu: this.lieuDe(v),
      equipe: v.equipe,
      auteur: nomComplet(v.auteur),
      conclusion: v.conclusion,
      libelleConclusion:
        LIBELLES_CONCLUSION[v.conclusion as keyof typeof LIBELLES_CONCLUSION] ??
        v.conclusion,
      nombreFichiers: v._count.fichiers,
      creeLe: v.createdAt,
    };
  }

  // ---------------------------------------------------------------- lecture

  options() {
    return {
      motifs: MOTIFS_VISITE.map((valeur) => ({
        valeur,
        libelle: LIBELLES_MOTIF[valeur],
      })),
      conclusions: CONCLUSIONS_VISITE.map((valeur) => ({
        valeur,
        libelle: LIBELLES_CONCLUSION[valeur],
      })),
      tailleMaxVideoMo: MAX_VIDEO_SIZE / 1024 / 1024,
      tailleMaxFichierMo: MAX_ASSET_SIZE / 1024 / 1024,
      maxFichiers: MAX_FICHIERS_PAR_VISITE,
    };
  }

  async lister(query: ListerVisitesTerrainDto, user: VisiteUser) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const q = query.q?.trim();
    const where: Prisma.VisiteTerrainWhereInput = {
      AND: [
        this.portee(user),
        {
          ...(query.terrainId ? { terrainId: query.terrainId } : {}),
          ...(query.auteurId ? { auteurId: query.auteurId } : {}),
          ...(query.conclusion ? { conclusion: query.conclusion } : {}),
          ...(query.motif ? { motif: query.motif } : {}),
          ...(query.depuis || query.jusqua
            ? {
                dateVisite: {
                  ...(query.depuis ? { gte: new Date(query.depuis) } : {}),
                  ...(query.jusqua ? { lte: new Date(query.jusqua) } : {}),
                },
              }
            : {}),
          ...(q
            ? {
                OR: [
                  { referenceInterne: { contains: q, mode: 'insensitive' } },
                  { lieu: { contains: q, mode: 'insensitive' } },
                  { commune: { contains: q, mode: 'insensitive' } },
                  { equipe: { contains: q, mode: 'insensitive' } },
                  { terrain: { nom: { contains: q, mode: 'insensitive' } } },
                  {
                    terrain: {
                      referenceInterne: { contains: q, mode: 'insensitive' },
                    },
                  },
                ],
              }
            : {}),
        },
      ],
    };
    const [total, items] = await Promise.all([
      this.prisma.visiteTerrain.count({ where }),
      this.prisma.visiteTerrain.findMany({
        where,
        include: INCLUSIONS,
        orderBy: [{ dateVisite: 'desc' }, { createdAt: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);
    return { total, page, pageSize, items: items.map((v) => this.vers(v)) };
  }

  /** Les indicateurs de la liste : ce qui demande une suite, et l'activité récente. */
  async tableau(user: VisiteUser) {
    const portee = this.portee(user);
    const il30Jours = new Date(Date.now() - 30 * 86_400_000);
    const [total, aTraiter, aSurveiller, recentes] = await Promise.all([
      this.prisma.visiteTerrain.count({ where: portee }),
      this.prisma.visiteTerrain.count({
        where: { AND: [portee, { conclusion: 'a_traiter' }] },
      }),
      this.prisma.visiteTerrain.count({
        where: { AND: [portee, { conclusion: 'a_surveiller' }] },
      }),
      this.prisma.visiteTerrain.count({
        where: { AND: [portee, { dateVisite: { gte: il30Jours } }] },
      }),
    ]);
    return { total, aTraiter, aSurveiller, recentes };
  }

  async detail(id: string, user: VisiteUser) {
    await this.charger(id, user);
    const visite = await this.prisma.visiteTerrain.findUniqueOrThrow({
      where: { id },
      include: {
        ...INCLUSIONS,
        fichiers: {
          orderBy: { createdAt: 'asc' },
          include: { createdBy: { select: PERSONNE } },
        },
      },
    });
    return {
      ...this.vers(visite),
      latitude: visite.latitude !== null ? Number(visite.latitude) : null,
      longitude: visite.longitude !== null ? Number(visite.longitude) : null,
      acces: visite.acces,
      environnement: visite.environnement,
      occupation: visite.occupation,
      constructions: visite.constructions,
      risques: visite.risques,
      observations: visite.observations,
      suite: visite.suite,
      majLe: visite.updatedAt,
      peutModifier: this.peutModifier(visite, user),
      fichiers: visite.fichiers.map((f) => ({
        id: f.id,
        role: f.role,
        titre: f.title,
        taille: f.taille,
        ajouteLe: f.createdAt,
        par: nomComplet(f.createdBy),
        url: this.cloudinary.url(f.storageKey, f.resourceType, false),
      })),
    };
  }

  // ---------------------------------------------------------------- écriture

  private async verifierTerrain(terrainId: string, user: VisiteUser) {
    // Un commercial ne rattache une visite qu'à un terrain qu'il peut voir.
    await this.terrainsAccess.ensureAccessible(terrainId, user);
  }

  async creer(dto: CreateVisiteTerrainDto, user: VisiteUser) {
    const date = new Date(dto.dateVisite);
    if (Number.isNaN(date.getTime()))
      throw new BadRequestException('Date de visite invalide');
    if (!dateVisiteValide(date))
      throw new BadRequestException(
        'La date de la visite ne peut pas être dans le futur : enregistrez ce qui a été vu.',
      );
    const lieu = texte(dto.lieu);
    if (!dto.terrainId && !lieu)
      throw new BadRequestException(
        'Indiquez le terrain visité, ou décrivez le lieu s’il n’est pas dans le catalogue.',
      );
    if (dto.terrainId) await this.verifierTerrain(dto.terrainId, user);

    const annee = date.getUTCFullYear();
    for (let essai = 0; essai < 4; essai++) {
      const derniere = await this.prisma.visiteTerrain.findFirst({
        where: { referenceInterne: { startsWith: `VT-${annee}-` } },
        orderBy: { referenceInterne: 'desc' },
        select: { referenceInterne: true },
      });
      const reference = referenceSuivante(annee, derniere?.referenceInterne);
      try {
        const cree = await this.prisma.visiteTerrain.create({
          data: {
            referenceInterne: reference,
            terrainId: dto.terrainId ?? null,
            lieu,
            commune: texte(dto.commune),
            dateVisite: date,
            heure: texte(dto.heure),
            motif: dto.motif ?? 'premiere',
            equipe: texte(dto.equipe),
            latitude: dto.latitude,
            longitude: dto.longitude,
            acces: texte(dto.acces),
            environnement: texte(dto.environnement),
            occupation: texte(dto.occupation),
            constructions: texte(dto.constructions),
            risques: texte(dto.risques),
            observations: texte(dto.observations),
            conclusion: dto.conclusion ?? 'rien_a_signaler',
            suite: texte(dto.suite),
            auteurId: user.id,
          },
          select: { id: true, referenceInterne: true, conclusion: true },
        });
        await this.audit.record({
          userId: user.id,
          action: 'visite_terrain.created',
          entityType: 'VisiteTerrain',
          entityId: cree.id,
          newValue: { reference: cree.referenceInterne },
        });
        await this.prevenirSiATraiter(cree.id, user);
        return this.detail(cree.id, user);
      } catch (error) {
        const doublon =
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002';
        if (!doublon) throw error;
        // Une autre visite vient de prendre ce numéro : on relit le dernier et on réessaie.
      }
    }
    throw new ConflictException(
      'Le numéro de visite vient d’être pris : réessayez.',
    );
  }

  async modifier(id: string, dto: UpdateVisiteTerrainDto, user: VisiteUser) {
    const actuelle = await this.charger(id, user);
    if (!this.peutModifier(actuelle, user))
      throw new ForbiddenException(
        'Seul l’auteur de la visite ou l’encadrement peut la modifier.',
      );
    const data: Prisma.VisiteTerrainUncheckedUpdateInput = {};
    if (dto.dateVisite !== undefined) {
      const date = new Date(dto.dateVisite);
      if (Number.isNaN(date.getTime()) || !dateVisiteValide(date))
        throw new BadRequestException('Date de visite invalide ou future');
      data.dateVisite = date;
    }
    if (dto.terrainId !== undefined) {
      await this.verifierTerrain(dto.terrainId, user);
      data.terrainId = dto.terrainId;
    }
    const champs = [
      'lieu',
      'commune',
      'heure',
      'equipe',
      'acces',
      'environnement',
      'occupation',
      'constructions',
      'risques',
      'observations',
      'suite',
    ] as const;
    for (const champ of champs)
      if (dto[champ] !== undefined) data[champ] = texte(dto[champ]);
    if (dto.motif !== undefined) data.motif = dto.motif;
    if (dto.conclusion !== undefined) data.conclusion = dto.conclusion;
    if (dto.latitude !== undefined) data.latitude = dto.latitude;
    if (dto.longitude !== undefined) data.longitude = dto.longitude;

    const apres = await this.prisma.visiteTerrain.update({
      where: { id },
      data,
      select: { terrainId: true, lieu: true, conclusion: true },
    });
    if (!apres.terrainId && !apres.lieu)
      throw new BadRequestException(
        'Une visite garde son terrain ou son lieu : indiquez l’un des deux.',
      );
    await this.audit.record({
      userId: user.id,
      action: 'visite_terrain.updated',
      entityType: 'VisiteTerrain',
      entityId: id,
      oldValue: { conclusion: actuelle.conclusion },
      newValue: { conclusion: apres.conclusion },
    });
    if (dto.conclusion && dto.conclusion !== actuelle.conclusion)
      await this.prevenirSiATraiter(id, user);
    return this.detail(id, user);
  }

  /** Une visite « à traiter » prévient les responsables des terrains : ils décident de la suite. */
  private async prevenirSiATraiter(id: string, user: VisiteUser) {
    const visite = await this.prisma.visiteTerrain.findUnique({
      where: { id },
      select: {
        conclusion: true,
        referenceInterne: true,
        lieu: true,
        suite: true,
        terrain: { select: { nom: true } },
      },
    });
    if (visite?.conclusion !== 'a_traiter') return;
    await this.notifications.notifierPermission(
      'terrains:valider',
      {
        type: 'visite_a_traiter',
        titre: `Visite à traiter — ${visite.referenceInterne}`,
        message: `${visite.terrain?.nom ?? visite.lieu ?? 'Lieu visité'} : ${visite.suite ?? 'voir le compte rendu'}`,
        lien: `/visites/${id}`,
        entityType: 'VisiteTerrain',
        entityId: id,
        dedupeKey: `visite-a-traiter:${id}`,
      },
      user.id,
    );
  }

  // ---------------------------------------------------------------- fichiers

  async ajouterFichier(
    id: string,
    dto: DeposerFichierVisiteDto,
    file: Express.Multer.File,
    user: VisiteUser,
  ) {
    const visite = await this.charger(id, user);
    if (!this.peutModifier(visite, user))
      throw new ForbiddenException(
        'Seul l’auteur de la visite ou l’encadrement peut y ajouter des fichiers.',
      );
    const role = roleDuFichier(file.mimetype);
    // Photos et vidéos courtes : « média » (vidéo jusqu'au plafond vidéo) ; rapports : « document » (PDF, Word, image).
    validateUploadedAsset(
      file,
      role === 'document' ? 'document' : 'media',
      role === 'video' ? MAX_VIDEO_SIZE : MAX_ASSET_SIZE,
    );
    const nombre = await this.prisma.visiteTerrainFichier.count({
      where: { visiteId: id },
    });
    if (nombre >= MAX_FICHIERS_PAR_VISITE)
      throw new ConflictException(
        `Une visite compte ${MAX_FICHIERS_PAR_VISITE} fichiers au plus : créez une seconde visite pour la suite.`,
      );
    const televerse = await this.cloudinary.upload(
      file,
      `visites-terrain/${id}`,
      false,
    );
    const fichier = await this.prisma.visiteTerrainFichier.create({
      data: {
        visiteId: id,
        role,
        title: texte(dto.titre) ?? file.originalname,
        storageKey: televerse.publicId,
        resourceType: televerse.resourceType,
        taille: file.size,
        createdById: user.id,
      },
    });
    await this.audit.record({
      userId: user.id,
      action: 'visite_terrain.file_added',
      entityType: 'VisiteTerrain',
      entityId: id,
      newValue: { fichierId: fichier.id, role },
    });
    return { id: fichier.id, role };
  }

  async retirerFichier(id: string, fichierId: string, user: VisiteUser) {
    const visite = await this.charger(id, user);
    if (!this.peutModifier(visite, user))
      throw new ForbiddenException(
        'Seul l’auteur de la visite ou l’encadrement peut retirer un fichier.',
      );
    const fichier = await this.prisma.visiteTerrainFichier.findFirst({
      where: { id: fichierId, visiteId: id },
    });
    if (!fichier) throw new NotFoundException('Fichier introuvable');
    await this.cloudinary.destroy(
      fichier.storageKey,
      fichier.resourceType,
      false,
    );
    await this.prisma.visiteTerrainFichier.delete({ where: { id: fichierId } });
    await this.audit.record({
      userId: user.id,
      action: 'visite_terrain.file_removed',
      entityType: 'VisiteTerrain',
      entityId: id,
      oldValue: { fichierId, role: fichier.role, titre: fichier.title },
    });
  }

  // ---------------------------------------------------------------- compte rendu PDF

  async rapport(
    id: string,
    user: VisiteUser,
  ): Promise<{ buffer: Buffer; nom: string }> {
    await this.charger(id, user);
    const visite = await this.prisma.visiteTerrain.findUniqueOrThrow({
      where: { id },
      include: {
        terrain: {
          select: { nom: true, referenceInterne: true, commune: true },
        },
        auteur: { select: PERSONNE },
        fichiers: { orderBy: { createdAt: 'asc' } },
      },
    });
    const photos = visite.fichiers.filter((f) => f.role === 'photo');
    const lues = await Promise.all(
      photos.slice(0, MAX_PHOTOS_RAPPORT).map(async (photo) => {
        const octets = await this.cloudinary.downloadJpeg(
          photo.storageKey,
          false,
        );
        const jpeg: PdfJpeg | null = octets ? parseJpeg(octets) : null;
        return jpeg ? { titre: photo.title, jpeg } : null;
      }),
    );
    const buffer = renderVisiteTerrain({
      reference: visite.referenceInterne,
      emisLe: new Date(),
      company: await this.company.getSociete(),
      visite: {
        dateVisite: visite.dateVisite,
        heure: visite.heure,
        motif:
          LIBELLES_MOTIF[visite.motif as keyof typeof LIBELLES_MOTIF] ??
          visite.motif,
        lieu: this.lieuDe(visite),
        commune: visite.commune ?? visite.terrain?.commune ?? null,
        equipe: visite.equipe,
        redigePar: nomComplet(visite.auteur),
        latitude: visite.latitude !== null ? Number(visite.latitude) : null,
        longitude: visite.longitude !== null ? Number(visite.longitude) : null,
        acces: visite.acces,
        environnement: visite.environnement,
        occupation: visite.occupation,
        constructions: visite.constructions,
        risques: visite.risques,
        observations: visite.observations,
        conclusion:
          LIBELLES_CONCLUSION[
            visite.conclusion as keyof typeof LIBELLES_CONCLUSION
          ] ?? visite.conclusion,
        suite: visite.suite,
      },
      photos: lues.filter((p): p is NonNullable<typeof p> => p !== null),
      nombrePhotos: photos.length,
      videos: visite.fichiers
        .filter((f) => f.role === 'video')
        .map((f) => f.title ?? 'Vidéo'),
      documents: visite.fichiers
        .filter((f) => f.role === 'document')
        .map((f) => f.title ?? 'Document'),
    });
    await this.audit.record({
      userId: user.id,
      action: 'visite_terrain.report_generated',
      entityType: 'VisiteTerrain',
      entityId: id,
    });
    return {
      buffer,
      nom: `compte-rendu-${visite.referenceInterne}.pdf`,
    };
  }
}
