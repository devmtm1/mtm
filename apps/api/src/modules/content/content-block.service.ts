import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { hasAnyRole, PUBLISHER_ROLES } from '../rbac/role-groups';
import { AuditService } from '../audit/audit.service';
import { CloudinaryService } from '../../common/storage/cloudinary.service';
import {
  MAX_VIDEO_SIZE,
  validateUploadedAsset,
} from '../../common/storage/asset-validation';
import {
  publicIdDepuisUrl,
  typeRessourceDepuisUrl,
} from '../../common/storage/cloudinary-url';
import { CreateContentBlockDto } from './dto/create-content-block.dto';
import { UpdateContentBlockDto } from './dto/update-content-block.dto';

type ContentEditor = { id: string; roles: string[]; permissions: string[] };

/**
 * Textes administrables du site public (hero, à propos, coordonnées…).
 *
 * Chaque mutation est journalisée avec l'ancienne et la nouvelle valeur :
 * ce sont des contenus visibles de tous les visiteurs, et la section 24 du
 * cahier des charges exige la traçabilité de l'action « publier ».
 */
/**
 * Réglages internes rangés parmi les contenus pour être modifiables dans le back-office (ex. l'adresse qui reçoit les
 * demandes des coopératives) : jamais servis au site public, où un robot les récolterait.
 */
export const CLES_INTERNES = { key: { endsWith: '.notification.email' } };

