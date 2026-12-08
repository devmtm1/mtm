import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  PrismaService,
  type PrismaTransaction,
} from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { normaliserNumero } from './comptes.regles';
import type {
  CreerFournisseurDto,
  ListerTiersDto,
  ModifierFournisseurDto,
  ModifierTiersDto,
} from './dto/tiers.dto';
import type { CompteVise } from './referentiels.regles';
import {
  LIBELLES_MODE_REGLEMENT,
  LIBELLES_TYPE_TIERS,
  TYPES_TIERS,
  codeTiers,
  erreurCollectif,
  erreurDelai,
  erreurNinea,
  memeFournisseur,
  nomComplet,
  normaliserNinea,
  type ModeReglement,
  type TypeTiers,
} from './tiers.regles';

type Utilisateur = { id: string };

/** Ce qu'on sait d'un prestataire saisi ailleurs dans l'ERP (un intervenant de chantier). */
export interface PrestataireSaisi {
  nom: string;
  ninea?: string | null;
  telephone?: string | null;
  email?: string | null;
}
type Client = PrismaTransaction;

/** Le champ du compte tiers qui pointe vers la fiche de l'ERP, selon le type. */
const CHAMP_FICHE: Record<
  TypeTiers,
  'prospectId' | 'locataireId' | 'proprietaireId' | 'fournisseurId' | 'userId'
> = {
  client: 'prospectId',
  locataire: 'locataireId',
  proprietaire: 'proprietaireId',
  fournisseur: 'fournisseurId',
  salarie: 'userId',
};

const NOM = { select: { firstName: true, lastName: true } } as const;
const INCLUDE_TIERS = {
  compteCollectif: { select: { numero: true, intitule: true, statut: true } },
  proprietaire: {
    select: { id: true, firstName: true, lastName: true, matricule: true },
  },
  locataire: { select: { id: true, ...NOM.select } },
  prospect: {
    select: { id: true, nom: true, prenom: true, referenceInterne: true },
  },
  user: { select: { id: true, ...NOM.select } },
  fournisseur: true,
} as const;
type TiersComplet = Prisma.CompteTiersGetPayload<{
  include: typeof INCLUDE_TIERS;
}>;

/** Un salarié : un compte de l'ERP qui n'est pas un espace client. */
const WHERE_PERSONNEL: Prisma.UserWhereInput = {
  clientProspectId: null,
  clientProprietaireId: null,
  clientLocataireId: null,
  roles: { none: { role: { name: 'client' } } },
};

/**
 * Le plan tiers : un compte par client, locataire, propriétaire, fournisseur et salarié, avec un code stable. Le compte
 * se crée tout seul quand la fiche naît dans l'ERP ; « Créer les comptes manquants » rattrape les fiches plus anciennes.
 */
