import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { ComptabilisationService } from './comptabilisation.service';
import { ComptesService } from './comptes.service';
import {
  ARTICLES_MTM,
  COMPTES_MTM,
  DATE_PARAMETRAGE_MTM,
  FOURNISSEUR_DIVERS,
  REGLES_MTM,
  REGLES_SANS_CHOIX,
  TAXES_MTM,
  compter,
  planifier,
  type ActionParametrage,
  type EtatParametrage,
} from './parametrage-mtm.regles';
import { REGLES } from './comptabilisation.regles';
import { ReferentielsService } from './referentiels.service';
import { TiersService } from './tiers.service';
import type { TypeTiers } from './tiers.regles';

type Utilisateur = { id: string };

/** Une action après l'application : faite, déjà faite, laissée (bloquée), ou en échec avec le message de l'ERP. */
export type ActionAppliquee = Omit<ActionParametrage, 'etat'> & {
  etat: 'fait' | 'deja_fait' | 'bloque' | 'echec';
};

/**
 * Le paramétrage par défaut de MTM (choix du 13 décembre 2026) : un aperçu de ce qu'il ferait, puis son application en
 * un clic. Chaque étape passe par le service qui la contrôle d'habitude (création de compte, de taxe, rattachement,
 * règle…), avec les mêmes vérifications et la même trace dans l'historique. Rien de ce qui est déjà réglé ne change, et
 * l'application peut se relancer sans risque.
 */
