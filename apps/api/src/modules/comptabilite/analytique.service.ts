import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { aujourdhui, isoJour, lireJour } from './comptabilite.regles';
import { ClotureMoisService } from './cloture-mois.service';
import { EtatsService, type PeriodeEtat } from './etats.service';
import { EtatsFinanciersService } from './etats-financiers.service';
import { rubriqueDuCompte } from './etats-financiers.regles';
import {
  LIBELLES_DOSSIER,
  SOLDES_DE_GESTION,
  moisEntre,
  resultatPar,
  soldesDeGestion,
  total,
  type LigneAnalytique,
  type Resultat,
  type TypeDossier,
} from './analytique.regles';

const francs = (centimes: number) => centimes / 100;
const enFrancs = (r: Resultat) => ({
  produits: francs(r.produits),
  charges: francs(r.charges),
  resultat: francs(r.resultat),
});

interface Dossier {
  cle: string;
  type: TypeDossier;
  reference: string;
  lien: string;
}

type LigneBrute = {
  numero: string;
  classe: number;
  rubrique: string | null;
  section: string | null;
  mois: string;
  source: string | null;
  sourceId: string | null;
  montant: { toString(): string };
};

/** Un montant signé lu en base, en centimes. */
const centimesSignes = (v: { toString(): string }) =>
  Math.round(Number(v.toString()) * 100);

/**
 * L'analytique et le tableau de bord de la comptabilité (étape 18) : le résultat par activité et par dossier, les
 * soldes de gestion mois par mois, et une vue simplifiée pour la Direction. Tout se lit sur les pièces validées.
 */
