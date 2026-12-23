import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { CloudinaryService } from '../../common/storage/cloudinary.service';
import {
  DemarchesAccessService,
  MISSION_ROLES,
  type DemarchesUser,
} from './demarches-access.service';
import {
  DemarchesOptionsService,
  MISSION_STATUTS_TERMINES,
} from './demarches-options.service';
import { orienterParcours } from '../crm/parcours';
import { MissionReferencesService } from './mission-references.service';
import {
  CreateMissionDto,
  QueryMissionDto,
  TransitionMissionDto,
  UpdateMissionDto,
} from './dto/mission.dto';
import { TiersService } from '../comptabilite/tiers.service';
import { deposerVersion } from '../comptabilite/evenements.depot';

const missionListInclude = {
  prospect: {
    select: {
      id: true,
      nom: true,
      prenom: true,
      email: true,
      telephone: true,
      parcours: true,
      // Existence du compte d'espace client : la mission dit si le client peut déjà suivre son dossier.
      clientUser: { select: { id: true, createdAt: true, lastLoginAt: true } },
    },
  },
  terrain: {
    select: {
      id: true,
      nom: true,
      referenceInterne: true,
      commune: true,
      region: true,
    },
  },
  responsable: { select: { id: true, firstName: true, lastName: true } },
  _count: { select: { etapes: true, documents: true } },
} satisfies Prisma.MissionVerificationInclude;

const missionInclude = {
  ...missionListInclude,
  createdBy: { select: { id: true, firstName: true, lastName: true } },
  etapes: {
    orderBy: { realiseeLe: 'asc' as const },
    include: {
      realiseePar: { select: { id: true, firstName: true, lastName: true } },
    },
  },
  documents: {
    orderBy: { createdAt: 'desc' as const },
    include: {
      createdBy: { select: { id: true, firstName: true, lastName: true } },
    },
  },
} satisfies Prisma.MissionVerificationInclude;

/**
 * Missions de vérification foncière (J2.2, section 14 du cahier des charges).
 *
 * Une mission avance en cinq étapes — demande, étude de faisabilité,
 * vérification physique, vérification administrative, rapport — et chacune
 * laisse une trace datée et signée. Le module ne décide rien de commercial :
 * il constate, documente et conclut.
 */
