import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  PrismaService,
  type PrismaTransaction,
} from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import {
  CATEGORIES_DEPENSES_DEFAUT,
  CATEGORIES_RECETTES_DEFAUT,
} from '../finances/operations.service';
import { SettingsService } from '../settings/settings.service';
import {
  JOURNAUX_USUELS,
  LIBELLES_ACTIVITE,
  LIBELLES_TYPE_JOURNAL,
  LIBELLES_TYPE_TAXE,
  PROPOSITIONS_CATEGORIES,
  PROPOSITIONS_TRESORERIE,
  SECTIONS_USUELLES,
  erreurArticle,
  erreurCode,
  erreurJournal,
  erreurRattachementCategorie,
  erreurRattachementTresorerie,
  erreurTaxe,
  normaliserCode,
  proposerCodeJournal,
  type Activite,
  type CompteVise,
  type SensCategorie,
  type TypeJournal,
  type TypeTaxe,
} from './referentiels.regles';
import { normaliserNumero } from './comptes.regles';
import {
  LIBELLES_TYPE_TIERS,
  PROPOSITIONS_COLLECTIFS,
  TYPES_TIERS,
  erreurCollectif,
  type TypeTiers,
} from './tiers.regles';
import type {
  CreerArticleDto,
  CreerJournalDto,
  CreerSectionDto,
  CreerTaxeDto,
  ModifierArticleDto,
  ModifierJournalDto,
  ModifierSectionDto,
  ModifierTaxeDto,
  RattacherCategorieDto,
} from './dto/referentiels.dto';

type Utilisateur = { id: string };
type Client = PrismaTransaction;

const COMPTE = { select: { numero: true, intitule: true, statut: true } };
const INCLUDE_JOURNAL = {
  compte: COMPTE,
  compteTresorerie: { select: { id: true, code: true, nom: true } },
} as const;
const INCLUDE_TAXE = {
  compte: COMPTE,
  _count: { select: { articles: true } },
} as const;
const INCLUDE_ARTICLE = {
  compte: COMPTE,
  taxe: { select: { id: true, code: true, taux: true } },
  section: { select: { id: true, code: true, intitule: true } },
} as const;

/** Un compte du plan, tel qu'il s'affiche à côté d'un journal, d'une taxe ou d'un rattachement. */
export interface CompteLie {
  numero: string;
  intitule: string;
  statut: string;
}

/** Où en est un rattachement : fait, à faire, ou fait sur un compte endormi depuis. */
export type EtatRattachement = 'ok' | 'a_rattacher' | 'compte_en_sommeil';

const CLES_CATEGORIES: Record<
  SensCategorie,
  { cle: string; defaut: readonly string[] }
> = {
  depense: {
    cle: 'finances.categoriesDepenses',
    defaut: CATEGORIES_DEPENSES_DEFAUT,
  },
  recette: {
    cle: 'finances.categoriesRecettes',
    defaut: CATEGORIES_RECETTES_DEFAUT,
  },
};

/** « loyer_bureaux » → « Loyer bureaux », comme dans le module Finances. */
function libelleCategorie(code: string): string {
  const texte = code.replace(/_/g, ' ');
  return texte.charAt(0).toUpperCase() + texte.slice(1);
}

function etatDe(compte: CompteLie | null): EtatRattachement {
  if (!compte) return 'a_rattacher';
  return compte.statut === 'actif' ? 'ok' : 'compte_en_sommeil';
}

/**
 * Les référentiels qui pilotent la saisie, comme les structures de Sage 100 : journaux (avec leurs compteurs de pièces),
 * codes taxes, sections analytiques, articles facturés, et le rattachement au plan comptable des comptes de trésorerie
 * et des catégories de Finances. Rien ne se supprime : un élément qui ne sert plus se met en sommeil.
 */
