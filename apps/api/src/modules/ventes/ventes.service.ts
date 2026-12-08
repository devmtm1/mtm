import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { UpdateVenteStatusDto } from './dto/update-vente-status.dto';
import { InternalNotificationService } from '../../common/mail/internal-notification.service';
import { nextProspectReference } from '../crm/prospect-reference';
import { PrismaService } from '../../database/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { applyPaymentToEcheances } from './echeances.helper';
import { VentesWorkflowService } from './ventes-workflow.service';
import { VentesAccessService, type MandatUser } from './ventes-access.service';
import { CloudinaryService } from '../../common/storage/cloudinary.service';
import { CreateDossierVenteDto } from './dto/create-dossier-vente.dto';
import { UpdateDossierVenteDto } from './dto/update-dossier-vente.dto';
import { CreateReservationDto } from './dto/create-reservation.dto';
import { CreatePublicReservationRequestDto } from './dto/create-public-reservation-request.dto';
import { ConvertReservationRequestDto } from './dto/convert-reservation-request.dto';
import { TiersService } from '../comptabilite/tiers.service';

const ACTIVE_RESERVATION_STATUSES = ['active', 'prolongee'];

/**
 * Cycle de vie d'un dossier de vente (J1.6, sections 11-12 CDC) : création,
 * consultation dans le périmètre de l'utilisateur, demandes et réservations,
 * transitions de statut. Paiements, commissions, documents, espace client et
 * reporting sont portés par les services voisins du module.
 */