@Injectable()
export class ParametrageMtmService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly comptes: ComptesService,
    private readonly referentiels: ReferentielsService,
    private readonly moteur: ComptabilisationService,
    private readonly tiers: TiersService,
  ) {}

  /** Ce que l'application ferait, sans rien changer. */
  async apercu() {
    const actions = planifier(await this.etat());
    return this.vue(actions);
  }

  async appliquer(user: Utilisateur) {
    const actions = planifier(await this.etat());
    const resultats: ActionAppliquee[] = [];
    for (const action of actions) {
      if (action.etat !== 'a_faire') {
        resultats.push({ ...action, etat: action.etat });
        continue;
      }
      try {
        await this.executer(action, user);
        resultats.push({ ...action, etat: 'fait' });
      } catch (error) {
        resultats.push({
          ...action,
          etat: 'echec',
          raison: error instanceof Error ? error.message : String(error),
        });
      }
    }
    const resume = compter(resultats);
    await this.audit.record({
      userId: user.id,
      action: 'comptabilite.parametrage_mtm.applique',
      entityType: 'ParametrageComptable',
      entityId: DATE_PARAMETRAGE_MTM,
      newValue: resume,
    });
    return this.vue(resultats);
  }

  // ---------------------------------------------------------------- exécution

  private async executer(a: ActionParametrage, user: Utilisateur) {
    switch (a.domaine) {
      case 'compte': {
        const c = COMPTES_MTM.find((x) => x.numero === a.cle)!;
        await this.comptes.creer(
          { numero: c.numero, intitule: c.intitule },
          user,
        );
        return;
      }
      case 'journal':
        // Les journaux usuels manquants se créent ensemble ; les suivants ne trouvent plus rien à créer.
        await this.referentiels.creerJournauxUsuels(user);
        return;
      case 'section':
        await this.referentiels.creerSectionsUsuelles(user);
        return;
      case 'taxe': {
        const t = TAXES_MTM.find((x) => x.code === a.cle)!;
        await this.referentiels.creerTaxe(
          {
            code: t.code,
            intitule: t.intitule,
            type: t.type,
            taux: t.taux,
            compteNumero: t.compteNumero,
          },
          user,
        );
        return;
      }
      case 'article': {
        const art = ARTICLES_MTM.find((x) => x.code === a.cle)!;
        const [taxe, section] = await Promise.all([
          this.prisma.codeTaxe.findUnique({ where: { code: art.taxeCode } }),
          this.prisma.sectionAnalytique.findUnique({
            where: { code: art.sectionCode },
          }),
        ]);
        await this.referentiels.creerArticle(
          {
            code: art.code,
            intitule: art.intitule,
            compteNumero: art.compteNumero,
            taxeId: taxe?.id ?? null,
            sectionId: section?.id ?? null,
          },
          user,
        );
        return;
      }
      case 'collectif':
        await this.referentiels.rattacherCollectif(
          a.cle as TypeTiers,
          a.compteNumero!,
          user,
        );
        return;
      case 'tresorerie': {
        if (a.creerCompte) {
          const t = await this.prisma.compteTresorerie.findUniqueOrThrow({
            where: { id: a.cle },
            select: { nom: true },
          });
          await this.comptes.creer(
            { numero: a.compteNumero!, intitule: t.nom },
            user,
          );
        }
        await this.referentiels.rattacherTresorerie(
          a.cle,
          a.compteNumero!,
          user,
        );
        return;
      }
      case 'regle': {
        const r = REGLES_MTM.find((x) => x.code === a.cle)!;
        // Une règle se réécrit en entier : ce qui y est déjà réglé (journal, tiers, section, taxe) est repris tel quel.
        const actuelle = await this.prisma.regleComptabilisation.findUnique({
          where: { code: r.code },
          include: { journal: true, tiers: true, section: true, taxe: true },
        });
        const journal =
          actuelle?.journalId ??
          (r.journalCode
            ? (
                await this.prisma.journalComptable.findUnique({
                  where: { code: r.journalCode },
                })
              )?.id
            : null) ??
          null;
        await this.moteur.modifierRegle(
          r.code,
          {
            journalId: journal,
            compteNumero: r.compteNumero,
            tiersCode: actuelle?.tiers?.code ?? null,
            sectionCode: actuelle?.section?.code ?? null,
            taxeCode: actuelle?.taxe?.code ?? r.taxeCode ?? null,
            depuis: actuelle?.depuis
              ? actuelle.depuis.toISOString().slice(0, 10)
              : null,
          },
          user,
        );
        return;
      }
      case 'fournisseur':
        await this.tiers.creerFournisseur({ nom: FOURNISSEUR_DIVERS }, user);
        return;
    }
  }

  // ---------------------------------------------------------------- état

  /** Ce que la base contient déjà, tel que la planification en a besoin. */
  private async etat(): Promise<EtatParametrage> {
    // Les règles qui manquent sont créées vides, comme à l'ouverture de l'écran des règles.
    await this.moteur.regles();
    const [
      comptes,
      lignes,
      journaux,
      taxes,
      articles,
      tresorerie,
      rattachements,
      collectifs,
      comptesTiers,
      regles,
      immobilisations,
      sections,
      fournisseurDivers,
    ] = await Promise.all([
      this.prisma.compteGeneral.findMany({
        select: { numero: true, statut: true },
      }),
      this.prisma.ligneEcriture.groupBy({ by: ['compteNumero'] }),
      this.prisma.journalComptable.findMany({
        select: { code: true, compteNumero: true },
      }),
      this.prisma.codeTaxe.findMany({
        select: { code: true, compteNumero: true },
      }),
      this.prisma.articleComptable.findMany({
        select: { code: true, compteNumero: true },
      }),
      this.prisma.compteTresorerie.findMany({
        select: {
          id: true,
          code: true,
          nom: true,
          type: true,
          actif: true,
          compteGeneralNumero: true,
        },
      }),
      this.prisma.rattachementCategorie.findMany({
        select: { compteNumero: true },
      }),
      this.prisma.collectifTiers.findMany({
        select: { type: true, compteNumero: true },
      }),
      this.prisma.compteTiers.findMany({
        where: { compteCollectifNumero: { not: null } },
        select: { compteCollectifNumero: true },
      }),
      this.prisma.regleComptabilisation.findMany({
        select: {
          code: true,
          compteNumero: true,
          taxe: { select: { code: true } },
        },
      }),
      this.prisma.immobilisation.findMany({
        select: {
          compteNumero: true,
          compteAmortissementNumero: true,
          compteDotationNumero: true,
        },
      }),
      this.prisma.sectionAnalytique.findMany({ select: { code: true } }),
      this.prisma.fournisseur.findFirst({
        where: { nom: { equals: FOURNISSEUR_DIVERS, mode: 'insensitive' } },
        select: { id: true },
      }),
    ]);

    const utilises = new Set<string>();
    const ajouter = (n: string | null | undefined) => {
      if (n) utilises.add(n);
    };
    lignes.forEach((l) => ajouter(l.compteNumero));
    journaux.forEach((j) => ajouter(j.compteNumero));
    taxes.forEach((t) => ajouter(t.compteNumero));
    articles.forEach((a) => ajouter(a.compteNumero));
    tresorerie.forEach((t) => ajouter(t.compteGeneralNumero));
    rattachements.forEach((r) => ajouter(r.compteNumero));
    collectifs.forEach((c) => ajouter(c.compteNumero));
    comptesTiers.forEach((t) => ajouter(t.compteCollectifNumero));
    regles.forEach((r) => ajouter(r.compteNumero));
    immobilisations.forEach((i) => {
      ajouter(i.compteNumero);
      ajouter(i.compteAmortissementNumero);
      ajouter(i.compteDotationNumero);
    });

    return {
      comptes: new Map(comptes.map((c) => [c.numero, { statut: c.statut }])),
      utilises,
      collectifs: Object.fromEntries(
        collectifs.map((c) => [c.type, c.compteNumero]),
      ),
      journaux: new Set(journaux.map((j) => j.code)),
      sections: new Set(sections.map((s) => s.code)),
      taxes: new Map(taxes.map((t) => [t.code, t.compteNumero])),
      articles: new Set(articles.map((a) => a.code)),
      regles: new Map(
        regles.map((r) => [
          r.code,
          { compteNumero: r.compteNumero, taxeCode: r.taxe?.code ?? null },
        ]),
      ),
      tresorerie: tresorerie.map((t) => ({
        id: t.id,
        code: t.code,
        nom: t.nom,
        type: t.type,
        actif: t.actif,
        compteNumero: t.compteGeneralNumero,
      })),
      fournisseurDivers: !!fournisseurDivers,
    };
  }

  private vue<T extends { etat: string }>(actions: T[]) {
    return {
      date: DATE_PARAMETRAGE_MTM,
      resume: compter(actions),
      actions,
      /** Ce qu'aucun choix ne couvre : à régler à l'écran, ou avec l'expert-comptable. */
      restes: {
        regles: REGLES_SANS_CHOIX.map(
          (code) => REGLES.find((r) => r.code === code)?.intitule ?? code,
        ),
        autres: [
          'Les catégories de dépenses et de recettes de Finances (onglet À rattacher).',
          'Les taux des retenues à la source : aucun n’est fixé, les comptes 447200 et 447800 sont seulement créés.',
          'La mise en sommeil des comptes du plan qui ne servent pas.',
          'Une commission sur chaque fiche de terrain confié.',
        ],
      },
    };
  }
}
