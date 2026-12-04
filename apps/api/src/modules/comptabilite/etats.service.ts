import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CompanyProfileService } from '../company/company-profile.service';
import { excelBalance, excelGrandLivre, excelJournaux } from './etats-excel';
import {
  renderBalance,
  renderGrandLivre,
  renderJournaux,
  renderReleveTiers,
} from './etats-pdf';
import { aujourdhui, isoJour, lireJour } from './comptabilite.regles';
import { modeAppel } from './appels-loyer';
import { normaliserNumero } from './comptes.regles';
import {
  LIGNES_MAX_ETAT,
  erreurPeriodeEtat,
  ligneBalance,
  moisDe,
  soldesProgressifs,
  sousTotauxParClasse,
  totauxBalance,
  ecartsBalance,
  type LigneBalance,
  type MouvementsCompte,
  type Sens,
  type TotauxBalance,
} from './etats.regles';
import { depuisDecimal, numeroPiece } from './pieces.regles';

/** Ce que tous les états partagent : l'exercice, la période, et faut-il compter le brouillard. */
export interface FiltreEtat {
  exerciceId?: string;
  du?: string;
  au?: string;
  /** Compter aussi les pièces au brouillard (une simulation : par défaut, seules les pièces validées comptent). */
  brouillard?: boolean;
}

export interface FiltreComptes extends FiltreEtat {
  /** general : par compte du plan ; tiers : par compte tiers (balance et grand livre auxiliaires). */
  type?: 'general' | 'tiers';
  /** Du compte… au compte (débuts de numéro acceptés : « 4 » à « 4 » = toute la classe 4). */
  compteDe?: string;
  compteA?: string;
  classe?: number;
  /** Un tiers seul (grand livre auxiliaire). */
  tiersCode?: string;
  /** Comptes écartés d'un état par tiers (le compte d'attente des loyers appelés, dans un compte rendu de gestion). */
  exclureComptes?: string[];
}

export interface FiltreJournaux extends FiltreEtat {
  journalId?: string;
}

export interface PeriodeEtat {
  exercice: {
    id: string;
    code: string;
    libelle: string;
    debut: string;
    fin: string;
  };
  du: string;
  au: string;
  brouillard: boolean;
}

type Ligne = Record<string, unknown>;

const francs = (centimes: number) => centimes / 100;
const sensEnFrancs = (s: Sens) => ({
  debit: francs(s.debit),
  credit: francs(s.credit),
});
const totauxEnFrancs = (t: TotauxBalance) => ({
  ouverture: sensEnFrancs(t.ouverture),
  mouvements: sensEnFrancs(t.mouvements),
  solde: sensEnFrancs(t.solde),
});
/** Un montant lu en base (Decimal, ou texte), en centimes. */
const montant = (v: unknown) =>
  v === null || v === undefined ? 0 : depuisDecimal(v);

/**
 * Les états de la comptabilité, comme dans Sage : journaux et centralisateur, grand livre (général et des tiers) avec
 * le solde ligne à ligne, balance (générale et auxiliaire). Par défaut, seules les pièces validées comptent ; le
 * brouillard peut s'y ajouter, pour voir « où on en serait ».
 */