@Injectable()
export class ReferentielsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
  ) {}

  // ---------------------------------------------------------------- journaux

  async journaux() {
    const journaux = await this.prisma.journalComptable.findMany({
      include: INCLUDE_JOURNAL,
      orderBy: { code: 'asc' },
    });
    return journaux.map((j) => this.vueJournal(j));
  }

  async creerJournal(dto: CreerJournalDto, user: Utilisateur) {
    const code = this.codeValide(dto.code);
    const compteNumero = dto.compteNumero
      ? normaliserNumero(dto.compteNumero)
      : null;
    this.verifier(
      erreurJournal(
        dto.type,
        compteNumero,
        compteNumero ? await this.compteVise(compteNumero) : null,
      ),
    );
    const journal = await this.unique(`Le journal ${code} existe déjà.`, () =>
      this.prisma.journalComptable.create({
        data: {
          code,
          intitule: dto.intitule.trim(),
          type: dto.type,
          compteNumero,
          createdById: user.id,
        },
        include: INCLUDE_JOURNAL,
      }),
    );
    await this.tracer(
      user,
      'comptabilite.journal.created',
      'JournalComptable',
      code,
      {
        code,
        intitule: journal.intitule,
        type: journal.type,
        compte: compteNumero,
      },
    );
    return this.vueJournal(journal);
  }

  async modifierJournal(
    id: string,
    dto: ModifierJournalDto,
    user: Utilisateur,
  ) {
    const actuel = await this.prisma.journalComptable.findUnique({
      where: { id },
    });
    if (!actuel) throw new NotFoundException('Ce journal n’existe pas.');
    const compteNumero =
      dto.compteNumero !== undefined
        ? normaliserNumero(dto.compteNumero)
        : actuel.compteNumero;
    if (dto.compteNumero !== undefined) {
      this.verifier(
        erreurJournal(
          actuel.type as TypeJournal,
          compteNumero,
          compteNumero ? await this.compteVise(compteNumero) : null,
        ),
      );
    }
    const journal = await this.prisma.$transaction(async (tx) => {
      const modifie = await tx.journalComptable.update({
        where: { id },
        data: {
          intitule: dto.intitule?.trim(),
          compteNumero:
            dto.compteNumero !== undefined ? compteNumero : undefined,
          statut: dto.statut,
        },
        include: INCLUDE_JOURNAL,
      });
      // Le journal d'un compte de trésorerie et ce compte suivent le même compte de classe 5.
      if (
        actuel.compteTresorerieId &&
        compteNumero &&
        compteNumero !== actuel.compteNumero
      ) {
        await this.unique(
          `Le compte ${compteNumero} suit déjà un autre compte de trésorerie.`,
          () =>
            tx.compteTresorerie.update({
              where: { id: actuel.compteTresorerieId! },
              data: { compteGeneralNumero: compteNumero },
            }),
        );
      }
      return modifie;
    });
    await this.tracer(
      user,
      'comptabilite.journal.updated',
      'JournalComptable',
      actuel.code,
      { intitule: dto.intitule, compte: dto.compteNumero, statut: dto.statut },
    );
    return this.vueJournal(journal);
  }

  /** Crée les journaux usuels qui manquent (VT, HA, GL, OD, AN) ; ne touche à aucun journal existant. */
  async creerJournauxUsuels(user: Utilisateur) {
    const resultat = await this.prisma.journalComptable.createMany({
      data: JOURNAUX_USUELS.map((j) => ({ ...j, createdById: user.id })),
      skipDuplicates: true,
    });
    if (resultat.count > 0) {
      await this.tracer(
        user,
        'comptabilite.journaux.usuels',
        'JournalComptable',
        null,
        {
          crees: resultat.count,
        },
      );
    }
    return { crees: resultat.count };
  }

  /**
   * Le prochain numéro de pièce d'un journal pour un exercice : 1, 2, 3… sans trou. Le compteur s'incrémente dans la
   * base en une seule instruction, si bien que deux validations simultanées reçoivent deux numéros différents. À
   * appeler dans la transaction qui valide la pièce : si elle échoue, le numéro n'est pas consommé.
   */
  async prochainNumero(
    journalId: string,
    exerciceId: string,
    client: Client = this.prisma,
  ): Promise<number> {
    const lignes = await client.$queryRaw<{ dernier: number }[]>`
      INSERT INTO "compta_compteurs_journaux" ("journalId", "exerciceId", "dernier", "updatedAt")
      VALUES (${journalId}, ${exerciceId}, 1, now())
      ON CONFLICT ("journalId", "exerciceId")
      DO UPDATE SET "dernier" = "compta_compteurs_journaux"."dernier" + 1, "updatedAt" = now()
      RETURNING "dernier"`;
    return Number(lignes[0].dernier);
  }

  // ---------------------------------------------------------------- taxes

  async taxes() {
    const taxes = await this.prisma.codeTaxe.findMany({
      include: INCLUDE_TAXE,
      orderBy: { code: 'asc' },
    });
    return taxes.map((t) => this.vueTaxe(t));
  }

  async creerTaxe(dto: CreerTaxeDto, user: Utilisateur) {
    const code = this.codeValide(dto.code, 10);
    const compteNumero = normaliserNumero(dto.compteNumero);
    this.verifier(
      erreurTaxe(dto.taux, compteNumero, await this.compteVise(compteNumero)),
    );
    const taxe = await this.unique(`Le code taxe ${code} existe déjà.`, () =>
      this.prisma.codeTaxe.create({
        data: {
          code,
          intitule: dto.intitule.trim(),
          type: dto.type,
          taux: new Prisma.Decimal(dto.taux),
          compteNumero,
          createdById: user.id,
        },
        include: INCLUDE_TAXE,
      }),
    );
    await this.tracer(user, 'comptabilite.taxe.created', 'CodeTaxe', code, {
      code,
      type: dto.type,
      taux: dto.taux,
      compte: compteNumero,
    });
    return this.vueTaxe(taxe);
  }

  async modifierTaxe(id: string, dto: ModifierTaxeDto, user: Utilisateur) {
    const actuel = await this.prisma.codeTaxe.findUnique({ where: { id } });
    if (!actuel) throw new NotFoundException('Ce code taxe n’existe pas.');
    const compteNumero =
      dto.compteNumero !== undefined
        ? normaliserNumero(dto.compteNumero)
        : actuel.compteNumero;
    if (dto.compteNumero !== undefined || dto.taux !== undefined) {
      this.verifier(
        erreurTaxe(
          dto.taux ?? Number(actuel.taux),
          compteNumero,
          await this.compteVise(compteNumero),
        ),
      );
    }
    const taxe = await this.prisma.codeTaxe.update({
      where: { id },
      data: {
        intitule: dto.intitule?.trim(),
        taux: dto.taux !== undefined ? new Prisma.Decimal(dto.taux) : undefined,
        compteNumero: dto.compteNumero !== undefined ? compteNumero : undefined,
        statut: dto.statut,
      },
      include: INCLUDE_TAXE,
    });
    await this.tracer(
      user,
      'comptabilite.taxe.updated',
      'CodeTaxe',
      actuel.code,
      {
        avant: { taux: Number(actuel.taux), compte: actuel.compteNumero },
        intitule: dto.intitule,
        taux: dto.taux,
        compte: dto.compteNumero,
        statut: dto.statut,
      },
    );
    return this.vueTaxe(taxe);
  }

  // ---------------------------------------------------------------- sections

  async sections() {
    const sections = await this.prisma.sectionAnalytique.findMany({
      orderBy: { code: 'asc' },
    });
    return sections.map((s) => this.vueSection(s));
  }

  async creerSection(dto: CreerSectionDto, user: Utilisateur) {
    const code = this.codeValide(dto.code);
    const section = await this.unique(`La section ${code} existe déjà.`, () =>
      this.prisma.sectionAnalytique.create({
        data: {
          code,
          intitule: dto.intitule.trim(),
          activite: dto.activite ?? null,
          createdById: user.id,
        },
      }),
    );
    await this.tracer(
      user,
      'comptabilite.section.created',
      'SectionAnalytique',
      code,
      {
        code,
        intitule: section.intitule,
        activite: section.activite,
      },
    );
    return this.vueSection(section);
  }

  async modifierSection(
    id: string,
    dto: ModifierSectionDto,
    user: Utilisateur,
  ) {
    const actuel = await this.prisma.sectionAnalytique.findUnique({
      where: { id },
    });
    if (!actuel) throw new NotFoundException('Cette section n’existe pas.');
    const section = await this.prisma.sectionAnalytique.update({
      where: { id },
      data: {
        intitule: dto.intitule?.trim(),
        activite: dto.activite,
        statut: dto.statut,
      },
    });
    await this.tracer(
      user,
      'comptabilite.section.updated',
      'SectionAnalytique',
      actuel.code,
      { intitule: dto.intitule, activite: dto.activite, statut: dto.statut },
    );
    return this.vueSection(section);
  }

  /** Crée les sections usuelles qui manquent (une par activité de MTM, plus la structure). */
  async creerSectionsUsuelles(user: Utilisateur) {
    const resultat = await this.prisma.sectionAnalytique.createMany({
      data: SECTIONS_USUELLES.map((s) => ({ ...s, createdById: user.id })),
      skipDuplicates: true,
    });
    if (resultat.count > 0) {
      await this.tracer(
        user,
        'comptabilite.sections.usuelles',
        'SectionAnalytique',
        null,
        {
          crees: resultat.count,
        },
      );
    }
    return { crees: resultat.count };
  }

  // ---------------------------------------------------------------- articles

  async articles() {
    const articles = await this.prisma.articleComptable.findMany({
      include: INCLUDE_ARTICLE,
      orderBy: { code: 'asc' },
    });
    return articles.map((a) => this.vueArticle(a));
  }

  async creerArticle(dto: CreerArticleDto, user: Utilisateur) {
    const code = this.codeValide(dto.code, 10);
    const compteNumero = normaliserNumero(dto.compteNumero);
    this.verifier(
      erreurArticle(
        compteNumero,
        await this.compteVise(compteNumero),
        await this.typeDeTaxe(dto.taxeId),
      ),
    );
    await this.sectionExiste(dto.sectionId);
    const article = await this.unique(`L’article ${code} existe déjà.`, () =>
      this.prisma.articleComptable.create({
        data: {
          code,
          intitule: dto.intitule.trim(),
          compteNumero,
          taxeId: dto.taxeId ?? null,
          sectionId: dto.sectionId ?? null,
          createdById: user.id,
        },
        include: INCLUDE_ARTICLE,
      }),
    );
    await this.tracer(
      user,
      'comptabilite.article.created',
      'ArticleComptable',
      code,
      {
        code,
        intitule: article.intitule,
        compte: compteNumero,
        taxe: article.taxe?.code ?? null,
        section: article.section?.code ?? null,
      },
    );
    return this.vueArticle(article);
  }

  async modifierArticle(
    id: string,
    dto: ModifierArticleDto,
    user: Utilisateur,
  ) {
    const actuel = await this.prisma.articleComptable.findUnique({
      where: { id },
    });
    if (!actuel) throw new NotFoundException('Cet article n’existe pas.');
    const compteNumero =
      dto.compteNumero !== undefined
        ? normaliserNumero(dto.compteNumero)
        : actuel.compteNumero;
    const taxeId = dto.taxeId !== undefined ? dto.taxeId : actuel.taxeId;
    if (dto.compteNumero !== undefined || dto.taxeId !== undefined) {
      this.verifier(
        erreurArticle(
          compteNumero,
          await this.compteVise(compteNumero),
          await this.typeDeTaxe(taxeId),
        ),
      );
    }
    await this.sectionExiste(dto.sectionId);
    const article = await this.prisma.articleComptable.update({
      where: { id },
      data: {
        intitule: dto.intitule?.trim(),
        compteNumero: dto.compteNumero !== undefined ? compteNumero : undefined,
        taxeId: dto.taxeId,
        sectionId: dto.sectionId,
        statut: dto.statut,
      },
      include: INCLUDE_ARTICLE,
    });
    await this.tracer(
      user,
      'comptabilite.article.updated',
      'ArticleComptable',
      actuel.code,
      {
        intitule: dto.intitule,
        compte: dto.compteNumero,
        taxe: dto.taxeId,
        section: dto.sectionId,
        statut: dto.statut,
      },
    );
    return this.vueArticle(article);
  }

  // ---------------------------------------------------------------- rattachements

  /**
   * Chaque compte de trésorerie de l'ERP et chaque catégorie de Finances, avec son compte comptable, ou ce qu'il manque.
   * L'écran « À rattacher » s'appuie dessus : tant qu'il reste quelque chose, les opérations correspondantes ne
   * pourront pas être comptabilisées toutes seules.
   */
  async rattachements() {
    const [
      tresorerie,
      categoriesListees,
      rattachements,
      comptesProposes,
      collectifs,
    ] = await Promise.all([
      this.prisma.compteTresorerie.findMany({
        include: {
          compteGeneral: COMPTE,
          journal: { select: { id: true, code: true, statut: true } },
        },
        orderBy: { code: 'asc' },
      }),
      this.categoriesDeFinances(),
      this.prisma.rattachementCategorie.findMany({
        include: {
          compte: COMPTE,
          section: { select: { id: true, code: true, intitule: true } },
        },
      }),
      this.comptesProposes(),
      this.prisma.collectifTiers.findMany({ include: { compte: COMPTE } }),
    ]);

    const pris = new Set(
      tresorerie.map((t) => t.compteGeneralNumero).filter(Boolean),
    );
    const lignesTresorerie = tresorerie.map((t) => {
      const compte = t.compteGeneral;
      const propose = comptesProposes.get(
        PROPOSITIONS_TRESORERIE[t.type] ?? '',
      );
      return {
        id: t.id,
        code: t.code,
        nom: t.nom,
        type: t.type,
        modes: t.modes,
        actif: t.actif,
        compte,
        journal: t.journal,
        etat: etatDe(compte),
        proposition:
          !compte && propose && !pris.has(propose.numero) ? propose : null,
      };
    });

    const parCle = new Map(
      rattachements.map((r) => [`${r.sens}:${r.categorie}`, r]),
    );
    const lignesCategories = categoriesListees.map(({ sens, categorie }) => {
      const r = parCle.get(`${sens}:${categorie}`);
      const compte = r?.compte ?? null;
      const propose = comptesProposes.get(
        PROPOSITIONS_CATEGORIES[sens][categorie] ?? '',
      );
      return {
        sens,
        categorie,
        libelle: libelleCategorie(categorie),
        compte,
        section: r?.section ?? null,
        etat: etatDe(compte),
        proposition: !compte && propose ? propose : null,
      };
    });

    const parType = new Map(collectifs.map((c) => [c.type, c.compte]));
    const lignesCollectifs = TYPES_TIERS.map((type) => {
      const compte = parType.get(type) ?? null;
      const propose = comptesProposes.get(PROPOSITIONS_COLLECTIFS[type]);
      return {
        type,
        libelle: LIBELLES_TYPE_TIERS[type],
        compte,
        etat: etatDe(compte),
        proposition: !compte && propose ? propose : null,
      };
    });

    const aRattacher =
      lignesTresorerie.filter((l) => l.actif && l.etat !== 'ok').length +
      lignesCategories.filter((l) => l.etat !== 'ok').length +
      lignesCollectifs.filter((l) => l.etat !== 'ok').length;
    return {
      tresorerie: lignesTresorerie,
      categories: lignesCategories,
      collectifs: lignesCollectifs,
      aRattacher,
    };
  }

  /**
   * Rattache un compte de trésorerie de l'ERP à son compte de classe 5, et crée son journal s'il n'en a pas (code
   * proposé : BQ1, CA1, MM1…). Un compte comptable ne suit qu'un seul compte de trésorerie.
   */
  async rattacherTresorerie(id: string, numero: string, user: Utilisateur) {
    const compteNumero = normaliserNumero(numero);
    const tresorerie = await this.prisma.compteTresorerie.findUnique({
      where: { id },
      include: { journal: true },
    });
    if (!tresorerie)
      throw new NotFoundException('Ce compte de trésorerie n’existe pas.');
    this.verifier(
      erreurRattachementTresorerie(
        compteNumero,
        await this.compteVise(compteNumero),
      ),
    );
    const autre = await this.prisma.compteTresorerie.findFirst({
      where: { compteGeneralNumero: compteNumero, id: { not: id } },
      select: { nom: true },
    });
    if (autre) {
      throw new ConflictException(
        `Le compte ${compteNumero} suit déjà « ${autre.nom} » : créez un sous-compte pour chaque banque ou portefeuille.`,
      );
    }

    const journal = await this.prisma.$transaction(async (tx) => {
      await tx.compteTresorerie.update({
        where: { id },
        data: { compteGeneralNumero: compteNumero },
      });
      if (tresorerie.journal) {
        return tx.journalComptable.update({
          where: { id: tresorerie.journal.id },
          data: { compteNumero },
        });
      }
      const codes = await tx.journalComptable.findMany({
        select: { code: true },
      });
      return tx.journalComptable.create({
        data: {
          code: proposerCodeJournal(
            tresorerie.type,
            new Set(codes.map((c) => c.code)),
          ),
          intitule: tresorerie.nom,
          type: 'tresorerie',
          compteNumero,
          compteTresorerieId: id,
          createdById: user.id,
        },
      });
    });
    await this.tracer(
      user,
      'comptabilite.tresorerie.rattachee',
      'CompteTresorerie',
      id,
      {
        tresorerie: tresorerie.code,
        avant: tresorerie.compteGeneralNumero,
        compte: compteNumero,
        journal: journal.code,
        journalCree: !tresorerie.journal,
      },
    );
    return this.rattachements();
  }

  /** Règle le compte collectif d'un type de tiers (4111 pour les clients, 4731 pour les propriétaires…). */
  async rattacherCollectif(type: TypeTiers, numero: string, user: Utilisateur) {
    const compteNumero = normaliserNumero(numero);
    this.verifier(
      erreurCollectif(compteNumero, await this.compteVise(compteNumero)),
    );
    const avant = await this.prisma.collectifTiers.findUnique({
      where: { type },
    });
    await this.prisma.collectifTiers.upsert({
      where: { type },
      create: { type, compteNumero, modifieParId: user.id },
      update: { compteNumero, modifieParId: user.id },
    });
    await this.tracer(
      user,
      'comptabilite.collectif.rattache',
      'CollectifTiers',
      type,
      { avant: avant?.compteNumero ?? null, compte: compteNumero },
    );
    return this.rattachements();
  }

  /** Rattache une catégorie de Finances à son compte (classe 6 pour une dépense, 7 pour une recette). */
  async rattacherCategorie(dto: RattacherCategorieDto, user: Utilisateur) {
    const compteNumero = normaliserNumero(dto.compteNumero);
    const categories = await this.categoriesDeFinances();
    if (
      !categories.some(
        (c) => c.sens === dto.sens && c.categorie === dto.categorie,
      )
    ) {
      throw new BadRequestException(
        `La catégorie « ${dto.categorie} » n’existe pas dans Finances.`,
      );
    }
    this.verifier(
      erreurRattachementCategorie(
        dto.sens,
        compteNumero,
        await this.compteVise(compteNumero),
      ),
    );
    await this.sectionExiste(dto.sectionId);
    const avant = await this.prisma.rattachementCategorie.findUnique({
      where: { sens_categorie: { sens: dto.sens, categorie: dto.categorie } },
    });
    await this.prisma.rattachementCategorie.upsert({
      where: { sens_categorie: { sens: dto.sens, categorie: dto.categorie } },
      create: {
        sens: dto.sens,
        categorie: dto.categorie,
        compteNumero,
        sectionId: dto.sectionId ?? null,
        modifieParId: user.id,
      },
      update: {
        compteNumero,
        sectionId: dto.sectionId === undefined ? undefined : dto.sectionId,
        modifieParId: user.id,
      },
    });
    await this.tracer(
      user,
      'comptabilite.categorie.rattachee',
      'RattachementCategorie',
      `${dto.sens}:${dto.categorie}`,
      {
        avant: avant?.compteNumero ?? null,
        compte: compteNumero,
        section: dto.sectionId ?? null,
      },
    );
    return this.rattachements();
  }

  // ---------------------------------------------------------------- outils

  /** Le compte tel que les règles le contrôlent, ou null s'il n'existe pas. */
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

  /** Les comptes proposés par défaut qui existent dans le plan, sont de détail et actifs. */
  private async comptesProposes(): Promise<Map<string, CompteLie>> {
    const numeros = [
      ...Object.values(PROPOSITIONS_TRESORERIE),
      ...Object.values(PROPOSITIONS_CATEGORIES.depense),
      ...Object.values(PROPOSITIONS_CATEGORIES.recette),
      ...Object.values(PROPOSITIONS_COLLECTIFS),
    ];
    const [comptes, sousComptes] = await Promise.all([
      this.prisma.compteGeneral.findMany({
        where: { numero: { in: numeros }, statut: 'actif' },
        select: { numero: true, intitule: true, statut: true },
      }),
      this.prisma.compteGeneral.findMany({
        where: {
          OR: numeros.map((n) => ({ numero: { startsWith: n, not: n } })),
        },
        select: { numero: true },
      }),
    ]);
    const totaux = new Set(
      numeros.filter((n) =>
        sousComptes.some((s) => s.numero.startsWith(n) && s.numero !== n),
      ),
    );
    return new Map(
      comptes.filter((c) => !totaux.has(c.numero)).map((c) => [c.numero, c]),
    );
  }

  private async categoriesDeFinances(): Promise<
    { sens: SensCategorie; categorie: string }[]
  > {
    const listes = await Promise.all(
      (['depense', 'recette'] as const).map(async (sens) => {
        const { cle, defaut } = CLES_CATEGORIES[sens];
        const categories = await this.settings.getStringList(cle, defaut);
        return categories.map((categorie) => ({ sens, categorie }));
      }),
    );
    return listes.flat();
  }

  private async typeDeTaxe(
    taxeId: string | null | undefined,
  ): Promise<string | null> {
    if (!taxeId) return null;
    const taxe = await this.prisma.codeTaxe.findUnique({
      where: { id: taxeId },
      select: { type: true },
    });
    if (!taxe) throw new BadRequestException('Ce code taxe n’existe pas.');
    return taxe.type;
  }

  private async sectionExiste(sectionId: string | null | undefined) {
    if (!sectionId) return;
    const section = await this.prisma.sectionAnalytique.count({
      where: { id: sectionId },
    });
    if (!section) throw new BadRequestException('Cette section n’existe pas.');
  }

  private codeValide(brut: string, longueurMax = 6): string {
    const code = normaliserCode(brut);
    const erreur = erreurCode(code, longueurMax);
    if (erreur) throw new BadRequestException(erreur);
    return code;
  }

  private verifier(erreur: string | null) {
    if (erreur) throw new BadRequestException(erreur);
  }

  /** Une violation d'unicité devient un message clair. */
  private async unique<T>(
    message: string,
    action: () => Promise<T>,
  ): Promise<T> {
    try {
      return await action();
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(message);
      }
      throw error;
    }
  }

  private tracer(
    user: Utilisateur,
    action: string,
    entityType: string,
    entityId: string | null,
    newValue: Record<string, unknown>,
  ) {
    return this.audit.record({
      userId: user.id,
      action,
      entityType,
      entityId: entityId ?? undefined,
      newValue,
    });
  }

  private vueJournal(
    j: Prisma.JournalComptableGetPayload<{ include: typeof INCLUDE_JOURNAL }>,
  ) {
    return {
      id: j.id,
      code: j.code,
      intitule: j.intitule,
      type: j.type,
      libelleType: LIBELLES_TYPE_JOURNAL[j.type as TypeJournal] ?? j.type,
      compte: j.compte,
      compteTresorerie: j.compteTresorerie,
      statut: j.statut,
    };
  }

  private vueTaxe(
    t: Prisma.CodeTaxeGetPayload<{ include: typeof INCLUDE_TAXE }>,
  ) {
    return {
      id: t.id,
      code: t.code,
      intitule: t.intitule,
      type: t.type,
      libelleType: LIBELLES_TYPE_TAXE[t.type as TypeTaxe] ?? t.type,
      taux: Number(t.taux),
      compte: t.compte,
      articles: t._count.articles,
      statut: t.statut,
    };
  }

  private vueSection(s: {
    id: string;
    code: string;
    intitule: string;
    activite: string | null;
    statut: string;
  }) {
    return {
      id: s.id,
      code: s.code,
      intitule: s.intitule,
      activite: s.activite,
      libelleActivite: s.activite
        ? (LIBELLES_ACTIVITE[s.activite as Activite] ?? s.activite)
        : null,
      statut: s.statut,
    };
  }

  private vueArticle(
    a: Prisma.ArticleComptableGetPayload<{ include: typeof INCLUDE_ARTICLE }>,
  ) {
    return {
      id: a.id,
      code: a.code,
      intitule: a.intitule,
      compte: a.compte,
      taxe: a.taxe ? { ...a.taxe, taux: Number(a.taxe.taux) } : null,
      section: a.section,
      statut: a.statut,
    };
  }
}