@Injectable()
export class VentesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cloudinary: CloudinaryService,
    private readonly access: VentesAccessService,
    private readonly notifications: InternalNotificationService,
    private readonly workflow: VentesWorkflowService,
    @Optional() private readonly alertes?: NotificationsService,
    @Optional() private readonly tiers?: TiersService,
  ) {}

  private async assertMandatExclusivity(
    terrainId: string | undefined,
    mandatId: string | undefined,
  ): Promise<void> {
    if (!terrainId) return;
    const exclusiveMandat = await this.prisma.mandat.findFirst({
      where: {
        statut: 'Actif',
        exclusivite: true,
        lots: { some: { terrainId } },
      },
      select: { id: true },
    });
    if (exclusiveMandat && exclusiveMandat.id !== mandatId) {
      throw new ConflictException(
        'Ce bien est couvert par un mandat exclusif actif : la vente doit être rattachée à ce mandat',
      );
    }
  }

  private withFinancialSummary<
    T extends {
      prixVente: unknown;
      commissionEstimee?: unknown;
      paiements?: Array<{ montant: unknown; statut: string }>;
    },
  >(dossier: T) {
    // Les paiements d'un dossier sont visibles de qui peut ouvrir ce dossier :
    // un commercial n'ouvre que les siens, et c'est lui qui enregistre les
    // versements de ses clients — lui cacher le payé et le reste dû ferait
    // croire que rien n'a été saisi. Ce qui reste réservé (droit « financier »),
    // ce sont les chiffres globaux, les marges et les commissions des autres.
    const montantPaye = (dossier.paiements ?? [])
      .filter((payment) => payment.statut === 'valide')
      .reduce((sum, payment) => sum + Number(payment.montant), 0);
    const prixVente =
      dossier.prixVente === null ? null : Number(dossier.prixVente);
    const commissionEstimee = Number(dossier.commissionEstimee ?? 0);

    return {
      ...dossier,
      montantPaye,
      soldeRestant: prixVente === null ? null : prixVente - montantPaye,
      commissionEstimee,
    };
  }

  async findAll(user: MandatUser) {
    const where = this.access.ownershipFilter(user);
    const dossiers = await this.prisma.dossierVente.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        prospect: {
          select: { id: true, nom: true, prenom: true, email: true },
        },
        terrain: {
          select: {
            id: true,
            referenceInterne: true,
            nom: true,
            statutCommercial: true,
          },
        },
        mandat: { select: { id: true, referenceInterne: true } },
        commercialResponsable: {
          select: { id: true, firstName: true, lastName: true },
        },
        reservations: { orderBy: { createdAt: 'desc' }, take: 1 },
        paiements: { orderBy: { datePaiement: 'desc' } },
        _count: { select: { documents: true, commissions: true } },
      },
    });

    return dossiers.map((dossier) => this.withFinancialSummary(dossier));
  }

  async findReservationRequests(user: MandatUser) {
    return this.prisma.reservationRequest.findMany({
      where: this.access.hasGlobalScope(user)
        ? {}
        : { terrain: { commercialResponsableId: user.id } },
      orderBy: { createdAt: 'desc' },
      include: {
        terrain: {
          select: {
            id: true,
            referenceInterne: true,
            nom: true,
            statutCommercial: true,
          },
        },
      },
    });
  }

  async convertReservationRequest(
    requestId: string,
    dto: ConvertReservationRequestDto,
    user: MandatUser,
  ) {
    const request = await this.prisma.reservationRequest.findUnique({
      where: { id: requestId },
      include: {
        terrain: {
          select: {
            id: true,
            statutCommercial: true,
            commercialResponsableId: true,
          },
        },
        dossierVente: { select: { id: true } },
      },
    });
    if (!request)
      throw new NotFoundException('Demande de réservation introuvable');
    if (request.dossierVente)
      throw new ConflictException(
        'Cette demande est déjà rattachée à un dossier',
      );
    if (['Vendu', 'Indisponible'].includes(request.terrain.statutCommercial)) {
      throw new ConflictException('Ce terrain n’est plus disponible');
    }
    if (
      !this.access.hasGlobalScope(user) &&
      request.terrain.commercialResponsableId !== user.id
    ) {
      throw new ForbiddenException(
        'Vous ne pouvez pas convertir une demande sur un terrain qui ne vous est pas attribué',
      );
    }

    await this.assertMandatExclusivity(request.terrainId, dto.mandatId);

    const commercialResponsableId = dto.commercialResponsableId ?? user.id;

    const dossier = await this.prisma.$transaction(async (transaction) => {
      let prospect = await transaction.prospect.findFirst({
        where: {
          OR: [
            ...(request.email ? [{ email: request.email }] : []),
            ...(request.telephone ? [{ telephone: request.telephone }] : []),
          ],
        },
        select: { id: true },
      });
      if (!prospect) {
        prospect = await transaction.prospect.create({
          data: {
            nom: request.nom,
            email: request.email,
            telephone: request.telephone,
            besoins: request.message,
            referenceInterne: await nextProspectReference(transaction),
            sourceAcquisition: 'site',
            statutPipeline: 'reservation',
            commercialResponsableId,
          },
          select: { id: true },
        });
      }
      const created = await transaction.dossierVente.create({
        data: {
          prospectId: prospect.id,
          terrainId: request.terrainId,
          mandatId: dto.mandatId,
          commercialResponsableId,
          prixVente: dto.prixVente,
          notes: dto.notes,
          statut: 'en_cours',
          referenceInterne: `DV-${randomUUID().slice(0, 8).toUpperCase()}`,
          reservationRequestId: request.id,
        },
      });
      await transaction.reservationRequest.update({
        where: { id: request.id },
        data: { statut: 'traitee' },
      });
      return created;
    });
    // L'acheteur devient un client : son compte tiers (CLI…) est créé s'il n'en a pas.
    await this.tiers?.assurerSansBloquer('client', dossier.prospectId);
    return this.findOne(dossier.id, {
      id: 'system',
      roles: ['administrateur'],
      permissions: ['ventes:consulter', 'ventes:modifier'],
    });
  }

  async createPublicReservationRequest(dto: CreatePublicReservationRequestDto) {
    const terrain = await this.prisma.terrain.findUnique({
      where: { id: dto.terrainId },
      select: {
        id: true,
        nom: true,
        referenceInterne: true,
        statutCommercial: true,
        archiveLe: true,
      },
    });
    if (!terrain) throw new NotFoundException('Bien introuvable');
    if (terrain.archiveLe) {
      throw new ConflictException('Ce terrain n’est plus disponible');
    }
    // Liste blanche : seul un terrain explicitement « Disponible » accepte une
    // demande publique. Une liste noire laissait passer « Suspendu », « Brouillon »
    // et « Réservé », et testait un statut « Indisponible » qui n'existe pas.
    if (terrain.statutCommercial !== 'Disponible') {
      throw new ConflictException('Ce terrain n’est plus disponible');
    }
    const request = await this.prisma.reservationRequest.create({
      data: {
        terrainId: dto.terrainId,
        nom: dto.nom,
        email: dto.email,
        telephone: dto.telephone,
        message: dto.message,
      },
      select: { id: true, statut: true, createdAt: true },
    });

    // Une demande de réservation est l'acte le plus engageant du site public :
    // l'équipe doit en être avertie sans délai. Non bloquant.
    void this.notifications.notify(
      `Demande de réservation : ${terrain.referenceInterne} — ${terrain.nom}`,
      [
        `De : ${dto.nom}${dto.email ? ` <${dto.email}>` : ''}`,
        dto.telephone ? `Téléphone : ${dto.telephone}` : '',
        dto.message ? `\n${dto.message}\n` : '',
        'À convertir en dossier de vente depuis le back-office (Ventes / Demandes de réservation).',
      ],
    );

    return request;
  }

  async findOne(id: string, user?: MandatUser) {
    if (user) await this.access.ensureAccessible(id, user);
    const dossier = await this.prisma.dossierVente.findUnique({
      where: { id },
      include: {
        prospect: {
          select: {
            id: true,
            nom: true,
            prenom: true,
            email: true,
            telephone: true,
            paysResidence: true,
            besoins: true,
            preferences: true,
            // Existence du compte d'espace client : le dossier dit si son client peut déjà le suivre en ligne.
            clientUser: {
              select: { id: true, createdAt: true, lastLoginAt: true },
            },
          },
        },
        terrain: {
          select: {
            id: true,
            referenceInterne: true,
            nom: true,
            parcelleMatricule: true,
            statutJuridique: true,
            typeDocumentFoncier: true,
            niveauVerification: true,
            region: true,
            commune: true,
            localisationDetail: true,
            latitude: true,
            longitude: true,
            superficie: true,
            uniteSuperficie: true,
            dimensions: true,
            prixPublic: true,
            statutCommercial: true,
            accesRoutier: true,
            eauDisponible: true,
            electriciteDisponible: true,
            voisinage: true,
            vocation: true,
            proximiteAxes: true,
            pointsInteret: true,
          },
        },
        mandat: { select: { id: true, referenceInterne: true, statut: true } },
        commercialResponsable: {
          select: { id: true, firstName: true, lastName: true },
        },
        reservations: { orderBy: { createdAt: 'desc' } },
        paiements: { orderBy: { datePaiement: 'desc' } },
        commissions: {
          include: {
            commercial: {
              select: { id: true, firstName: true, lastName: true },
            },
          },
        },
        documents: { orderBy: { createdAt: 'desc' } },
      },
    });
    if (!dossier) throw new NotFoundException('Dossier de vente introuvable');
    const effectiveUser: MandatUser = user ?? {
      id: 'system',
      roles: ['administrateur'],
      permissions: ['ventes:consulter'],
    };
    const summary = this.withFinancialSummary(dossier);
    const { documents, commissions, paiements, ...base } = summary;
    const mappedDocuments = documents.map(
      ({ storageKey, resourceType, ...document }) => ({
        ...document,
        secureUrl: this.cloudinary.url(storageKey, resourceType, false),
      }),
    );

    const response: Record<string, unknown> = {
      ...base,
      documents: mappedDocuments,
    };

    response.paiements = paiements;
    // Les commissions des autres commerciaux restent réservées au droit
    // « financier » : un commercial ne voit que la sienne.
    response.commissions = this.access.canViewFinancials(effectiveUser)
      ? commissions
      : commissions.filter(
          (commission) => commission.commercialId === effectiveUser.id,
        );

    return response;
  }

  async create(dto: CreateDossierVenteDto, user: MandatUser) {
    const [prospect, terrain, mandat] = await Promise.all([
      this.prisma.prospect.findUnique({
        where: { id: dto.prospectId },
        select: { id: true },
      }),
      dto.terrainId
        ? this.prisma.terrain.findUnique({
            where: { id: dto.terrainId },
            select: { id: true, statutCommercial: true, archiveLe: true },
          })
        : null,
      dto.mandatId
        ? this.prisma.mandat.findUnique({
            where: { id: dto.mandatId },
            select: { id: true },
          })
        : null,
    ]);
    if (!prospect) throw new NotFoundException('Prospect introuvable');
    if (dto.terrainId && !terrain)
      throw new NotFoundException('Bien introuvable');
    if (dto.mandatId && !mandat)
      throw new NotFoundException('Mandat introuvable');
    if (terrain?.archiveLe) {
      throw new ConflictException(
        'Ce bien est archivé : restaurez-le avant de créer un dossier de vente',
      );
    }
    if (terrain && terrain.statutCommercial !== 'Disponible') {
      throw new ConflictException(
        'Seuls les terrains disponibles peuvent être ajoutés à un nouveau dossier',
      );
    }
    await this.assertMandatExclusivity(dto.terrainId, dto.mandatId);

    const allowedStatuses = await this.workflow.getAllowedSaleStatuses();
    const statut = allowedStatuses.includes(dto.statut ?? 'en_cours')
      ? (dto.statut ?? 'en_cours')
      : 'en_cours';

    const dossier = await this.prisma.dossierVente.create({
      data: {
        prospectId: dto.prospectId,
        terrainId: dto.terrainId,
        mandatId: dto.mandatId,
        commercialResponsableId: dto.commercialResponsableId ?? user.id,
        prixVente: dto.prixVente,
        statut,
        notes: dto.notes,
        referenceInterne: `DV-${randomUUID().slice(0, 8).toUpperCase()}`,
      },
    });
    await this.tiers?.assurerSansBloquer('client', dossier.prospectId, user.id);

    if (dossier.prixVente !== null && Number(dossier.prixVente) > 0) {
      const echeanceCount = await this.workflow.getDefaultEcheanceCount();
      const prixVenteNumber = Number(dossier.prixVente);
      const baseMontant = Math.floor(prixVenteNumber / echeanceCount);
      const remainder = prixVenteNumber - baseMontant * echeanceCount;
      const now = new Date();

      await this.prisma.echeancePaiement.createMany({
        data: Array.from({ length: echeanceCount }, (_, index) => ({
          dossierVenteId: dossier.id,
          numero: index + 1,
          dateEcheance: new Date(
            now.getFullYear(),
            now.getMonth() + index,
            now.getDate(),
          ),
          montantPrevu: baseMontant + (index < remainder ? 1 : 0),
          statut: index === 0 ? 'en_attente' : 'planifiee',
        })),
      });
    }

    void this.alertes?.alerter(
      'ventes:valider',
      {
        type: 'nouveau_dossier_vente',
        titre:
          `Nouveau dossier de vente ${dossier.referenceInterne ?? ''}`.trim(),
        lien: `/ventes/${dossier.id}`,
        entityType: 'DossierVente',
        entityId: dossier.id,
      },
      user.id,
    );
    return this.findOne(dossier.id, user);
  }

  /**
   * Compléter un dossier ouvert (terrain, prix, commercial, notes). Le
   * terrain doit être « Disponible » ; changer le prix recalcule
   * l'échéancier tant qu'aucune échéance n'a été réglée.
   */
  async update(id: string, dto: UpdateDossierVenteDto, user: MandatUser) {
    const dossier = await this.prisma.dossierVente.findFirst({
      where: { id, ...this.access.ownershipFilter(user) },
      select: { id: true, statut: true, terrainId: true, prixVente: true },
    });
    if (!dossier) throw new NotFoundException('Dossier de vente introuvable');
    if (['solde', 'annule'].includes(dossier.statut)) {
      throw new ConflictException(
        'Ce dossier est clos et ne peut plus être modifié',
      );
    }

    if (dto.terrainId && dto.terrainId !== dossier.terrainId) {
      const terrain = await this.prisma.terrain.findUnique({
        where: { id: dto.terrainId },
        select: { id: true, statutCommercial: true, archiveLe: true },
      });
      if (!terrain) throw new NotFoundException('Bien introuvable');
      if (terrain.archiveLe) {
        throw new BadRequestException(
          'Ce bien est archivé : restaurez-le avant de le rattacher à un dossier',
        );
      }
      if (terrain.statutCommercial !== 'Disponible') {
        throw new BadRequestException(
          'Seul un terrain « Disponible » peut être rattaché à un dossier',
        );
      }
      await this.assertMandatExclusivity(dto.terrainId, dto.mandatId);
    }

    const before = await this.findOne(id, user);
    await this.prisma.dossierVente.update({
      where: { id },
      data: {
        ...(dto.terrainId !== undefined ? { terrainId: dto.terrainId } : {}),
        ...(dto.mandatId !== undefined ? { mandatId: dto.mandatId } : {}),
        ...(dto.commercialResponsableId !== undefined
          ? { commercialResponsableId: dto.commercialResponsableId }
          : {}),
        ...(dto.prixVente !== undefined ? { prixVente: dto.prixVente } : {}),
        ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
      },
    });

    const priceChanged =
      dto.prixVente !== undefined &&
      Number(dto.prixVente) !== Number(dossier.prixVente ?? 0);
    if (priceChanged && dto.prixVente !== undefined && dto.prixVente > 0) {
      const paid = await this.prisma.echeancePaiement.count({
        where: { dossierVenteId: id, statut: 'payee' },
      });
      if (paid === 0) {
        await this.prisma.echeancePaiement.deleteMany({
          where: { dossierVenteId: id },
        });
        const echeanceCount = await this.workflow.getDefaultEcheanceCount();
        const baseMontant = Math.floor(dto.prixVente / echeanceCount);
        const remainder = dto.prixVente - baseMontant * echeanceCount;
        const now = new Date();
        await this.prisma.echeancePaiement.createMany({
          data: Array.from({ length: echeanceCount }, (_, index) => ({
            dossierVenteId: id,
            numero: index + 1,
            dateEcheance: new Date(
              now.getFullYear(),
              now.getMonth() + index,
              now.getDate(),
            ),
            montantPrevu: baseMontant + (index < remainder ? 1 : 0),
            statut: index === 0 ? 'en_attente' : 'planifiee',
          })),
        });
      }
    }

    const after = await this.findOne(id, user);
    return { before, dossier: after };
  }

  async createReservation(
    id: string,
    dto: CreateReservationDto,
    user: MandatUser,
  ) {
    try {
      return await this.prisma.$transaction(
        async (transaction) => {
          const dossier = await transaction.dossierVente.findFirst({
            where: { id, ...this.access.ownershipFilter(user) },
            select: {
              id: true,
              terrainId: true,
              prixVente: true,
              statut: true,
            },
          });
          if (!dossier)
            throw new NotFoundException('Dossier de vente introuvable');
          if (!dossier.terrainId)
            throw new BadRequestException(
              'Un terrain est requis pour réserver',
            );
          if (['solde', 'annule'].includes(dossier.statut)) {
            throw new ConflictException('Ce dossier ne peut plus être réservé');
          }
          if (
            dossier.prixVente !== null &&
            dto.montantAcompte > Number(dossier.prixVente)
          ) {
            throw new BadRequestException(
              'L’acompte ne peut pas dépasser le prix de vente',
            );
          }
          const active = await transaction.reservation.findFirst({
            where: {
              dossierVente: { terrainId: dossier.terrainId },
              statut: { in: ACTIVE_RESERVATION_STATUSES },
              dateExpiration: { gt: new Date() },
            },
            select: { id: true },
          });
          if (active)
            throw new ConflictException(
              'Une réservation active existe déjà pour ce terrain',
            );

          const dureeBlocage =
            dto.dureeBlocageJours ??
            (await this.workflow.getDefaultReservationDays());
          const dateExpiration = new Date();
          dateExpiration.setDate(dateExpiration.getDate() + dureeBlocage);

          const reservation = await transaction.reservation.create({
            data: {
              dossierVenteId: id,
              montantAcompte: dto.montantAcompte,
              dureeBlocageJours: dureeBlocage,
              dateExpiration,
              conditionsAnnulation: dto.conditionsAnnulation,
              reference: `RES-${randomUUID().slice(0, 8).toUpperCase()}`,
              createdById: user.id,
            },
          });

          if (dto.montantAcompte > 0) {
            await transaction.paiement.create({
              data: {
                dossierVenteId: id,
                montant: dto.montantAcompte,
                mode: 'acompte',
                reference: reservation.reference,
                statut: 'valide',
                recordedById: user.id,
                notes: 'Acompte de réservation',
              },
            });
            // L'acompte est un encaissement réel : il compte dans l'échéancier.
            await applyPaymentToEcheances(transaction, id, dto.montantAcompte);
          }

          await transaction.dossierVente.update({
            where: { id },
            data: { statut: 'reserve' },
          });

          if (dossier.terrainId) {
            await transaction.terrain.updateMany({
              where: { id: dossier.terrainId, statutCommercial: 'Disponible' },
              data: { statutCommercial: 'Réservé' },
            });
          }

          return reservation;
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2034'
      ) {
        throw new ConflictException(
          'La réservation est en conflit avec une autre opération',
        );
      }
      throw error;
    }
  }

  async updateStatus(id: string, dto: UpdateVenteStatusDto, user: MandatUser) {
    await this.access.ensureAccessible(id, user);
    const dossier = await this.prisma.dossierVente.findUnique({
      where: { id },
      select: {
        id: true,
        statut: true,
        prixVente: true,
        terrainId: true,
        reservations: {
          select: {
            id: true,
            statut: true,
            dateExpiration: true,
          },
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
        paiements: {
          where: { statut: 'valide' },
          select: { montant: true },
        },
      },
    });
    if (!dossier) throw new NotFoundException('Dossier de vente introuvable');

    const allowedTransitions = await this.workflow.getAllowedTransitions();
    if (
      dossier.statut !== dto.statut &&
      !allowedTransitions[dossier.statut]?.includes(dto.statut)
    ) {
      throw new ConflictException(
        `Transition impossible : ${dossier.statut} vers ${dto.statut}`,
      );
    }

    const totalPaye = dossier.paiements.reduce(
      (sum, payment) => sum + Number(payment.montant ?? 0),
      0,
    );
    const prixVente = Number(dossier.prixVente ?? 0);

    // Annuler un dossier qui a encaissé de l'argent ne doit pas laisser ce
    // sort implicite : acompte conservé selon les conditions de réservation,
    // ou remboursé (contre-passation préalable). Le motif le dit.
    if (
      dto.statut === 'annule' &&
      dossier.statut !== 'annule' &&
      totalPaye > 0 &&
      !dto.motif?.trim()
    ) {
      throw new ConflictException(
        'Ce dossier a des paiements validés : précisez en motif ce qu’ils deviennent (conservés selon les conditions de réservation, ou remboursés après contre-passation).',
      );
    }

    if (dto.statut === 'solde' && prixVente > 0 && totalPaye < prixVente) {
      throw new ConflictException(
        'Le dossier ne peut pas être placé en soldé sans paiement total validé.',
      );
    }

    if (
      dto.statut === 'reserve' &&
      (!dossier.reservations.length ||
        !ACTIVE_RESERVATION_STATUSES.includes(dossier.reservations[0].statut) ||
        dossier.reservations[0].dateExpiration <= new Date())
    ) {
      throw new ConflictException(
        'Une réservation valide est requise avant de passer le dossier en réservé.',
      );
    }

    return this.prisma.$transaction(async (transaction) => {
      const updated = await transaction.dossierVente.update({
        where: { id },
        data: { statut: dto.statut },
      });

      if (dto.statut === 'solde' && dossier.terrainId) {
        await transaction.terrain.updateMany({
          where: { id: dossier.terrainId },
          data: { statutCommercial: 'Vendu', referenceVendue: false },
        });
        await transaction.dossierVente.update({
          where: { id },
          data: { dateVente: new Date() },
        });
      }

      if (dto.statut === 'annule') {
        if (dossier.reservations.length) {
          await transaction.reservation.updateMany({
            where: {
              id: dossier.reservations[0].id,
              statut: { in: ['active', 'prolongee'] },
            },
            data: { statut: 'annulee' },
          });
        }
        if (dossier.terrainId) {
          await transaction.terrain.updateMany({
            where: { id: dossier.terrainId, statutCommercial: 'Réservé' },
            data: { statutCommercial: 'Disponible' },
          });
        }
      }

      return updated;
    });
  }
}