@Injectable()
export class EtatsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly societe: CompanyProfileService,
    private readonly audit: AuditService,
  ) {}

  // ---------------------------------------------------------------- exports

  /** L'état en PDF ou en Excel, tracé dans l'historique des actions (qui a sorti quoi, sur quelle période). */
  async exporter(
    etat: 'balance' | 'grand-livre' | 'journaux',
    filtre: FiltreComptes & FiltreJournaux,
    format: 'pdf' | 'xlsx',
    user: { id: string },
  ): Promise<{ nom: string; type: string; contenu: Buffer }> {
    let contenu: Buffer;
    let periode: PeriodeEtat;
    if (etat === 'balance') {
      const b = await this.balance(filtre);
      periode = b.periode;
      contenu =
        format === 'pdf'
          ? renderBalance(b, await this.societe.getSociete())
          : await excelBalance(b);
    } else if (etat === 'grand-livre') {
      const g = await this.grandLivre(filtre);
      periode = g.periode;
      contenu =
        format === 'pdf'
          ? renderGrandLivre(g, await this.societe.getSociete())
          : await excelGrandLivre(g);
    } else {
      const j = await this.journaux(filtre);
      periode = j.periode;
      contenu =
        format === 'pdf'
          ? renderJournaux(j, await this.societe.getSociete())
          : await excelJournaux(j);
    }
    const suffixe =
      filtre.type === 'tiers' && etat !== 'journaux' ? '-tiers' : '';
    const nom = `${etat}${suffixe}-${periode.exercice.code}-${periode.du}-${periode.au}.${format}`;
    await this.audit.record({
      userId: user.id,
      action: 'comptabilite.etat_exporte',
      entityType: 'ExerciceComptable',
      entityId: periode.exercice.id,
      newValue: { etat, format, ...filtre },
    });
    return {
      nom,
      type:
        format === 'pdf'
          ? 'application/pdf'
          : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      contenu,
    };
  }

  /**
   * Le relevé du compte d'un tiers en PDF (pour un propriétaire, le compte rendu de gestion) : son grand livre sur la
   * période, pièces validées seulement. Tracé dans l'historique des actions.
   */
  async releveTiers(
    code: string,
    filtre: FiltreEtat,
    user: { id: string },
  ): Promise<{ nom: string; type: string; contenu: Buffer }> {
    const tiers = await this.prisma.compteTiers.findUnique({
      where: { code: code.trim().toUpperCase() },
      select: { id: true, code: true, intitule: true, type: true },
    });
    if (!tiers) throw new NotFoundException('Ce tiers n’existe pas.');
    // Le compte rendu d'un propriétaire ne compte que ce qui a été encaissé pour lui : les loyers appelés et pas
    // encore encaissés (compte d'attente) sont rappelés à part.
    const attente =
      tiers.type === 'proprietaire'
        ? ((await modeAppel(this.prisma))?.compteNumero ?? null)
        : null;
    const gl = await this.grandLivre({
      ...filtre,
      brouillard: false,
      type: 'tiers',
      tiersCode: tiers.code,
      exclureComptes: attente ? [attente] : [],
    });
    let appeles = 0;
    if (attente) {
      const s = await this.prisma.ligneEcriture.aggregate({
        where: {
          compteNumero: attente,
          tiersId: tiers.id,
          piece: {
            statut: 'validee',
            exerciceId: gl.periode.exercice.id,
            date: { lte: lireJour(gl.periode.au)! },
          },
        },
        _sum: { debit: true, credit: true },
      });
      appeles =
        (depuisDecimal(s._sum.credit ?? 0) - depuisDecimal(s._sum.debit ?? 0)) /
        100;
    }
    const contenu = renderReleveTiers(
      gl,
      tiers,
      await this.societe.getSociete(),
      appeles,
    );
    await this.audit.record({
      userId: user.id,
      action: 'comptabilite.releve_tiers_exporte',
      entityType: 'CompteTiers',
      entityId: tiers.id,
      newValue: { tiers: tiers.code, du: gl.periode.du, au: gl.periode.au },
    });
    return {
      nom: `releve-${tiers.code}-${gl.periode.du}-${gl.periode.au}.pdf`,
      type: 'application/pdf',
      contenu,
    };
  }

  // ---------------------------------------------------------------- période

  async periode(f: FiltreEtat): Promise<PeriodeEtat> {
    const exercice = f.exerciceId
      ? await this.prisma.exerciceComptable.findUnique({
          where: { id: f.exerciceId },
        })
      : ((await this.prisma.exerciceComptable.findFirst({
          where: { debut: { lte: aujourdhui() }, fin: { gte: aujourdhui() } },
        })) ??
        (await this.prisma.exerciceComptable.findFirst({
          orderBy: { fin: 'desc' },
        })));
    if (!exercice) {
      throw new NotFoundException(
        f.exerciceId
          ? 'Cet exercice n’existe pas.'
          : 'Aucun exercice comptable : créez-le d’abord.',
      );
    }
    const du = f.du ? lireJour(f.du) : exercice.debut;
    const au = f.au ? lireJour(f.au) : exercice.fin;
    if (!du || !au)
      throw new BadRequestException('Ces dates n’existent pas au calendrier.');
    const erreur = erreurPeriodeEtat(du, au, exercice);
    if (erreur) throw new BadRequestException(erreur);
    return {
      exercice: {
        id: exercice.id,
        code: exercice.code,
        libelle: exercice.libelle,
        debut: isoJour(exercice.debut),
        fin: isoJour(exercice.fin),
      },
      du: isoJour(du),
      au: isoJour(au),
      brouillard: f.brouillard === true,
    };
  }

  // ---------------------------------------------------------------- balance

  async balance(f: FiltreComptes) {
    const p = await this.periode(f);
    const type = f.type ?? 'general';
    const mouvements = await this.mouvements(p, f, type);
    const lignes = mouvements.map((m) => ({
      ...ligneBalance(m.mouvements),
      intitule: m.intitule,
    }));
    const totaux = totauxBalance(lignes);
    return {
      periode: p,
      type,
      lignes: lignes.map((l) => ({
        cle: l.cle,
        intitule: l.intitule,
        ouverture: sensEnFrancs(l.ouverture),
        mouvements: sensEnFrancs(l.mouvements),
        solde: sensEnFrancs(l.solde),
      })),
      classes:
        type === 'general'
          ? [...sousTotauxParClasse(lignes).entries()].map(([classe, t]) => ({
              classe,
              ...totauxEnFrancs(t),
            }))
          : [],
      totaux: totauxEnFrancs(totaux),
      /** Vide quand la balance est juste ; sinon, les colonnes qui ne s'équilibrent pas (filtre partiel, en général). */
      ecarts: ecartsBalance(totaux),
      filtre: this.filtrePartiel(f),
    };
  }

  // ---------------------------------------------------------------- grand livre

  async grandLivre(f: FiltreComptes) {
    const p = await this.periode(f);
    const type = f.type ?? 'general';
    const mouvements = await this.mouvements(p, f, type);
    const cles = mouvements.map((m) => m.mouvements.cle);
    const ecritures = cles.length
      ? await this.ecritures(p, type, cles, f.exclureComptes ?? [])
      : [];
    if (ecritures.length > LIGNES_MAX_ETAT) {
      throw new BadRequestException(
        `Plus de ${LIGNES_MAX_ETAT} écritures : précisez les comptes ou raccourcissez la période.`,
      );
    }
    const parCle = new Map<string, Ligne[]>();
    for (const e of ecritures) {
      const cle = String(e.cle);
      parCle.set(cle, [...(parCle.get(cle) ?? []), e]);
    }
    const comptes = mouvements.map((m) => {
      const report = m.mouvements.avantDebit - m.mouvements.avantCredit;
      const lignes = soldesProgressifs(
        report,
        (parCle.get(m.mouvements.cle) ?? []).map((e) => ({
          pieceId: String(e.pieceId),
          piece:
            e.numero !== null
              ? numeroPiece(
                  String(e.journal),
                  String(e.exercice),
                  Number(e.numero),
                )
              : null,
          journal: String(e.journal),
          date: isoJour(e.date as Date),
          libelle: String(e.libelle),
          contrepartie: (e.contrepartie as string | null) ?? null,
          echeance: e.echeance ? isoJour(e.echeance as Date) : null,
          brouillard: e.statut !== 'validee',
          debit: montant(e.debit),
          credit: montant(e.credit),
        })),
      );
      const b = ligneBalance(m.mouvements);
      return {
        cle: m.mouvements.cle,
        intitule: m.intitule,
        report: francs(report),
        lignes: lignes.map((l) => ({
          ...l,
          debit: francs(l.debit),
          credit: francs(l.credit),
          solde: francs(l.solde),
        })),
        mouvements: sensEnFrancs({
          debit: m.mouvements.periodeDebit,
          credit: m.mouvements.periodeCredit,
        }),
        solde: francs(b.solde.debit - b.solde.credit),
      };
    });
    const t = totauxBalance(mouvements.map((m) => ligneBalance(m.mouvements)));
    return {
      periode: p,
      type,
      comptes,
      totaux: totauxEnFrancs(t),
      filtre: this.filtrePartiel(f),
    };
  }

  // ---------------------------------------------------------------- journaux

  async journaux(f: FiltreJournaux) {
    const p = await this.periode(f);
    const where: Prisma.PieceComptableWhereInput = {
      exerciceId: p.exercice.id,
      date: { gte: lireJour(p.du)!, lte: lireJour(p.au)! },
      statut: p.brouillard ? undefined : 'validee',
      journalId: f.journalId,
    };
    const nombre = await this.prisma.ligneEcriture.count({
      where: { piece: where },
    });
    if (nombre > LIGNES_MAX_ETAT) {
      throw new BadRequestException(
        `Plus de ${LIGNES_MAX_ETAT} écritures : choisissez un journal ou raccourcissez la période.`,
      );
    }
    const pieces = await this.prisma.pieceComptable.findMany({
      where,
      include: {
        journal: { select: { id: true, code: true, intitule: true } },
        exercice: { select: { code: true } },
        lignes: {
          orderBy: { ordre: 'asc' },
          include: {
            compte: { select: { intitule: true } },
            tiers: { select: { code: true } },
            section: { select: { code: true } },
          },
        },
      },
      orderBy: [{ date: 'asc' }, { numero: 'asc' }, { createdAt: 'asc' }],
    });

    const parJournal = new Map<
      string,
      {
        journal: { id: string; code: string; intitule: string };
        pieces: typeof pieces;
      }
    >();
    for (const piece of pieces) {
      const entree = parJournal.get(piece.journal.id) ?? {
        journal: piece.journal,
        pieces: [],
      };
      entree.pieces.push(piece);
      parJournal.set(piece.journal.id, entree);
    }
    const journaux = [...parJournal.values()]
      .sort((a, b) => a.journal.code.localeCompare(b.journal.code))
      .map(({ journal, pieces: ps }) => {
        let debit = 0;
        let credit = 0;
        const vues = ps.map((piece) => {
          const lignes = piece.lignes.map((l) => {
            const d = montant(l.debit);
            const c = montant(l.credit);
            debit += d;
            credit += c;
            return {
              compte: l.compteNumero,
              intituleCompte: l.compte.intitule,
              tiers: l.tiers?.code ?? null,
              section: l.section?.code ?? null,
              libelle: l.libelle,
              debit: francs(d),
              credit: francs(c),
            };
          });
          return {
            id: piece.id,
            numero:
              piece.numero !== null
                ? numeroPiece(journal.code, piece.exercice.code, piece.numero)
                : null,
            brouillard: piece.statut !== 'validee',
            date: isoJour(piece.date),
            libelle: piece.libelle,
            reference: piece.reference,
            lignes,
          };
        });
        return {
          journal,
          pieces: vues,
          totaux: { debit: francs(debit), credit: francs(credit) },
        };
      });

    // Le centralisateur : chaque journal, mois par mois.
    const centralisateur = new Map<
      string,
      { journal: string; mois: string; debit: number; credit: number }
    >();
    for (const piece of pieces) {
      const cle = `${piece.journal.code}|${moisDe(isoJour(piece.date))}`;
      const c = centralisateur.get(cle) ?? {
        journal: piece.journal.code,
        mois: moisDe(isoJour(piece.date)),
        debit: 0,
        credit: 0,
      };
      for (const l of piece.lignes) {
        c.debit += montant(l.debit);
        c.credit += montant(l.credit);
      }
      centralisateur.set(cle, c);
    }
    const lignesCentral = [...centralisateur.values()].sort(
      (a, b) =>
        a.journal.localeCompare(b.journal) || a.mois.localeCompare(b.mois),
    );
    const total = lignesCentral.reduce(
      (t, l) => ({ debit: t.debit + l.debit, credit: t.credit + l.credit }),
      { debit: 0, credit: 0 },
    );
    return {
      periode: p,
      journaux,
      centralisateur: lignesCentral.map((l) => ({
        ...l,
        debit: francs(l.debit),
        credit: francs(l.credit),
      })),
      totaux: sensEnFrancs(total),
    };
  }

  // ---------------------------------------------------------------- requêtes

  /** Les mouvements de chaque compte (ou tiers), avant la période et pendant, avec son intitulé. */
  private async mouvements(
    p: PeriodeEtat,
    f: FiltreComptes,
    type: 'general' | 'tiers',
  ): Promise<Array<{ mouvements: MouvementsCompte; intitule: string }>> {
    const du = lireJour(p.du)!;
    const au = lireJour(p.au)!;
    const statuts = p.brouillard ? ['validee', 'brouillard'] : ['validee'];
    const cle =
      type === 'general' ? Prisma.sql`l."compteNumero"` : Prisma.sql`t."code"`;
    const intitule =
      type === 'general' ? Prisma.sql`c."intitule"` : Prisma.sql`t."intitule"`;
    const jointure =
      type === 'general'
        ? Prisma.sql`JOIN "compta_comptes" c ON c."numero" = l."compteNumero"`
        : Prisma.sql`JOIN "compta_tiers" t ON t."id" = l."tiersId"`;
    const filtres: Prisma.Sql[] = [];
    if (type === 'general') {
      if (f.classe) filtres.push(Prisma.sql`AND c."classe" = ${f.classe}`);
      const de = f.compteDe ? normaliserNumero(f.compteDe) : '';
      const a = f.compteA ? normaliserNumero(f.compteA) : '';
      if (de) filtres.push(Prisma.sql`AND l."compteNumero" >= ${de}`);
      // « jusqu'au 4 » comprend 4011 : la borne haute vaut pour tout ce qui commence par elle.
      if (a)
        filtres.push(
          Prisma.sql`AND (l."compteNumero" <= ${a} OR l."compteNumero" LIKE ${a + '%'})`,
        );
    } else if (f.tiersCode) {
      filtres.push(
        Prisma.sql`AND t."code" = ${f.tiersCode.trim().toUpperCase()}`,
      );
    }
    if (f.exclureComptes?.length)
      filtres.push(
        Prisma.sql`AND l."compteNumero" <> ALL(${f.exclureComptes}::text[])`,
      );
    const lignes = await this.prisma.$queryRaw<Ligne[]>`
      SELECT ${cle} AS "cle", ${intitule} AS "intitule",
             COALESCE(SUM(CASE WHEN p."date" < ${du} THEN l."debit" END), 0) AS "avantDebit",
             COALESCE(SUM(CASE WHEN p."date" < ${du} THEN l."credit" END), 0) AS "avantCredit",
             COALESCE(SUM(CASE WHEN p."date" >= ${du} THEN l."debit" END), 0) AS "periodeDebit",
             COALESCE(SUM(CASE WHEN p."date" >= ${du} THEN l."credit" END), 0) AS "periodeCredit"
        FROM "compta_lignes" l
        JOIN "compta_pieces" p ON p."id" = l."pieceId"
        ${jointure}
       WHERE p."exerciceId" = ${p.exercice.id}
         AND p."date" <= ${au}
         AND p."statut" = ANY(${statuts}::text[])
         ${filtres.length ? Prisma.join(filtres, ' ') : Prisma.empty}
       GROUP BY 1, 2
       ORDER BY 1`;
    return lignes.map((l) => ({
      intitule: String(l.intitule),
      mouvements: {
        cle: String(l.cle),
        avantDebit: montant(l.avantDebit),
        avantCredit: montant(l.avantCredit),
        periodeDebit: montant(l.periodeDebit),
        periodeCredit: montant(l.periodeCredit),
      },
    }));
  }

  /** Les écritures de la période sur ces comptes (ou tiers), dans l'ordre du grand livre. */
  private async ecritures(
    p: PeriodeEtat,
    type: 'general' | 'tiers',
    cles: string[],
    exclure: string[] = [],
  ) {
    const statuts = p.brouillard ? ['validee', 'brouillard'] : ['validee'];
    const cle =
      type === 'general' ? Prisma.sql`l."compteNumero"` : Prisma.sql`t."code"`;
    // La contrepartie : le tiers sur un compte général, le compte sur une ligne de tiers.
    const contrepartie =
      type === 'general' ? Prisma.sql`t."code"` : Prisma.sql`l."compteNumero"`;
    const filtre =
      type === 'general'
        ? Prisma.sql`l."compteNumero" = ANY(${cles}::text[])`
        : Prisma.sql`t."code" = ANY(${cles}::text[])`;
    return this.prisma.$queryRaw<Ligne[]>`
      SELECT ${cle} AS "cle", ${contrepartie} AS "contrepartie",
             p."id" AS "pieceId", p."numero", p."statut", p."date",
             j."code" AS "journal", e."code" AS "exercice",
             l."libelle", l."debit", l."credit", l."echeance"
        FROM "compta_lignes" l
        JOIN "compta_pieces" p ON p."id" = l."pieceId"
        JOIN "compta_journaux" j ON j."id" = p."journalId"
        JOIN "compta_exercices" e ON e."id" = p."exerciceId"
        LEFT JOIN "compta_tiers" t ON t."id" = l."tiersId"
       WHERE p."exerciceId" = ${p.exercice.id}
         AND p."date" >= ${lireJour(p.du)!} AND p."date" <= ${lireJour(p.au)!}
         AND p."statut" = ANY(${statuts}::text[])
         AND ${filtre}
         AND l."compteNumero" <> ALL(${exclure}::text[])
       ORDER BY 1, p."date", j."code", p."numero" NULLS LAST, p."createdAt", l."ordre"
       LIMIT ${LIGNES_MAX_ETAT + 1}`;
  }

  /** Un état restreint à quelques comptes n'a pas à s'équilibrer : on le dit, pour ne pas alarmer. */
  private filtrePartiel(f: FiltreComptes): boolean {
    return Boolean(
      f.classe || f.compteDe || f.compteA || f.tiersCode || f.type === 'tiers',
    );
  }
}

export type BalanceEtat = Awaited<ReturnType<EtatsService['balance']>>;
export type GrandLivreEtat = Awaited<ReturnType<EtatsService['grandLivre']>>;
export type JournauxEtat = Awaited<ReturnType<EtatsService['journaux']>>;
export type { LigneBalance };