@Injectable()
export class DemarchesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: DemarchesAccessService,
    private readonly options: DemarchesOptionsService,
    private readonly cloudinary: CloudinaryService,
    private readonly references: MissionReferencesService,
    @Optional() private readonly alertes?: NotificationsService,
    @Optional() private readonly tiers?: TiersService,
  ) {}

  /**
   * Lien de téléchargement des pièces, comme pour les dossiers de vente :
   * sans lui, un collaborateur voit qu'une photo existe mais ne peut ni la
   * relire ni vérifier le rapport qu'il vient de générer.
   */
  private avecLiens<
    T extends {
      documents: Array<{ storageKey: string; resourceType: string }>;
    },
  >(mission: T) {
    return {
      ...mission,
      documents: mission.documents.map(({ storageKey, ...document }) => ({
        ...document,
        secureUrl: this.cloudinary.url(
          storageKey,
          document.resourceType,
          false,
        ),
      })),
    };
  }

  async findAll(query: QueryMissionDto, user: DemarchesUser) {
    const page = query.page > 0 ? query.page : 1;
    const pageSize = Math.min(query.pageSize > 0 ? query.pageSize : 25, 200);
    const search = query.search?.trim();
    const contains = (valeur: string) => ({
      contains: valeur,
      mode: 'insensitive' as const,
    });

    const where: Prisma.MissionVerificationWhereInput = {
      ...this.access.ownershipFilter(user),
      ...(query.statut ? { statut: query.statut } : {}),
      ...(query.typeVerification
        ? { typeVerification: query.typeVerification }
        : {}),
      ...(query.urgence ? { urgence: query.urgence } : {}),
      ...(query.responsableId ? { responsableId: query.responsableId } : {}),
      ...(query.prospectId ? { prospectId: query.prospectId } : {}),
      ...(search
        ? {
            OR: [
              { referenceInterne: contains(search) },
              { localisation: contains(search) },
              { commune: contains(search) },
              { prospect: { nom: contains(search) } },
              { prospect: { prenom: contains(search) } },
              { terrain: { referenceInterne: contains(search) } },
            ],
          }
        : {}),
      ...this.vueFilter(query.vue),
    };

    const [items, total] = await Promise.all([
      this.prisma.missionVerification.findMany({
        where,
        include: missionListInclude,
        orderBy: { [query.sortBy]: query.sortOrder },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.missionVerification.count({ where }),
    ]);
    return { items, total, page, pageSize };
  }

  /**
   * Vues rapides de l'équipe démarches : ce qui tourne, ce qui a dépassé sa
   * date, ce que personne ne porte, et ce qui attend son rapport.
   */
  private vueFilter(vue?: string): Prisma.MissionVerificationWhereInput {
    if (!vue) return {};
    const enCours: Prisma.MissionVerificationWhereInput = {
      statut: { notIn: [...MISSION_STATUTS_TERMINES] },
    };
    switch (vue) {
      case 'en_cours':
        return enCours;
      case 'en_retard':
        return { ...enCours, dateEcheance: { lt: new Date() } };
      case 'sans_responsable':
        return { ...enCours, responsableId: null };
      case 'a_rapporter':
        return { statut: 'rapport', decision: null };
      default:
        return {};
    }
  }

  async findOne(id: string, user: DemarchesUser) {
    await this.access.ensureAccessible(id, user);
    const mission = await this.prisma.missionVerification.findUnique({
      where: { id },
      include: missionInclude,
    });
    if (!mission) throw new NotFoundException('Mission introuvable');
    return this.avecLiens(mission);
  }

  async create(dto: CreateMissionDto, user: DemarchesUser) {
    const prospect = await this.prisma.prospect.findUnique({
      where: { id: dto.prospectId },
      select: { id: true },
    });
    if (!prospect) throw new BadRequestException('Client introuvable');
    if (dto.terrainId) await this.assertTerrain(dto.terrainId);
    await Promise.all([
      this.options.assertTypeVerification(dto.typeVerification),
      this.options.assertUrgence(dto.urgence),
    ]);
    const responsableId = await this.access.resolveResponsable(
      dto.responsableId,
      user,
    );

    const mission = await this.prisma.missionVerification.create({
      data: {
        referenceInterne: await this.references.prochaine(
          'mission',
          dto.typeVerification,
        ),
        prospectId: dto.prospectId,
        terrainId: dto.terrainId ?? null,
        typeVerification: dto.typeVerification,
        objectif: dto.objectif,
        localisation: dto.localisation,
        region: dto.region,
        commune: dto.commune,
        latitude: dto.latitude,
        longitude: dto.longitude,
        piecesFournies: dto.piecesFournies,
        natureBien: dto.natureBien,
        departement: dto.departement,
        quartier: dto.quartier,
        lot: dto.lot,
        parcelle: dto.parcelle,
        superficieAnnoncee: dto.superficieAnnoncee,
        referenceFoncier: dto.referenceFoncier,
        vendeurDeclare: dto.vendeurDeclare,
        dateVisitePrevue: dto.dateVisitePrevue
          ? new Date(dto.dateVisitePrevue)
          : null,
        heureVisite: dto.heureVisite,
        lieuRdv: dto.lieuRdv,
        contactSite: dto.contactSite,
        dateDebutRecherche: dto.dateDebutRecherche
          ? new Date(dto.dateDebutRecherche)
          : null,
        dateRemiseRapport: dto.dateRemiseRapport
          ? new Date(dto.dateRemiseRapport)
          : null,
        urgence: dto.urgence ?? 'normale',
        budgetAnnonce: dto.budgetAnnonce,
        dateDemande: dto.dateDemande ? new Date(dto.dateDemande) : new Date(),
        dateEcheance: dto.dateEcheance ? new Date(dto.dateEcheance) : null,
        // Toute mission démarre à « demande » : les étapes suivantes ne
        // s'atteignent qu'en passant par transition(), qui vérifie qu'il y a
        // bien un constat avant « rapport » et une décision avant « cloturee ».
        statut: 'demande',
        responsableId,
        createdById: user.id,
      },
      include: missionInclude,
    });
    // Le demandeur devient un client : son compte tiers (CLI…) est créé s'il n'en a pas.
    await this.tiers?.assurerSansBloquer('client', mission.prospectId, user.id);
    await orienterParcours(this.prisma, dto.prospectId, 'verification');
    void this.alertes?.alerter(
      'demarches:valider',
      {
        type: 'nouvelle_mission',
        titre: `Nouvelle mission ${mission.referenceInterne ?? ''}`.trim(),
        lien: `/demarches/missions/${mission.id}`,
        entityType: 'MissionVerification',
        entityId: mission.id,
      },
      user.id,
    );
    return this.avecLiens(mission);
  }

  async update(id: string, dto: UpdateMissionDto, user: DemarchesUser) {
    await this.access.ensureAccessible(id, user);
    this.assertValidationRights(dto, user);
    if (
      dto.visibleClient !== undefined &&
      !user.permissions?.includes('demarches:publier')
    ) {
      throw new ForbiddenException(
        "La publication d'une mission dans l'espace client requiert la permission demarches:publier",
      );
    }
    if (dto.terrainId) await this.assertTerrain(dto.terrainId);
    await Promise.all([
      this.options.assertTypeVerification(dto.typeVerification),
      this.options.assertUrgence(dto.urgence),
      this.options.assertConclusionFaisabilite(dto.faisabiliteConclusion),
      this.options.assertDecision(dto.decision),
    ]);
    const responsableId =
      dto.responsableId === undefined
        ? undefined
        : await this.access.resolveResponsable(dto.responsableId, user);

    const mission = await this.prisma.missionVerification.update({
      where: { id },
      data: {
        ...(dto.terrainId !== undefined ? { terrainId: dto.terrainId } : {}),
        ...(dto.typeVerification !== undefined
          ? { typeVerification: dto.typeVerification }
          : {}),
        ...(dto.objectif !== undefined ? { objectif: dto.objectif } : {}),
        ...(dto.localisation !== undefined
          ? { localisation: dto.localisation }
          : {}),
        ...(dto.region !== undefined ? { region: dto.region } : {}),
        ...(dto.commune !== undefined ? { commune: dto.commune } : {}),
        ...(dto.latitude !== undefined ? { latitude: dto.latitude } : {}),
        ...(dto.longitude !== undefined ? { longitude: dto.longitude } : {}),
        ...(dto.piecesFournies !== undefined
          ? { piecesFournies: dto.piecesFournies }
          : {}),
        ...(dto.natureBien !== undefined ? { natureBien: dto.natureBien } : {}),
        ...(dto.departement !== undefined
          ? { departement: dto.departement }
          : {}),
        ...(dto.quartier !== undefined ? { quartier: dto.quartier } : {}),
        ...(dto.lot !== undefined ? { lot: dto.lot } : {}),
        ...(dto.parcelle !== undefined ? { parcelle: dto.parcelle } : {}),
        ...(dto.superficieAnnoncee !== undefined
          ? { superficieAnnoncee: dto.superficieAnnoncee }
          : {}),
        ...(dto.referenceFoncier !== undefined
          ? { referenceFoncier: dto.referenceFoncier }
          : {}),
        ...(dto.vendeurDeclare !== undefined
          ? { vendeurDeclare: dto.vendeurDeclare }
          : {}),
        ...(dto.dateVisitePrevue !== undefined
          ? {
              dateVisitePrevue: dto.dateVisitePrevue
                ? new Date(dto.dateVisitePrevue)
                : null,
            }
          : {}),
        ...(dto.heureVisite !== undefined
          ? { heureVisite: dto.heureVisite }
          : {}),
        ...(dto.lieuRdv !== undefined ? { lieuRdv: dto.lieuRdv } : {}),
        ...(dto.contactSite !== undefined
          ? { contactSite: dto.contactSite }
          : {}),
        ...(dto.dateDebutRecherche !== undefined
          ? {
              dateDebutRecherche: dto.dateDebutRecherche
                ? new Date(dto.dateDebutRecherche)
                : null,
            }
          : {}),
        ...(dto.dateRemiseRapport !== undefined
          ? {
              dateRemiseRapport: dto.dateRemiseRapport
                ? new Date(dto.dateRemiseRapport)
                : null,
            }
          : {}),
        ...(dto.urgence !== undefined ? { urgence: dto.urgence } : {}),
        ...(dto.budgetAnnonce !== undefined
          ? { budgetAnnonce: dto.budgetAnnonce }
          : {}),
        ...(dto.dateEcheance !== undefined
          ? {
              dateEcheance: dto.dateEcheance
                ? new Date(dto.dateEcheance)
                : null,
            }
          : {}),
        ...(responsableId !== undefined ? { responsableId } : {}),
        ...(dto.faisabiliteConclusion !== undefined
          ? { faisabiliteConclusion: dto.faisabiliteConclusion }
          : {}),
        ...(dto.faisabiliteNotes !== undefined
          ? { faisabiliteNotes: dto.faisabiliteNotes }
          : {}),
        ...(dto.montantDevis !== undefined
          ? { montantDevis: dto.montantDevis }
          : {}),
        ...(dto.fraisEtude !== undefined ? { fraisEtude: dto.fraisEtude } : {}),
        ...(dto.decision !== undefined ? { decision: dto.decision } : {}),
        ...(dto.conclusion !== undefined ? { conclusion: dto.conclusion } : {}),
        ...(dto.reserves !== undefined ? { reserves: dto.reserves } : {}),
        ...(dto.recommandation !== undefined
          ? { recommandation: dto.recommandation }
          : {}),
        ...(dto.visibleClient !== undefined
          ? { visibleClient: dto.visibleClient }
          : {}),
      },
      include: missionInclude,
    });
    // Le prix d'une mission déjà facturée change : l'écriture de la facture est refaite (l'ancienne contre-passée).
    if (dto.montantDevis !== undefined && mission.factureReference) {
      await this.prisma.$transaction((tx) =>
        deposerVersion(
          tx,
          {
            source: 'facture_mission',
            sourceId: id,
            date: new Date(),
            libelle: `Facture ${mission.factureReference} : prix modifié`,
            montant: mission.montantDevis ?? 0,
          },
          'emission',
          { siMontantChange: true },
        ),
      );
    }
    return this.avecLiens(mission);
  }

  /**
   * Changement d'étape. Les règles tenues par le métier : on reste dans le
   * parcours de sa famille de prestation, on ne rédige pas un rapport sans
   * avoir rien vérifié, et on ne clôture pas sans conclure — un dossier clos
   * sans conclusion n'a aucune valeur pour le client.
   */
  async transition(id: string, dto: TransitionMissionDto, user: DemarchesUser) {
    await this.access.ensureAccessible(id, user);
    await this.options.assertStatut(dto.statut);
    if (
      dto.statut === 'cloturee' &&
      !user.permissions?.includes('demarches:valider')
    ) {
      throw new ForbiddenException(
        'La clôture d’une mission relève de la validation (demarches:valider)',
      );
    }
    const mission = await this.prisma.missionVerification.findUnique({
      where: { id },
      select: {
        statut: true,
        typeVerification: true,
        decision: true,
        conclusion: true,
        _count: { select: { etapes: true } },
      },
    });
    if (!mission) throw new NotFoundException('Mission introuvable');

    // Un dépôt de mutation n'a pas d'étape « vérification physique », et une
    // vérification foncière n'a pas d'étape « dépôt ». On tolère l'étape
    // courante même hors parcours : un dossier saisi avant l'ouverture du
    // module aux autres prestations doit pouvoir continuer à avancer.
    const parcours = await this.options.parcoursDuType(
      mission.typeVerification,
    );
    if (!parcours.includes(dto.statut) && dto.statut !== mission.statut) {
      throw new BadRequestException(
        `L’étape « ${dto.statut} » n’appartient pas au parcours de ce type de prestation`,
      );
    }

    const famille = await this.options.familleDuType(mission.typeVerification);

    if (dto.statut === 'rapport' && mission._count.etapes === 0) {
      throw new BadRequestException(
        'Aucune vérification enregistrée : renseignez au moins une visite ou une administration consultée avant le rapport',
      );
    }
    if (dto.statut === 'cloturee') {
      // Une vérification se conclut par une décision motivée. Un dépôt ou un
      // plan n'a pas de verdict de conformité à rendre : ce qu'on lui demande,
      // c'est de dire ce qui a été obtenu ou livré.
      if (famille === 'verification' && !mission.decision) {
        throw new BadRequestException(
          'Indiquez la décision de MTM (favorable, défavorable ou à compléter) avant de clôturer la mission',
        );
      }
      if (famille !== 'verification' && !mission.conclusion?.trim()) {
        throw new BadRequestException(
          'Indiquez ce qui a été obtenu ou livré au client avant de clôturer le dossier',
        );
      }
    }
    if (dto.statut === 'abandonnee' && !dto.justification?.trim()) {
      throw new BadRequestException(
        'Une mission abandonnée doit porter son motif',
      );
    }

    const misAJour = await this.prisma.missionVerification.update({
      where: { id },
      data: {
        statut: dto.statut,
        ...(dto.statut === 'abandonnee' && dto.justification
          ? { conclusion: dto.justification.trim() }
          : {}),
      },
      include: missionInclude,
    });
    return this.avecLiens(misAJour);
  }

  /**
   * Une mission facturée ou réglée est passée en comptabilité : la supprimer effacerait, par cascade, des encaissements
   * comptabilisés et laisserait une facture numérotée sans mission. Elle s'abandonne alors (statut « abandonnée », avec
   * son motif) ; un règlement saisi par erreur se supprime seul, et son écriture est contre-passée.
   */
  async remove(id: string, user: DemarchesUser) {
    await this.access.ensureAccessible(id, user);
    await this.prisma.$transaction(async (tx) => {
      // Verrou sur la mission : un règlement ou une facture enregistrés pendant la vérification attendent la fin de la
      // suppression, au lieu de disparaître avec elle.
      await tx.$queryRaw`SELECT "id" FROM "missions_verification" WHERE "id" = ${id} FOR UPDATE`;
      const mission = await tx.missionVerification.findUnique({
        where: { id },
        select: {
          factureReference: true,
          _count: { select: { paiements: true } },
        },
      });
      if (!mission) throw new NotFoundException('Mission introuvable');
      const raison = raisonDeGarderLaMission({
        factureReference: mission.factureReference,
        reglements: mission._count.paiements,
      });
      if (raison) throw new ConflictException(raison);
      await tx.missionVerification.delete({ where: { id } });
    });
  }

  /**
   * Collaborateurs à qui confier une mission. Sans cette liste, la vue
   * « sans responsable » montrerait du travail que personne ne peut prendre
   * en charge depuis l'écran.
   */
  async getCollaborateurs() {
    const roles = await this.prisma.role.findMany({
      where: { name: { in: [...MISSION_ROLES] } },
      select: { id: true },
    });
    const roleIds = roles.map((role) => role.id);
    const utilisateurs = await this.prisma.user.findMany({
      where: { isActive: true, roles: { some: { roleId: { in: roleIds } } } },
      include: {
        roles: {
          where: { roleId: { in: roleIds } },
          include: { role: { select: { name: true } } },
        },
      },
      orderBy: { lastName: 'asc' },
    });
    return utilisateurs.map((utilisateur) => ({
      id: utilisateur.id,
      firstName: utilisateur.firstName,
      lastName: utilisateur.lastName,
      roles: utilisateur.roles.map((lien) => lien.role.name),
    }));
  }

  /**
   * Export CSV des missions (données de clients : permission dédiée,
   * justification obligatoire et trace dans le journal d'audit, comme pour
   * les prospects et les ventes). Le périmètre reste celui de l'utilisateur.
   */
  async exportCsv(user: DemarchesUser, justification: string): Promise<string> {
    const missions = await this.prisma.missionVerification.findMany({
      where: this.access.ownershipFilter(user),
      include: {
        prospect: { select: { nom: true, prenom: true, email: true } },
        terrain: { select: { referenceInterne: true } },
        responsable: { select: { firstName: true, lastName: true } },
        _count: { select: { etapes: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    const entete = [
      'reference',
      'client',
      'email_client',
      'type_verification',
      'etape',
      'urgence',
      'localisation',
      'commune',
      'terrain',
      'responsable',
      'constats',
      'montant_convenu',
      'montant_regle',
      'decision',
      'demandee_le',
      'echeance',
      'rapport_le',
    ];
    const lignes = missions.map((mission) => [
      mission.referenceInterne ?? '',
      [mission.prospect?.prenom, mission.prospect?.nom]
        .filter(Boolean)
        .join(' '),
      mission.prospect?.email ?? '',
      mission.typeVerification,
      mission.statut,
      mission.urgence,
      mission.localisation ?? '',
      mission.commune ?? '',
      mission.terrain?.referenceInterne ?? '',
      [mission.responsable?.firstName, mission.responsable?.lastName]
        .filter(Boolean)
        .join(' '),
      String(mission._count.etapes),
      mission.montantDevis === null ? '' : String(mission.montantDevis),
      mission.montantPaye === null ? '' : String(mission.montantPaye),
      mission.decision ?? '',
      mission.dateDemande.toISOString().slice(0, 10),
      mission.dateEcheance
        ? mission.dateEcheance.toISOString().slice(0, 10)
        : '',
      mission.dateRapport ? mission.dateRapport.toISOString().slice(0, 10) : '',
    ]);

    await this.prisma.auditLog.create({
      data: {
        userId: user.id,
        action: 'mission.exported',
        entityType: 'MissionVerification',
        justification,
        newValue: { lignes: lignes.length },
      },
    });

    return [entete, ...lignes]
      .map((ligne) =>
        ligne.map((cellule) => this.celluleCsv(cellule)).join(';'),
      )
      .join('\n');
  }

  /** Échappement CSV : séparateur point-virgule, guillemets doublés. */
  private celluleCsv(valeur: string): string {
    const besoinGuillemets = /[";\n\r]/.test(valeur);
    const echappee = valeur.split('"').join('""');
    return besoinGuillemets ? `"${echappee}"` : echappee;
  }

  /**
   * Indicateurs du service : ce qui tourne, ce qui traîne, et le chiffre
   * facturé. Périmètre de l'utilisateur, comme la liste.
   */
  async getStats(user: DemarchesUser) {
    const perimetre = this.access.ownershipFilter(user);
    const enCours: Prisma.MissionVerificationWhereInput = {
      ...perimetre,
      statut: { notIn: [...MISSION_STATUTS_TERMINES] },
    };

    const [parStatut, total, aPlanifier, enRetard, sansResponsable, montants] =
      await Promise.all([
        this.prisma.missionVerification.groupBy({
          by: ['statut'],
          where: perimetre,
          _count: { statut: true },
        }),
        this.prisma.missionVerification.count({ where: perimetre }),
        this.prisma.missionVerification.count({
          where: { ...perimetre, statut: 'demande' },
        }),
        this.prisma.missionVerification.count({
          where: { ...enCours, dateEcheance: { lt: new Date() } },
        }),
        this.prisma.missionVerification.count({
          where: { ...enCours, responsableId: null },
        }),
        this.prisma.missionVerification.aggregate({
          where: perimetre,
          _sum: { montantDevis: true, montantPaye: true },
        }),
      ]);

    const parEtape = parStatut.reduce<Record<string, number>>((acc, ligne) => {
      acc[ligne.statut] = ligne._count.statut;
      return acc;
    }, {});
    const compte = (statut: string) => parEtape[statut] ?? 0;
    const cloturees = compte('cloturee');
    const abandonnees = compte('abandonnee');
    const terminees = cloturees + abandonnees;

    return {
      total,
      aPlanifier,
      enCours: total - terminees,
      enRetard,
      sansResponsable,
      cloturees,
      abandonnees,
      montantDevis: Number(montants._sum.montantDevis ?? 0),
      montantEncaisse: Number(montants._sum.montantPaye ?? 0),
      // Part des missions menées à leur terme, hors abandons : c'est la
      // mesure de service, pas une mesure commerciale.
      tauxAboutissement:
        terminees > 0 ? Math.round((cloturees / terminees) * 100) : 0,
      parEtape,
    };
  }

  /**
   * La décision et la conclusion sont le jugement porté sur la mission — ce
   * que `demarches:valider` distingue de la simple saisie (`demarches:modifier`).
   * Sans ce garde-fou, un commercial pourrait se valider lui-même.
   */
  private assertValidationRights(
    dto: {
      decision?: string;
      conclusion?: string;
      reserves?: string;
      recommandation?: string;
    },
    user: DemarchesUser,
  ): void {
    const toucheDecision =
      dto.decision !== undefined ||
      dto.conclusion !== undefined ||
      dto.reserves !== undefined ||
      dto.recommandation !== undefined;
    if (toucheDecision && !user.permissions?.includes('demarches:valider')) {
      throw new ForbiddenException(
        'La décision et la conclusion de la mission relèvent de la validation (demarches:valider)',
      );
    }
  }

  private async assertTerrain(terrainId: string): Promise<void> {
    const terrain = await this.prisma.terrain.findUnique({
      where: { id: terrainId },
      select: { id: true },
    });
    if (!terrain) throw new BadRequestException('Bien introuvable');
  }
}

/**
 * Pourquoi une mission ne se supprime pas, ou null. Ses règlements et sa facture sont en comptabilité : les effacer
 * avec elle laisserait des écritures sans opération, et un trou dans la numérotation des factures.
 */
export function raisonDeGarderLaMission(mission: {
  factureReference: string | null;
  reglements: number;
}): string | null {
  const motifs: string[] = [];
  if (mission.factureReference)
    motifs.push(`une facture émise (${mission.factureReference})`);
  if (mission.reglements > 0)
    motifs.push(
      mission.reglements === 1
        ? 'un règlement'
        : `${mission.reglements} règlements`,
    );
  if (motifs.length === 0) return null;
  return `Cette mission porte ${motifs.join(' et ')}, déjà en comptabilité : elle s’abandonne (statut « abandonnée »), elle ne se supprime pas`;
}