@Injectable()
export class ContentBlockService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly cloudinary: CloudinaryService,
  ) {}

  async findAll() {
    return this.prisma.contentBlock.findMany({
      where: { isActive: true, NOT: CLES_INTERNES },
      select: this.publicSelect,
      orderBy: [{ type: 'asc' }, { ordre: 'asc' }],
    });
  }

  async findAllAdmin() {
    return this.prisma.contentBlock.findMany({
      select: {
        id: true,
        key: true,
        title: true,
        content: true,
        type: true,
        ordre: true,
        isActive: true,
        createdAt: true,
        updatedAt: true,
      },
      orderBy: [{ type: 'asc' }, { ordre: 'asc' }],
    });
  }

  async findByKey(key: string) {
    const block = key.endsWith('.notification.email')
      ? null
      : await this.prisma.contentBlock.findUnique({
          where: { key, isActive: true },
          select: this.publicSelect,
        });
    if (!block) throw new NotFoundException('Bloc de contenu introuvable');
    return block;
  }

  async findByType(type: string) {
    return this.prisma.contentBlock.findMany({
      where: { type, isActive: true, NOT: CLES_INTERNES },
      select: this.publicSelect,
      orderBy: { ordre: 'asc' },
    });
  }

  private readonly publicSelect = {
    key: true,
    title: true,
    content: true,
    type: true,
  } as const;

  /** Champs qui décrivent un bloc dans le journal d'audit. */
  private readonly auditSelect = {
    key: true,
    title: true,
    content: true,
    type: true,
    ordre: true,
    isActive: true,
  } as const;

  async create(dto: CreateContentBlockDto, user: ContentEditor) {
    const canPublish =
      hasAnyRole(user.roles, PUBLISHER_ROLES) ||
      user.permissions.includes('content:publier');
    const created = await this.prisma.contentBlock.create({
      data: {
        ...dto,
        // Valeurs par défaut posées ici, et non dans le DTO : une modification hériterait sinon de
        // ces défauts et réécrirait le type (« testimonial » → « text ») et l'ordre à chaque fois.
        type: dto.type ?? 'text',
        ordre: dto.ordre ?? 0,
        isActive: Boolean((dto.isActive ?? true) && canPublish),
        updatedById: user.id,
      },
    });
    await this.audit.record({
      userId: user.id,
      action: 'content.created',
      entityType: 'ContentBlock',
      entityId: created.id,
      newValue: this.snapshot(created),
    });
    return created;
  }

  async update(key: string, dto: UpdateContentBlockDto, userId: string) {
    const existing = await this.prisma.contentBlock.findUnique({
      where: { key },
    });
    if (!existing) throw new NotFoundException('Bloc de contenu introuvable');
    const updated = await this.prisma.contentBlock.update({
      where: { key },
      data: { ...dto, updatedById: userId },
    });
    await this.audit.record({
      userId,
      action: 'content.updated',
      entityType: 'ContentBlock',
      entityId: updated.id,
      oldValue: this.snapshot(existing),
      newValue: this.snapshot(updated),
    });
    return updated;
  }

  /**
   * Image d'un emplacement du site (bandeau d'une page…) : envoyée à Cloudinary, son adresse est gardée
   * comme contenu du bloc. Remplacer l'image supprime l'ancienne de Cloudinary.
   */
  async uploadImage(
    key: string,
    file: Express.Multer.File,
    user: ContentEditor,
  ) {
    this.verifierEmplacement(key);
    validateUploadedAsset(file, 'media');
    if (!file.mimetype.startsWith('image/')) {
      throw new BadRequestException('Choisissez une image (JPEG, PNG ou WebP)');
    }
    return this.enregistrerMedia(key, file, user, 'Image', 'L’image');
  }

  /**
   * Vidéo d'un emplacement du site (présentation des services…) : même principe que l'image, avec un plafond de 50 Mo.
   * Les vidéos YouTube ou Vimeo, elles, se collent comme une simple adresse.
   */
  async uploadVideo(
    key: string,
    file: Express.Multer.File,
    user: ContentEditor,
  ) {
    this.verifierEmplacement(key);
    validateUploadedAsset(file, 'media', MAX_VIDEO_SIZE);
    if (!file.mimetype.startsWith('video/')) {
      throw new BadRequestException('Choisissez une vidéo MP4 ou MOV');
    }
    return this.enregistrerMedia(key, file, user, 'Vidéo', 'La vidéo');
  }

  private verifierEmplacement(key: string) {
    if (!/^[a-z0-9][a-z0-9.-]{1,198}$/.test(key)) {
      throw new BadRequestException('Emplacement invalide');
    }
  }

  private async enregistrerMedia(
    key: string,
    file: Express.Multer.File,
    user: ContentEditor,
    titre: string,
    sujet: string,
  ) {
    const envoye = await this.cloudinary.upload(file, 'mtm/pages', true);
    if (!envoye.secureUrl) {
      throw new BadRequestException(
        `${sujet} n’a pas pu être enregistrée : réessayez`,
      );
    }
    const existing = await this.prisma.contentBlock.findUnique({
      where: { key },
    });
    let bloc;
    if (existing) {
      bloc = await this.prisma.contentBlock.update({
        where: { key },
        data: { content: envoye.secureUrl, updatedById: user.id },
      });
      await this.supprimerImage(existing.content);
    } else {
      const canPublish =
        hasAnyRole(user.roles, PUBLISHER_ROLES) ||
        user.permissions.includes('content:publier');
      bloc = await this.prisma.contentBlock.create({
        data: {
          key,
          title: titre,
          content: envoye.secureUrl,
          type: 'text',
          ordre: 0,
          isActive: canPublish,
          updatedById: user.id,
        },
      });
    }
    await this.audit.record({
      userId: user.id,
      action: existing ? 'content.updated' : 'content.created',
      entityType: 'ContentBlock',
      entityId: bloc.id,
      oldValue: existing ? this.snapshot(existing) : undefined,
      newValue: this.snapshot(bloc),
    });
    return bloc;
  }

  /** Supprime de Cloudinary l'image ou la vidéo dont l'adresse est donnée, si c'en est une ; un échec n'empêche rien. */
  private async supprimerImage(contenu: string | null | undefined) {
    const publicId = publicIdDepuisUrl(contenu);
    if (!publicId) return;
    try {
      await this.cloudinary.destroy(
        publicId,
        typeRessourceDepuisUrl(contenu),
        true,
      );
    } catch {
      // Le fichier reste chez Cloudinary : sans conséquence pour le site.
    }
  }

  async remove(key: string, userId: string) {
    const existing = await this.prisma.contentBlock.findUnique({
      where: { key },
    });
    if (!existing) throw new NotFoundException('Bloc de contenu introuvable');
    await this.prisma.contentBlock.delete({ where: { key } });
    await this.supprimerImage(existing.content);
    await this.audit.record({
      userId,
      action: 'content.deleted',
      entityType: 'ContentBlock',
      entityId: existing.id,
      oldValue: this.snapshot(existing),
    });
  }

  async setActive(key: string, isActive: boolean, userId: string) {
    const existing = await this.prisma.contentBlock.findUnique({
      where: { key },
    });
    if (!existing) throw new NotFoundException('Bloc de contenu introuvable');
    const updated = await this.prisma.contentBlock.update({
      where: { key },
      data: { isActive, updatedById: userId },
    });
    await this.audit.record({
      userId,
      action: isActive ? 'content.published' : 'content.unpublished',
      entityType: 'ContentBlock',
      entityId: updated.id,
      oldValue: { key, isActive: existing.isActive },
      newValue: { key, isActive },
    });
    return updated;
  }

  private snapshot(block: {
    key: string;
    title: string | null;
    content: string;
    type: string;
    ordre: number;
    isActive: boolean;
  }): Record<string, unknown> {
    const result: Record<string, unknown> = {};
    for (const field of Object.keys(
      this.auditSelect,
    ) as (keyof typeof this.auditSelect)[]) {
      result[field] = block[field];
    }
    return result;
  }
}