@Injectable()
export class TiersService {
  private readonly logger = new Logger(TiersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ---------------------------------------------------------------- création

  /**
   * Le code du compte tiers d'une fiche, créé s'il n'existe pas encore. Rejouer l'appel ne crée rien : une fiche n'a
   * qu'un compte.
   */
  async assurer(
    type: TypeTiers,
    ficheId: string,
    auteurId: string | null = null,
    client: Client = this.prisma,
  ): Promise<string> {
    const champ = CHAMP_FICHE[type];
    const ou = {
      [champ]: ficheId,
    } as unknown as Prisma.CompteTiersWhereUniqueInput;
    const existant = await client.compteTiers.findUnique({
      where: ou,
      select: { code: true },
    });
    if (existant) return existant.code;
    const nom = await this.nomDeLaFiche(type, ficheId, client);
    if (nom === null)
      throw new NotFoundException('Cette fiche n’existe pas dans l’ERP.');
    const numero = await this.prochainNumero(type, client);
    try {
      const cree = await client.compteTiers.create({
        data: {
          code: codeTiers(type, numero),
          type,
          intitule: nom || '(sans nom)',
          [champ]: ficheId,
          createdById: auteurId,
        },
        select: { code: true },
      });
      return cree.code;
    } catch (error) {
      // Deux créations simultanées pour la même fiche : la seconde reprend le compte de la première.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const deja = await client.compteTiers.findUnique({
          where: ou,
          select: { code: true },
        });
        if (deja) return deja.code;
      }
      throw error;
    }
  }

  /**
   * Comme `assurer`, mais sans jamais faire échouer l'opération de l'ERP qui l'appelle (création d'un locataire, d'un
   * dossier de vente…) : un échec est consigné, et « Créer les comptes manquants » le rattrapera.
   */
  async assurerSansBloquer(
    type: TypeTiers,
    ficheId: string,
    auteurId: string | null = null,
  ): Promise<void> {
    try {
      await this.assurer(type, ficheId, auteurId);
    } catch (error) {
      this.logger.warn(
        `Compte tiers ${type} non créé pour ${ficheId} : ${(error as Error).message}`,
      );
    }
  }

  /**
   * Crée les comptes des fiches qui n'en ont pas (propriétaires, locataires, clients ayant un dossier de vente ou une
   * mission, personnel), dans l'ordre de leur création, et remet à jour les noms qui ont changé.
   */
  async synchroniser(user: Utilisateur) {
    const [proprietaires, locataires, clients, salaries] = await Promise.all([
      this.prisma.proprietaire.findMany({
        where: { compteTiers: null },
        select: { id: true },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.locataire.findMany({
        where: { compteTiers: null },
        select: { id: true },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.prospect.findMany({
        where: {
          compteTiers: null,
          OR: [{ dossiers: { some: {} } }, { missions: { some: {} } }],
        },
        select: { id: true },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.user.findMany({
        where: { ...WHERE_PERSONNEL, compteTiers: null },
        select: { id: true },
        orderBy: { createdAt: 'asc' },
      }),
    ]);
    const crees: Record<TypeTiers, number> = {
      client: 0,
      locataire: 0,
      proprietaire: 0,
      fournisseur: 0,
      salarie: 0,
    };
    const lots: [TypeTiers, { id: string }[]][] = [
      ['proprietaire', proprietaires],
      ['locataire', locataires],
      ['client', clients],
      ['salarie', salaries],
    ];
    for (const [type, fiches] of lots) {
      for (const fiche of fiches) {
        await this.assurer(type, fiche.id, user.id);
        crees[type]++;
      }
    }

    // Les prestataires de chantier saisis avant le plan tiers : chacun rejoint sa fiche fournisseur.
    const prestataires = await this.prisma.intervenantChantier.findMany({
      where: { fournisseurId: null },
      select: { id: true, nom: true, telephone: true, email: true },
      orderBy: { createdAt: 'asc' },
    });
    for (const p of prestataires) {
      const r = await this.fournisseurPourPrestataire(p, user.id);
      await this.prisma.intervenantChantier.update({
        where: { id: p.id },
        data: { fournisseurId: r.fournisseurId },
      });
      if (r.cree) crees.fournisseur++;
    }

    // Les noms : la fiche a pu être renommée depuis la création du compte.
    const tous = await this.prisma.compteTiers.findMany({
      include: INCLUDE_TIERS,
    });
    let renommes = 0;
    for (const t of tous) {
      const nom = this.nomLie(t);
      if (nom && nom !== t.intitule) {
        await this.prisma.compteTiers.update({
          where: { id: t.id },
          data: { intitule: nom },
        });
        renommes++;
      }
    }
    const total = Object.values(crees).reduce((a, b) => a + b, 0);
    if (total > 0 || renommes > 0) {
      await this.audit.record({
        userId: user.id,
        action: 'comptabilite.tiers.synchronises',
        entityType: 'CompteTiers',
        newValue: { crees, renommes },
      });
    }
    return { crees, total, renommes };
  }

  // ---------------------------------------------------------------- consultation

  async lister(filtre: ListerTiersDto) {
    const q = filtre.q?.trim();
    const where: Prisma.CompteTiersWhereInput = {
      ...(filtre.type ? { type: filtre.type } : {}),
      ...(filtre.sommeil ? {} : { statut: 'actif' }),
      ...(q
        ? {
            OR: [
              { code: { startsWith: q.toUpperCase() } },
              { intitule: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const taille = filtre.taille ?? 50;
    const page = filtre.page ?? 1;
    const [total, tiers, parType, collectifs] = await Promise.all([
      this.prisma.compteTiers.count({ where }),
      this.prisma.compteTiers.findMany({
        where,
        include: INCLUDE_TIERS,
        orderBy: { code: 'asc' },
        skip: (page - 1) * taille,
        take: taille,
      }),
      this.prisma.compteTiers.groupBy({
        by: ['type'],
        where: filtre.sommeil ? {} : { statut: 'actif' },
        _count: { _all: true },
      }),
      this.collectifsParType(),
    ]);
    return {
      total,
      page,
      taille,
      parType: Object.fromEntries(
        TYPES_TIERS.map((t) => [
          t,
          parType.find((g) => g.type === t)?._count._all ?? 0,
        ]),
      ),
      elements: tiers.map((t) => this.vue(t, collectifs)),
    };
  }

  async detail(code: string) {
    const tiers = await this.prisma.compteTiers.findUnique({
      where: { code: code.toUpperCase() },
      include: INCLUDE_TIERS,
    });
    if (!tiers)
      throw new NotFoundException(`Le compte tiers ${code} n’existe pas.`);
    const collectifs = await this.collectifsParType();
    const vue = this.vue(tiers, collectifs);
    return {
      ...vue,
      /** Le compte collectif de son type, même s'il a le sien. */
      collectifDuType: collectifs.get(tiers.type) ?? null,
      fournisseur: tiers.fournisseur,
      creeLe: tiers.createdAt.toISOString(),
      modifieLe: tiers.updatedAt.toISOString(),
    };
  }

  // ---------------------------------------------------------------- modification

  async modifier(code: string, dto: ModifierTiersDto, user: Utilisateur) {
    const actuel = await this.prisma.compteTiers.findUnique({
      where: { code: code.toUpperCase() },
    });
    if (!actuel)
      throw new NotFoundException(`Le compte tiers ${code} n’existe pas.`);
    let compteCollectifNumero: string | null | undefined;
    if (dto.compteCollectifNumero !== undefined) {
      compteCollectifNumero = dto.compteCollectifNumero
        ? normaliserNumero(dto.compteCollectifNumero)
        : null;
      if (compteCollectifNumero) {
        const erreur = erreurCollectif(
          compteCollectifNumero,
          await this.compteVise(compteCollectifNumero),
        );
        if (erreur) throw new BadRequestException(erreur);
      }
    }
    const erreurD = erreurDelai(dto.delaiReglementJours);
    if (erreurD) throw new BadRequestException(erreurD);
    await this.prisma.compteTiers.update({
      where: { id: actuel.id },
      data: {
        compteCollectifNumero,
        delaiReglementJours: dto.delaiReglementJours,
        modeReglement: dto.modeReglement,
        statut: dto.statut,
      },
    });
    await this.audit.record({
      userId: user.id,
      action: 'comptabilite.tiers.updated',
      entityType: 'CompteTiers',
      entityId: actuel.code,
      oldValue: {
        compteCollectif: actuel.compteCollectifNumero,
        delaiReglementJours: actuel.delaiReglementJours,
        modeReglement: actuel.modeReglement,
        statut: actuel.statut,
      },
      newValue: { ...dto },
    });
    return this.detail(actuel.code);
  }

  /**
   * La fiche fournisseur d'un prestataire saisi ailleurs (un intervenant de chantier) : celle qui existe déjà, reconnue
   * par son NINEA ou son téléphone, sinon une nouvelle, avec son compte FRS. Ce qui manquait à la fiche trouvée (NINEA,
   * téléphone, e-mail) est complété ; le reste n'est pas touché. Un NINEA mal formé est refusé.
   */
  async fournisseurPourPrestataire(
    p: PrestataireSaisi,
    auteurId: string | null,
  ): Promise<{ fournisseurId: string; code: string; cree: boolean }> {
    const ninea = this.nineaValide(p.ninea);
    const telephone = p.telephone?.trim() || null;
    const email = p.email?.trim() || null;
    const cherche = { ninea, telephone };
    const connu = ninea
      ? await this.prisma.fournisseur.findFirst({ where: { ninea } })
      : null;
    const trouve =
      connu ??
      (telephone
        ? (
            await this.prisma.fournisseur.findMany({
              where: { telephone: { not: null } },
              orderBy: { createdAt: 'asc' },
            })
          ).find((f) => memeFournisseur(cherche, f))
        : undefined);
    if (trouve) {
      const complements = {
        ...(ninea && !trouve.ninea ? { ninea } : {}),
        ...(telephone && !trouve.telephone ? { telephone } : {}),
        ...(email && !trouve.email ? { email } : {}),
      };
      if (Object.keys(complements).length)
        await this.prisma.fournisseur.update({
          where: { id: trouve.id },
          data: complements,
        });
      const code = await this.assurer('fournisseur', trouve.id, auteurId);
      return { fournisseurId: trouve.id, code, cree: false };
    }
    const { fournisseurId, code } = await this.prisma.$transaction(
      async (tx) => {
        const f = await tx.fournisseur.create({
          data: {
            nom: p.nom.trim(),
            ninea,
            telephone,
            email,
            createdById: auteurId,
          },
        });
        return {
          fournisseurId: f.id,
          code: await this.assurer('fournisseur', f.id, auteurId, tx),
        };
      },
    );
    if (auteurId)
      await this.audit.record({
        userId: auteurId,
        action: 'comptabilite.fournisseur.created',
        entityType: 'Fournisseur',
        entityId: code,
        newValue: { code, nom: p.nom.trim(), ninea, source: 'chantier' },
      });
    return { fournisseurId, code, cree: true };
  }

  /** Un nouveau fournisseur, et son compte FRS, ensemble. */
  async creerFournisseur(dto: CreerFournisseurDto, user: Utilisateur) {
    const ninea = this.nineaValide(dto.ninea);
    await this.verifierNineaLibre(ninea);
    const erreurD = erreurDelai(dto.delaiReglementJours);
    if (erreurD) throw new BadRequestException(erreurD);
    const code = await this.prisma.$transaction(async (tx) => {
      const fournisseur = await tx.fournisseur.create({
        data: {
          nom: dto.nom.trim(),
          ninea,
          rccm: dto.rccm?.trim() || null,
          telephone: dto.telephone?.trim() || null,
          email: dto.email?.trim() || null,
          adresse: dto.adresse?.trim() || null,
          notes: dto.notes?.trim() || null,
          createdById: user.id,
        },
      });
      const cree = await this.assurer(
        'fournisseur',
        fournisseur.id,
        user.id,
        tx,
      );
      await tx.compteTiers.update({
        where: { code: cree },
        data: {
          delaiReglementJours: dto.delaiReglementJours ?? null,
          modeReglement: dto.modeReglement ?? null,
        },
      });
      return cree;
    });
    await this.audit.record({
      userId: user.id,
      action: 'comptabilite.fournisseur.created',
      entityType: 'Fournisseur',
      entityId: code,
      newValue: { code, nom: dto.nom.trim(), ninea },
    });
    return this.detail(code);
  }

  async modifierFournisseur(
    code: string,
    dto: ModifierFournisseurDto,
    user: Utilisateur,
  ) {
    const tiers = await this.prisma.compteTiers.findUnique({
      where: { code: code.toUpperCase() },
      include: { fournisseur: true },
    });
    if (!tiers?.fournisseur)
      throw new NotFoundException(`Le fournisseur ${code} n’existe pas.`);
    const ninea =
      dto.ninea !== undefined ? this.nineaValide(dto.ninea) : undefined;
    if (ninea) await this.verifierNineaLibre(ninea, tiers.fournisseur.id);
    const texte = (v: string | null | undefined) =>
      v === undefined ? undefined : v?.trim() || null;
    const nom = dto.nom?.trim();
    await this.prisma.$transaction([
      this.prisma.fournisseur.update({
        where: { id: tiers.fournisseur.id },
        data: {
          nom,
          ninea,
          rccm: texte(dto.rccm),
          telephone: texte(dto.telephone),
          email: texte(dto.email),
          adresse: texte(dto.adresse),
          notes: texte(dto.notes),
        },
      }),
      ...(nom
        ? [
            this.prisma.compteTiers.update({
              where: { id: tiers.id },
              data: { intitule: nom },
            }),
          ]
        : []),
    ]);
    await this.audit.record({
      userId: user.id,
      action: 'comptabilite.fournisseur.updated',
      entityType: 'Fournisseur',
      entityId: tiers.code,
      oldValue: { nom: tiers.fournisseur.nom, ninea: tiers.fournisseur.ninea },
      newValue: { ...dto },
    });
    return this.detail(tiers.code);
  }

  // ---------------------------------------------------------------- outils

  /** Le compte collectif réglé pour chaque type (écran « À rattacher »). */
  async collectifsParType(): Promise<
    Map<string, { numero: string; intitule: string; statut: string }>
  > {
    const lignes = await this.prisma.collectifTiers.findMany({
      include: {
        compte: { select: { numero: true, intitule: true, statut: true } },
      },
    });
    return new Map(lignes.map((l) => [l.type, l.compte]));
  }

  private async prochainNumero(type: TypeTiers, client: Client) {
    const lignes = await client.$queryRaw<{ dernier: number }[]>`
      INSERT INTO "compta_compteurs_tiers" ("type", "dernier", "updatedAt")
      VALUES (${type}, 1, now())
      ON CONFLICT ("type")
      DO UPDATE SET "dernier" = "compta_compteurs_tiers"."dernier" + 1, "updatedAt" = now()
      RETURNING "dernier"`;
    return Number(lignes[0].dernier);
  }

  private async nomDeLaFiche(
    type: TypeTiers,
    id: string,
    client: Client,
  ): Promise<string | null> {
    switch (type) {
      case 'proprietaire': {
        const f = await client.proprietaire.findUnique({
          where: { id },
          ...NOM,
        });
        return f ? nomComplet(f.firstName, f.lastName) : null;
      }
      case 'locataire': {
        const f = await client.locataire.findUnique({ where: { id }, ...NOM });
        return f ? nomComplet(f.firstName, f.lastName) : null;
      }
      case 'client': {
        const f = await client.prospect.findUnique({
          where: { id },
          select: { nom: true, prenom: true },
        });
        return f ? nomComplet(f.prenom, f.nom) : null;
      }
      case 'salarie': {
        const f = await client.user.findUnique({ where: { id }, ...NOM });
        return f ? nomComplet(f.firstName, f.lastName) : null;
      }
      case 'fournisseur': {
        const f = await client.fournisseur.findUnique({
          where: { id },
          select: { nom: true },
        });
        return f ? f.nom : null;
      }
    }
  }

  /** Le nom tel qu'il est aujourd'hui sur la fiche liée, ou null si la fiche a disparu. */
  private nomLie(t: TiersComplet): string | null {
    if (t.proprietaire)
      return nomComplet(t.proprietaire.firstName, t.proprietaire.lastName);
    if (t.locataire)
      return nomComplet(t.locataire.firstName, t.locataire.lastName);
    if (t.prospect) return nomComplet(t.prospect.prenom, t.prospect.nom);
    if (t.user) return nomComplet(t.user.firstName, t.user.lastName);
    if (t.fournisseur) return t.fournisseur.nom;
    return null;
  }

  /** Où ouvrir la fiche dans l'ERP. */
  private fiche(t: TiersComplet): {
    type: TypeTiers;
    id: string;
    reference: string | null;
  } | null {
    if (t.proprietaire)
      return {
        type: 'proprietaire',
        id: t.proprietaire.id,
        reference: t.proprietaire.matricule,
      };
    if (t.locataire)
      return { type: 'locataire', id: t.locataire.id, reference: null };
    if (t.prospect)
      return {
        type: 'client',
        id: t.prospect.id,
        reference: t.prospect.referenceInterne,
      };
    if (t.user) return { type: 'salarie', id: t.user.id, reference: null };
    if (t.fournisseur)
      return {
        type: 'fournisseur',
        id: t.fournisseur.id,
        reference: t.fournisseur.ninea,
      };
    return null;
  }

  private vue(
    t: TiersComplet,
    collectifs: Map<
      string,
      { numero: string; intitule: string; statut: string }
    >,
  ) {
    const collectifDuType = collectifs.get(t.type) ?? null;
    return {
      id: t.id,
      code: t.code,
      type: t.type,
      libelleType: LIBELLES_TYPE_TIERS[t.type as TypeTiers] ?? t.type,
      intitule: this.nomLie(t) || t.intitule,
      /** Le compte où passeront ses écritures : le sien, sinon celui de son type. */
      collectif: t.compteCollectif ?? collectifDuType,
      collectifPropre: t.compteCollectif !== null,
      delaiReglementJours: t.delaiReglementJours,
      modeReglement: t.modeReglement,
      libelleModeReglement: t.modeReglement
        ? (LIBELLES_MODE_REGLEMENT[t.modeReglement as ModeReglement] ??
          t.modeReglement)
        : null,
      fiche: this.fiche(t),
      statut: t.statut,
    };
  }

  private async compteVise(numero: string): Promise<CompteVise | null> {
    const [compte, sousComptes] = await Promise.all([
      this.prisma.compteGeneral.findUnique({
        where: { numero },
        select: { numero: true, classe: true, statut: true },
      }),
      this.prisma.compteGeneral.count({
        where: { numero: { startsWith: numero, not: numero } },
      }),
    ]);
    return compte ? { ...compte, aDesSousComptes: sousComptes > 0 } : null;
  }

  /** Un NINEA désigne une seule entreprise : deux fiches fournisseur ne peuvent pas le partager. */
  private async verifierNineaLibre(ninea: string | null, saufId?: string) {
    if (!ninea) return;
    const deja = await this.prisma.fournisseur.findFirst({
      where: { ninea, ...(saufId ? { id: { not: saufId } } : {}) },
      select: { nom: true, compteTiers: { select: { code: true } } },
    });
    if (deja)
      throw new ConflictException(
        `Le NINEA ${ninea} est déjà celui de ${deja.nom}${deja.compteTiers ? ` (${deja.compteTiers.code})` : ''}.`,
      );
  }

  private nineaValide(brut: string | null | undefined): string | null {
    if (!brut) return null;
    const ninea = normaliserNinea(brut);
    const erreur = erreurNinea(ninea);
    if (erreur) throw new BadRequestException(erreur);
    return ninea || null;
  }
}