@Injectable()
export class AnalytiqueService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly etats: EtatsService,
    private readonly etatsFinanciers: EtatsFinanciersService,
    private readonly clotureMois: ClotureMoisService,
  ) {}

  // ---------------------------------------------------------------- analytique

  async analytique(f: { exerciceId?: string; du?: string; au?: string }) {
    const p = await this.etats.periode(f);
    const { lignes, dossiers } = await this.lire(p);
    const sections = await this.prisma.sectionAnalytique.findMany({
      orderBy: { code: 'asc' },
      select: { code: true, intitule: true, statut: true },
    });
    const parSection = resultatPar(lignes, (l) => l.section);
    const t = total(lignes);

    const lignesSections = sections
      .filter((s) => s.statut === 'actif' || parSection.has(s.code))
      .map((s) => ({
        code: s.code,
        intitule: s.intitule,
        ...enFrancs(parSection.get(s.code) ?? total([])),
      }));
    const sansActivite = parSection.get(null);

    const parDossier = resultatPar(lignes, (l) => l.dossier);
    const groupes = (Object.keys(LIBELLES_DOSSIER) as TypeDossier[])
      .map((type) => ({
        type,
        libelle: LIBELLES_DOSSIER[type],
        dossiers: [...dossiers.values()]
          .filter(
            (d, i, tous) =>
              d.type === type && tous.findIndex((x) => x.cle === d.cle) === i,
          )
          .filter((d) => parDossier.has(d.cle))
          .map((d) => ({
            reference: d.reference,
            lien: d.lien,
            ...enFrancs(parDossier.get(d.cle)!),
          }))
          .sort((a, b) => a.reference.localeCompare(b.reference)),
      }))
      .filter((g) => g.dossiers.length > 0);

    const mois = moisEntre(p.du, p.au);
    const parMois = mois.map((m) => lignes.filter((l) => l.mois === m));
    const soldesMois = parMois.map((ls) => soldesDeGestion(ls));
    const soldesTotal = soldesDeGestion(lignes);

    return {
      periode: p,
      total: enFrancs(t),
      parSection: {
        lignes: lignesSections,
        sansActivite: sansActivite ? enFrancs(sansActivite) : null,
      },
      parDossier: {
        groupes,
        horsDossier: enFrancs(parDossier.get(null) ?? total([])),
      },
      soldes: {
        mois,
        lignes: SOLDES_DE_GESTION.map((s) => ({
          code: s.code,
          libelle: s.libelle,
          valeurs: soldesMois.map((m) => francs(m.get(s.code) ?? 0)),
          total: francs(soldesTotal.get(s.code) ?? 0),
        })),
      },
      mensuel: mois.map((m, i) => ({
        periode: m,
        ...enFrancs(total(parMois[i])),
      })),
    };
  }

  // ---------------------------------------------------------------- tableau de bord

  /**
   * La vue simplifiée : l'essentiel en chiffres, ce qui attend une vérification, ce que l'on doit aux propriétaires
   * et ce que les clients nous doivent, où en est la fin du mois, et le bilan de l'année.
   */
  async tableauDeBord(f: { exerciceId?: string; au?: string }) {
    const p = await this.etats.periode({
      exerciceId: f.exerciceId,
      au: f.au ?? (await this.aujourdhuiDans(f)),
    });
    const [
      ef,
      an,
      brouillard,
      evenements,
      tiers,
      finDeMois,
      mois,
      chargesParCategorie,
      tresorerieMensuelle,
      dernieresPieces,
    ] = await Promise.all([
      this.etatsFinanciers.construire(p),
      this.analytique({ exerciceId: p.exercice.id, au: p.au }),
      this.prisma.pieceComptable.aggregate({
        where: { statut: 'brouillard' },
        _count: true,
        _sum: { totalDebit: true },
      }),
      this.prisma.evenementComptable.groupBy({
        by: ['statut'],
        where: { statut: { in: ['erreur', 'a_traiter'] } },
        _count: true,
      }),
      this.soldesTiers(p),
      this.finDeMois(),
      this.prisma.periodeComptable.findMany({
        where: { exerciceId: p.exercice.id },
        select: { statut: true },
      }),
      this.chargesParCategorie(p),
      this.tresorerieMensuelle(p),
      this.dernieresPieces(p),
    ]);
    const cr = new Map(ef.resultat.map((l) => [l.code, l.montant]));
    const passif = new Map(ef.bilan.passif.map((l) => [l.code, l.montant]));
    const precedent = ef.precedent
      ? {
          code: ef.precedent.code,
          resultat: ef.resultat.find((l) => l.code === 'XI')?.precedent ?? 0,
          chiffreAffaires:
            ef.resultat.find((l) => l.code === 'XB')?.precedent ?? 0,
        }
      : null;
    const compte = (statut: string) =>
      evenements.find((e) => e.statut === statut)?._count ?? 0;
    const c = ef.controles;
    const exercice = await this.prisma.exerciceComptable.findUniqueOrThrow({
      where: { id: p.exercice.id },
      select: { statut: true },
    });

    return {
      periode: p,
      accueil: {
        resultat: cr.get('XI') ?? 0,
        chiffreAffaires: cr.get('XB') ?? 0,
        tresorerie: c.tresorerie.bilan,
        precedent,
        mensuel: an.mensuel,
        chargesParCategorie,
        tresorerieMensuelle,
        dernieresPieces,
        parActivite: an.parSection.lignes
          .filter((s) => s.produits !== 0 || s.charges !== 0)
          .map((s) => ({
            code: s.code,
            intitule: s.intitule,
            resultat: s.resultat,
          })),
      },
      aVerifier: {
        brouillard: {
          nombre: brouillard._count,
          montant: francs(
            Math.round(Number(brouillard._sum.totalDebit ?? 0) * 100),
          ),
        },
        evenementsEnErreur: compte('erreur'),
        evenementsATraiter: compte('a_traiter'),
        comptesSansRubrique: c.sansRubrique.length,
        etatsJustes:
          c.equilibre.juste && c.resultat.juste && c.tresorerie.juste,
      },
      tiers,
      finDeMois,
      bilan: {
        statut: exercice.statut,
        definitif: ef.definitif,
        moisClotures: mois.filter((m) => m.statut === 'cloturee').length,
        moisTotal: mois.length,
        resultat: cr.get('XI') ?? 0,
        chiffreAffaires: cr.get('XB') ?? 0,
        totalBilan: c.equilibre.actif,
        capitauxPropres: passif.get('CP') ?? 0,
        dettes:
          (passif.get('DD') ?? 0) +
          (passif.get('DP') ?? 0) +
          (passif.get('DT') ?? 0),
        tresorerie: c.tresorerie.bilan,
        precedent,
      },
    };
  }

  /**
   * Ce que MTM dépense, par grande famille de charges (les comptes à deux chiffres de la classe 6 : achats,
   * transports, services extérieurs, personnel…), sur l'exercice à ce jour. Classées de la plus lourde à la plus légère.
   */
  private async chargesParCategorie(p: PeriodeEtat) {
    const lignes = await this.prisma.$queryRaw<
      {
        famille: string;
        intitule: string | null;
        montant: { toString(): string };
      }[]
    >`
      SELECT left(l."compteNumero", 2) AS "famille", f."intitule" AS "intitule",
             SUM(l."debit" - l."credit") AS "montant"
        FROM "compta_lignes" l
        JOIN "compta_pieces" p ON p."id" = l."pieceId"
        JOIN "compta_comptes" c ON c."numero" = l."compteNumero"
        LEFT JOIN "compta_comptes" f ON f."numero" = left(l."compteNumero", 2)
       WHERE p."exerciceId" = ${p.exercice.id} AND p."statut" = 'validee'
         AND p."date" >= ${lireJour(p.du)!} AND p."date" <= ${lireJour(p.au)!}
         AND c."classe" = 6
       GROUP BY 1, 2`;
    return lignes
      .map((l) => ({
        code: l.famille,
        intitule: l.intitule ?? `Comptes ${l.famille}`,
        montant: francs(centimesSignes(l.montant)),
      }))
      .filter((l) => l.montant > 0)
      .sort((a, b) => b.montant - a.montant);
  }

  /**
   * L'argent disponible (banques, caisses, portefeuilles) à la fin de chaque mois de l'exercice, report à nouveau
   * compris, jusqu'au dernier mois de la période.
   */
  private async tresorerieMensuelle(p: PeriodeEtat) {
    const mois = moisEntre(p.du, p.au);
    const lignes = await this.prisma.$queryRaw<
      { mois: string; montant: { toString(): string } }[]
    >`
      SELECT to_char(p."date", 'YYYY-MM') AS "mois", SUM(l."debit" - l."credit") AS "montant"
        FROM "compta_lignes" l
        JOIN "compta_pieces" p ON p."id" = l."pieceId"
       WHERE p."statut" = 'validee' AND p."date" <= ${lireJour(p.au)!}
         AND l."compteNumero" LIKE '5%' AND l."compteNumero" NOT LIKE '59%'
       GROUP BY 1`;
    const parMois = new Map(
      lignes.map((l) => [l.mois, centimesSignes(l.montant)]),
    );
    // Ce qui précède l'exercice s'ajoute au premier mois : l'argent déjà là à l'ouverture.
    let cumul = lignes
      .filter((l) => l.mois < mois[0])
      .reduce((somme, l) => somme + centimesSignes(l.montant), 0);
    return mois.map((m) => {
      cumul += parMois.get(m) ?? 0;
      return { periode: m, solde: francs(cumul) };
    });
  }

  /** Les cinq dernières pièces validées de l'exercice, avec leur montant. */
  private async dernieresPieces(p: PeriodeEtat) {
    const pieces = await this.prisma.pieceComptable.findMany({
      where: {
        exerciceId: p.exercice.id,
        statut: 'validee',
        date: { lte: lireJour(p.au)! },
      },
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
      take: 5,
      select: {
        id: true,
        date: true,
        numero: true,
        libelle: true,
        totalDebit: true,
        journal: { select: { code: true } },
      },
    });
    return pieces.map((x) => ({
      id: x.id,
      date: isoJour(x.date),
      journal: x.journal.code,
      numero: x.numero,
      libelle: x.libelle,
      montant: Number(x.totalDebit.toString()),
    }));
  }

  /** Pour le tableau de bord de la Direction : le résultat comptable de l'exercice en cours, à ce jour. */
  async resumeDirection() {
    const jour = aujourdhui();
    const exercice = await this.prisma.exerciceComptable.findFirst({
      where: { debut: { lte: jour }, fin: { gte: jour } },
      select: { id: true },
    });
    if (!exercice) return null;
    const t = await this.tableauDeBord({
      exerciceId: exercice.id,
      au: isoJour(jour),
    });
    return {
      exercice: t.periode.exercice.code,
      au: t.periode.au,
      resultat: t.accueil.resultat,
      chiffreAffaires: t.accueil.chiffreAffaires,
      tresorerie: t.accueil.tresorerie,
      parActivite: t.accueil.parActivite,
      aVerifier: t.aVerifier.brouillard.nombre + t.aVerifier.evenementsEnErreur,
    };
  }

  // ---------------------------------------------------------------- lecture

  /** Les lignes de charges et de produits validées de la période, avec leur dossier d'origine. */
  private async lire(p: PeriodeEtat) {
    const brutes = await this.prisma.$queryRaw<LigneBrute[]>`
      SELECT l."compteNumero" AS "numero", c."classe", c."rubrique", s."code" AS "section",
             to_char(p."date", 'YYYY-MM') AS "mois", e."source", e."sourceId",
             SUM(l."credit" - l."debit") AS "montant"
        FROM "compta_lignes" l
        JOIN "compta_pieces" p ON p."id" = l."pieceId"
        JOIN "compta_comptes" c ON c."numero" = l."compteNumero"
        LEFT JOIN "compta_sections" s ON s."id" = l."sectionId"
        LEFT JOIN "compta_evenements" e ON e."pieceId" = COALESCE(p."contrePasseDeId", p."id")
       WHERE p."exerciceId" = ${p.exercice.id} AND p."statut" = 'validee'
         AND p."date" >= ${lireJour(p.du)!} AND p."date" <= ${lireJour(p.au)!}
         AND c."classe" BETWEEN 6 AND 8
       GROUP BY 1, 2, 3, 4, 5, 6, 7`;
    const dossiers = await this.dossiers(brutes);
    const lignes: LigneAnalytique[] = brutes.map((b) => ({
      numero: b.numero,
      classe: Number(b.classe),
      rubrique: rubriqueDuCompte(b.numero, b.rubrique),
      section: b.section,
      mois: b.mois,
      dossier:
        b.source && b.sourceId
          ? (dossiers.get(`${b.source}:${b.sourceId}`)?.cle ?? null)
          : null,
      montant: centimesSignes(b.montant),
    }));
    return { lignes, dossiers };
  }

  /**
   * Le dossier de chaque opération de l'ERP : un paiement de vente va à son dossier de vente, ou au programme si le
   * terrain est un lot ; une facture ou un règlement de mission à sa mission ; une dépense ou un paiement de chantier
   * à son chantier.
   */
  private async dossiers(
    lignes: ReadonlyArray<LigneBrute>,
  ): Promise<Map<string, Dossier>> {
    const ids = (source: string) => [
      ...new Set(
        lignes
          .filter((l) => l.source === source && l.sourceId)
          .map((l) => l.sourceId!),
      ),
    ];
    const [ventes, missions, reglements, depenses, paiements] =
      await Promise.all([
        this.prisma.paiement.findMany({
          where: { id: { in: ids('paiement_vente') } },
          select: {
            id: true,
            dossierVente: {
              select: {
                id: true,
                referenceInterne: true,
                terrain: {
                  select: {
                    programme: {
                      select: { id: true, reference: true, nom: true },
                    },
                  },
                },
              },
            },
          },
        }),
        this.prisma.missionVerification.findMany({
          where: { id: { in: ids('facture_mission') } },
          select: { id: true, referenceInterne: true },
        }),
        this.prisma.paiementMission.findMany({
          where: { id: { in: ids('paiement_mission') } },
          select: {
            id: true,
            mission: { select: { id: true, referenceInterne: true } },
          },
        }),
        this.prisma.depenseChantier.findMany({
          where: { id: { in: ids('depense_chantier') } },
          select: {
            id: true,
            projet: { select: { id: true, referenceInterne: true } },
          },
        }),
        this.prisma.paiementChantier.findMany({
          where: { id: { in: ids('paiement_chantier') } },
          select: {
            id: true,
            projet: { select: { id: true, referenceInterne: true } },
          },
        }),
      ]);
    const m = new Map<string, Dossier>();
    for (const v of ventes) {
      const prog = v.dossierVente.terrain?.programme;
      m.set(
        `paiement_vente:${v.id}`,
        prog
          ? {
              cle: `programme:${prog.id}`,
              type: 'programme',
              reference: `${prog.reference} — ${prog.nom}`,
              lien: `/programmes/${prog.id}`,
            }
          : {
              cle: `vente:${v.dossierVente.id}`,
              type: 'vente',
              reference: v.dossierVente.referenceInterne ?? 'Dossier de vente',
              lien: `/ventes/${v.dossierVente.id}`,
            },
      );
    }
    const mission = (id: string, ref: string | null): Dossier => ({
      cle: `mission:${id}`,
      type: 'mission',
      reference: ref ?? 'Mission',
      lien: `/demarches/missions/${id}`,
    });
    for (const x of missions)
      m.set(`facture_mission:${x.id}`, mission(x.id, x.referenceInterne));
    for (const r of reglements)
      m.set(
        `paiement_mission:${r.id}`,
        mission(r.mission.id, r.mission.referenceInterne),
      );
    const chantier = (projet: {
      id: string;
      referenceInterne: string;
    }): Dossier => ({
      cle: `chantier:${projet.id}`,
      type: 'chantier',
      reference: projet.referenceInterne,
      lien: `/construction/chantiers/${projet.id}`,
    });
    for (const d of depenses)
      m.set(`depense_chantier:${d.id}`, chantier(d.projet));
    for (const x of paiements)
      m.set(`paiement_chantier:${x.id}`, chantier(x.projet));
    return m;
  }

  /** Ce que l'on doit aux propriétaires, ce que les clients et locataires nous doivent, ce que l'on doit aux fournisseurs. */
  private async soldesTiers(p: PeriodeEtat) {
    const b = await this.etats.balance({
      exerciceId: p.exercice.id,
      au: p.au,
      type: 'tiers',
    });
    const fiches = await this.prisma.compteTiers.findMany({
      where: { code: { in: b.lignes.map((l) => l.cle) } },
      select: { code: true, type: true },
    });
    const types = new Map(fiches.map((t) => [t.code, t.type]));
    const liste = (garder: (type: string) => boolean, signe: 1 | -1) => {
      const lignes = b.lignes
        .filter((l) => garder(types.get(l.cle) ?? ''))
        .map((l) => ({
          code: l.cle,
          intitule: l.intitule,
          montant: signe * (l.solde.debit - l.solde.credit),
        }))
        .filter((l) => l.montant > 0)
        .sort((x, y) => y.montant - x.montant);
      return {
        total:
          Math.round(lignes.reduce((t, l) => t + l.montant, 0) * 100) / 100,
        nombre: lignes.length,
        premiers: lignes.slice(0, 10),
      };
    };
    return {
      proprietaires: liste((t) => t === 'proprietaire', -1),
      clients: liste((t) => t === 'client' || t === 'locataire', 1),
      fournisseurs: liste((t) => t === 'fournisseur', -1),
    };
  }

  /** Le mois à clôturer et ses contrôles, ou null s'il n'y en a pas. */
  private async finDeMois() {
    try {
      const s = await this.clotureMois.situation();
      const verts = s.controles.filter((c) => c.etat !== 'bloquant').length;
      return {
        libelle: s.periode.libelle,
        exercice: s.exercice.code,
        statut: s.periode.statut,
        verts,
        total: s.controles.length,
        peutFermer: s.peutFermer,
        attente: s.refusOrdre,
        aRegler: s.controles
          .filter((c) => c.etat === 'bloquant')
          .map((c) => ({ libelle: c.libelle, resume: c.resume })),
      };
    } catch {
      return null;
    }
  }

  /**
   * Aujourd'hui si l'exercice (demandé, ou à défaut l'un d'eux) le contient : les chiffres de l'exercice en cours vont
   * jusqu'à ce jour. Sinon, la fin de l'exercice.
   */
  private async aujourdhuiDans(f: {
    exerciceId?: string;
  }): Promise<string | undefined> {
    const jour = aujourdhui();
    const courant = await this.prisma.exerciceComptable.count({
      where: {
        ...(f.exerciceId ? { id: f.exerciceId } : {}),
        debut: { lte: jour },
        fin: { gte: jour },
      },
    });
    return courant ? isoJour(jour) : undefined;
  }
}
