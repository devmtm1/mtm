import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  PrismaService,
  type PrismaTransaction,
} from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CompanyProfileService } from '../company/company-profile.service';
import { isoJour, lireJour } from './comptabilite.regles';
import { normaliserNumero } from './comptes.regles';
import { excelTva } from './etats-excel';
import { renderTva } from './etats-pdf';
import type { PeriodeEtat } from './etats.service';
import { depuisDecimal, numeroPiece } from './pieces.regles';
import { PiecesService } from './pieces.service';
import {
  baseHorsTaxe,
  bornesMois,
  familleCompte,
  lignesLiquidation,
  moisAvant,
  moisEnLettres,
  montantTaxe,
  regrouperRetenues,
  syntheseTva,
  type FamilleTaxe,
} from './tva.regles';

type Utilisateur = { id: string };
type Client = PrismaTransaction | PrismaService;

const francs = (centimes: number) => centimes / 100;
const decimal = (centimes: number) => (centimes / 100).toFixed(2);
/** Un montant signé de la base en centimes (`depuisDecimal` ne lit pas le signe). */
const centimesSignes = (v: { toString(): string }) =>
  Math.round(Number(v.toString()) * 100);

/** Les comptes proposés pour la liquidation quand aucune n'a encore été faite : ceux du plan SYSCOHADA. */
const COMPTE_TVA_DUE = '4441';
const COMPTE_CREDIT_TVA = '4449';

const ORIGINE = 'liquidation_tva';

/**
 * Les pièces dont la taxe compte dans l'état du mois : validées, datées du mois, hors à-nouveaux (des soldes, pas des
 * opérations) et hors liquidations de TVA (et leurs contre-passations), qui ne font que solder les comptes.
 */
const piecesDuMois = (du: Date, au: Date): Prisma.PieceComptableWhereInput => ({
  statut: 'validee',
  date: { gte: du, lte: au },
  journal: { type: { not: 'a_nouveaux' } },
  origine: { not: ORIGINE },
  NOT: { contrePasseDe: { is: { origine: ORIGINE } } },
});

const SELECTION_LIGNE = {
  id: true,
  compteNumero: true,
  debit: true,
  credit: true,
  tiers: { select: { code: true, intitule: true } },
  piece: {
    select: {
      id: true,
      date: true,
      numero: true,
      libelle: true,
      reference: true,
      journal: { select: { code: true } },
      exercice: { select: { code: true } },
      lignes: {
        select: {
          compteNumero: true,
          debit: true,
          credit: true,
          tiers: { select: { code: true, intitule: true } },
        },
        orderBy: { ordre: 'asc' },
      },
    },
  },
} satisfies Prisma.LigneEcritureSelect;

/**
 * La TVA et les retenues à la source, depuis la comptabilité. L'état d'un mois se lit sur les mouvements des comptes
 * 443 (TVA collectée), 445 (TVA déductible) et 447 (retenues) ; la liquidation solde la TVA du mois sur la TVA due ou
 * le crédit de TVA à reporter, par une pièce validée conservée.
 */
@Injectable()
export class TvaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly pieces: PiecesService,
    private readonly societe: CompanyProfileService,
  ) {}

  // ---------------------------------------------------------------- lecture

  /** L'état de TVA et des retenues du mois, la liquidation faite s'il y en a une, et de quoi la faire sinon. */
  async etat(mois: string) {
    const b = this.bornes(mois);
    const parametres = await this.parametres();
    const calcul = await this.calcul(
      this.prisma,
      mois,
      parametres.compteCredit,
    );
    const liquidation = await this.liquidation(mois);
    const precedent = await this.prisma.liquidationTva.findUnique({
      where: { mois: lireJour(bornesMois(moisAvant(mois))!.du)! },
      select: {
        piece: { select: { contrePassePar: { select: { id: true } } } },
      },
    });
    const brouillard = await this.prisma.pieceComptable.count({
      where: {
        statut: 'brouillard',
        date: { gte: lireJour(b.du)!, lte: lireJour(b.au)! },
        lignes: {
          some: {
            OR: ['443', '445', '447'].map((p) => ({
              compteNumero: { startsWith: p },
            })),
          },
        },
      },
    });
    const s = calcul.synthese;
    return {
      mois,
      libelleMois: moisEnLettres(mois),
      du: b.du,
      au: b.au,
      comptes: calcul.comptes,
      detail: calcul.detail,
      synthese: {
        tvaCollectee: francs(s.tvaCollectee),
        tvaDeductible: francs(s.tvaDeductible),
        creditAnterieur: francs(s.creditAnterieur),
        tvaDue: francs(s.tvaDue),
        creditAReporter: francs(s.creditAReporter),
      },
      declaration: calcul.declaration,
      retenues: calcul.retenues,
      brouillard,
      precedentLiquide: !!precedent && !precedent.piece.contrePassePar,
      liquidation: liquidation && {
        ...liquidation,
        // Des pièces passées depuis : la liquidation ne dit plus tout le mois.
        aJour:
          liquidation.annulee ||
          (liquidation.tvaCollectee === francs(s.tvaCollectee) &&
            liquidation.tvaDeductible === francs(s.tvaDeductible) &&
            liquidation.creditAnterieur === francs(s.creditAnterieur)),
      },
      parametres,
    };
  }

  // ---------------------------------------------------------------- liquidation

  /**
   * Liquide la TVA du mois : une pièce validée, dans le journal choisi, au dernier jour du mois (ou à la date donnée,
   * dans le mois), qui solde la TVA collectée et déductible du mois sur la TVA due ou le crédit à reporter. Une seule
   * par mois : pour la refaire, contre-passer d'abord la pièce.
   */
  async liquider(
    dto: {
      mois: string;
      journalId: string;
      compteDue: string;
      compteCredit: string;
      date?: string;
    },
    user: Utilisateur,
  ) {
    const b = this.bornes(dto.mois);
    const date = dto.date ?? b.au;
    if (date < b.du || date > b.au)
      throw new BadRequestException(
        `La liquidation de ${moisEnLettres(dto.mois)} se date dans le mois : entre le ${b.du.split('-').reverse().join('/')} et le ${b.au.split('-').reverse().join('/')}.`,
      );
    const compteDue = normaliserNumero(dto.compteDue);
    const compteCredit = normaliserNumero(dto.compteCredit);
    if (!compteDue || !compteCredit || compteDue === compteCredit)
      throw new BadRequestException(
        'Choisissez deux comptes différents : la TVA due et le crédit de TVA à reporter.',
      );
    if (familleCompte(compteDue) || familleCompte(compteCredit))
      throw new BadRequestException(
        'La TVA due et le crédit de TVA ne vont pas sur un compte de TVA collectée, déductible ou de retenue (443, 445, 447) : prenez par exemple 4441 et 4449.',
      );
    const journal = await this.prisma.journalComptable.findUnique({
      where: { id: dto.journalId },
      select: { id: true, code: true, type: true, statut: true },
    });
    if (!journal || journal.type !== 'operations_diverses')
      throw new BadRequestException(
        'La liquidation se passe dans un journal d’opérations diverses.',
      );

    const resultat = await this.prisma.$transaction(async (tx) => {
      // Deux liquidations simultanées du même mois : la seconde attend, puis trouve la première.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`liquidation_tva:${dto.mois}`}))`;
      const deja = await tx.liquidationTva.findUnique({
        where: { mois: lireJour(b.du)! },
        select: {
          id: true,
          piece: {
            select: {
              numero: true,
              journal: { select: { code: true } },
              exercice: { select: { code: true } },
              contrePassePar: { select: { id: true } },
            },
          },
        },
      });
      if (deja && !deja.piece.contrePassePar)
        throw new ConflictException(
          `La TVA de ${moisEnLettres(dto.mois)} est déjà liquidée (pièce ${this.numero(deja.piece)}) : contre-passez-la pour la refaire.`,
        );
      const c = await this.calcul(tx, dto.mois, compteCredit);
      const libelle = `Liquidation de la TVA de ${moisEnLettres(dto.mois)}`;
      let lignes;
      try {
        lignes = lignesLiquidation({
          collectee: c.parCompte('collectee'),
          deductible: c.parCompte('deductible'),
          creditAnterieur: c.synthese.creditAnterieur,
          compteDue,
          compteCredit,
          libelle,
        });
      } catch (e) {
        throw new BadRequestException((e as Error).message);
      }
      const piece = await this.pieces.creerValidee(
        tx,
        {
          journalId: journal.id,
          date: lireJour(date)!,
          libelle,
          reference: `TVA ${dto.mois}`,
          lignes: lignes.map((l) => ({
            compteNumero: l.compteNumero,
            tiersCode: null,
            sectionCode: null,
            libelle: l.libelle,
            debit: l.debit,
            credit: l.credit,
          })),
          origine: ORIGINE,
        },
        user.id,
      );
      const s = c.synthese;
      const donnees = {
        pieceId: piece.id,
        tvaCollectee: decimal(s.tvaCollectee),
        tvaDeductible: decimal(s.tvaDeductible),
        creditAnterieur: decimal(s.creditAnterieur),
        tvaDue: decimal(s.tvaDue),
        creditAReporter: decimal(s.creditAReporter),
        detail: {
          journal: journal.code,
          compteDue,
          compteCredit,
          comptes: [
            ...c.parCompte('collectee').map((x) => ({
              ...x,
              famille: 'collectee',
              montant: francs(x.montant),
            })),
            ...c.parCompte('deductible').map((x) => ({
              ...x,
              famille: 'deductible',
              montant: francs(x.montant),
            })),
          ],
        },
        createdById: user.id,
      };
      await tx.liquidationTva.upsert({
        where: { mois: lireJour(b.du)! },
        create: { mois: lireJour(b.du)!, ...donnees },
        update: donnees,
      });
      return { piece, synthese: s, refaite: !!deja };
    });
    await this.audit.record({
      userId: user.id,
      action: 'comptabilite.tva.liquidee',
      entityType: 'LiquidationTva',
      entityId: dto.mois,
      newValue: {
        piece: resultat.piece.numero,
        tvaDue: francs(resultat.synthese.tvaDue),
        creditAReporter: francs(resultat.synthese.creditAReporter),
        refaite: resultat.refaite,
      },
    });
    return {
      pieceId: resultat.piece.id,
      numero: resultat.piece.numero,
      tvaDue: francs(resultat.synthese.tvaDue),
      creditAReporter: francs(resultat.synthese.creditAReporter),
    };
  }

  // ---------------------------------------------------------------- éditions

  async pdf(mois: string, user: Utilisateur) {
    const etat = await this.etat(mois);
    const contenu = renderTva(
      etat,
      await this.periode(etat.du, etat.au),
      await this.societe.getSociete(),
    );
    await this.tracerExport(user, mois, 'pdf');
    return { nom: `tva-${mois}.pdf`, type: 'application/pdf', contenu };
  }

  async excel(mois: string, user: Utilisateur) {
    const etat = await this.etat(mois);
    const contenu = await excelTva(etat, await this.periode(etat.du, etat.au));
    await this.tracerExport(user, mois, 'excel');
    return {
      nom: `tva-${mois}.xlsx`,
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      contenu,
    };
  }

  // ---------------------------------------------------------------- calcul

  /**
   * La TVA et les retenues du mois, depuis les lignes des comptes 443, 445 et 447. Le crédit antérieur est le solde
   * débiteur du compte de crédit de TVA à la veille du mois.
   */
  private async calcul(
    client: Client,
    mois: string,
    compteCredit: string | null,
  ) {
    const b = this.bornes(mois);
    const du = lireJour(b.du)!;
    const au = lireJour(b.au)!;
    const lignes = await client.ligneEcriture.findMany({
      where: {
        piece: piecesDuMois(du, au),
        OR: ['443', '445', '447'].map((p) => ({
          compteNumero: { startsWith: p },
        })),
      },
      select: SELECTION_LIGNE,
      orderBy: [
        { piece: { date: 'asc' } },
        { piece: { numero: 'asc' } },
        { ordre: 'asc' },
      ],
    });
    const intitules = new Map(
      (
        await client.compteGeneral.findMany({
          where: {
            numero: { in: [...new Set(lignes.map((l) => l.compteNumero))] },
          },
          select: { numero: true, intitule: true },
        })
      ).map((c) => [c.numero, c.intitule]),
    );
    const codes = await client.codeTaxe.findMany({
      select: { code: true, taux: true, compteNumero: true, statut: true },
      orderBy: { code: 'asc' },
    });

    // ---- TVA : une ligne de détail par pièce et par compte ; la base de la pièce va à son premier compte de TVA.
    const comptes = new Map<
      string,
      {
        numero: string;
        famille: FamilleTaxe;
        tva: number;
        base: number;
        pieces: Set<string>;
      }
    >();
    const detail: Array<{
      pieceId: string;
      piece: string;
      date: string;
      libelle: string;
      reference: string | null;
      tiers: { code: string; intitule: string } | null;
      compteNumero: string;
      famille: 'collectee' | 'deductible';
      base: number;
      tva: number;
    }> = [];
    const baseDonnee = new Set<string>();
    const retenues: Array<{
      piece: string;
      date: string;
      libelle: string;
      compteNumero: string;
      tiers: { code: string; intitule: string } | null;
      retenu: number;
      verse: number;
    }> = [];

    for (const l of lignes) {
      const famille = familleCompte(l.compteNumero)!;
      const debit = depuisDecimal(l.debit);
      const credit = depuisDecimal(l.credit);
      const tiers =
        l.tiers ?? l.piece.lignes.find((x) => x.tiers)?.tiers ?? null;
      if (famille === 'retenue') {
        retenues.push({
          piece: this.numero(l.piece),
          date: isoJour(l.piece.date),
          libelle: l.piece.libelle,
          compteNumero: l.compteNumero,
          tiers,
          retenu: credit,
          verse: debit,
        });
        continue;
      }
      const tva = montantTaxe(famille, debit, credit);
      const cle = `${l.piece.id}:${famille}`;
      const base = baseDonnee.has(cle)
        ? 0
        : baseHorsTaxe(
            famille,
            l.piece.lignes.map((x) => ({
              compteNumero: x.compteNumero,
              debit: depuisDecimal(x.debit),
              credit: depuisDecimal(x.credit),
            })),
          );
      baseDonnee.add(cle);
      let c = comptes.get(l.compteNumero);
      if (!c) {
        c = {
          numero: l.compteNumero,
          famille,
          tva: 0,
          base: 0,
          pieces: new Set(),
        };
        comptes.set(l.compteNumero, c);
      }
      c.tva += tva;
      c.base += base;
      c.pieces.add(l.piece.id);
      detail.push({
        pieceId: l.piece.id,
        piece: this.numero(l.piece),
        date: isoJour(l.piece.date),
        libelle: l.piece.libelle,
        reference: l.piece.reference,
        tiers,
        compteNumero: l.compteNumero,
        famille,
        base: francs(base),
        tva: francs(tva),
      });
    }

    const tri = [...comptes.values()].sort((a, b) =>
      a.numero.localeCompare(b.numero),
    );
    const somme = (f: FamilleTaxe, champ: 'tva' | 'base') =>
      tri.filter((c) => c.famille === f).reduce((t, c) => t + c[champ], 0);

    // ---- Crédit de TVA du mois précédent : le solde débiteur du compte de crédit à la veille du mois.
    let creditAnterieur = 0;
    if (compteCredit) {
      const solde = await client.ligneEcriture.aggregate({
        where: {
          compteNumero: compteCredit,
          piece: { statut: 'validee', date: { lt: du } },
        },
        _sum: { debit: true, credit: true },
      });
      creditAnterieur =
        centimesSignes(solde._sum.debit ?? 0) -
        centimesSignes(solde._sum.credit ?? 0);
    }
    const synthese = syntheseTva({
      tvaCollectee: somme('collectee', 'tva'),
      tvaDeductible: somme('deductible', 'tva'),
      creditAnterieur,
    });
    const deductibleImmobilisations = tri
      .filter((c) => c.famille === 'deductible' && c.numero.startsWith('4451'))
      .reduce((t, c) => t + c.tva, 0);

    const natures = regrouperRetenues(retenues);
    return {
      synthese,
      parCompte: (f: 'collectee' | 'deductible') =>
        tri
          .filter((c) => c.famille === f && c.tva !== 0)
          .map((c) => ({ compteNumero: c.numero, montant: c.tva })),
      comptes: tri.map((c) => ({
        numero: c.numero,
        intitule: intitules.get(c.numero) ?? '',
        famille: c.famille as 'collectee' | 'deductible',
        tva: francs(c.tva),
        base: francs(c.base),
        pieces: c.pieces.size,
        codes: codes
          .filter((x) => x.compteNumero === c.numero)
          .map((x) => ({
            code: x.code,
            taux: Number(x.taux),
            actif: x.statut === 'actif',
          })),
      })),
      detail,
      declaration: {
        baseCollectee: francs(somme('collectee', 'base')),
        tvaCollectee: francs(synthese.tvaCollectee),
        baseDeductible: francs(somme('deductible', 'base')),
        deductibleImmobilisations: francs(deductibleImmobilisations),
        deductibleAutres: francs(
          synthese.tvaDeductible - deductibleImmobilisations,
        ),
        creditAnterieur: francs(synthese.creditAnterieur),
        tvaDue: francs(synthese.tvaDue),
        creditAReporter: francs(synthese.creditAReporter),
      },
      retenues: {
        totalRetenu: francs(natures.reduce((t, n) => t + n.retenu, 0)),
        totalVerse: francs(natures.reduce((t, n) => t + n.verse, 0)),
        natures: natures.map((n) => ({
          compteNumero: n.compteNumero,
          intitule: intitules.get(n.compteNumero) ?? '',
          retenu: francs(n.retenu),
          verse: francs(n.verse),
          beneficiaires: n.beneficiaires.map((x) => ({
            tiers: x.tiers,
            retenu: francs(x.retenu),
            verse: francs(x.verse),
            lignes: x.lignes,
          })),
        })),
        detail: retenues.map((r) => ({
          ...r,
          retenu: francs(r.retenu),
          verse: francs(r.verse),
        })),
      },
    };
  }

  // ---------------------------------------------------------------- outils

  /** La liquidation conservée du mois, avec sa pièce ; « annulée » si la pièce a été contre-passée. */
  private async liquidation(mois: string) {
    const l = await this.prisma.liquidationTva.findUnique({
      where: { mois: lireJour(this.bornes(mois).du)! },
      include: {
        piece: {
          select: {
            id: true,
            date: true,
            numero: true,
            journal: { select: { code: true } },
            exercice: { select: { code: true } },
            contrePassePar: {
              select: {
                id: true,
                numero: true,
                journal: { select: { code: true } },
                exercice: { select: { code: true } },
              },
            },
          },
        },
      },
    });
    if (!l) return null;
    const cp = l.piece.contrePassePar;
    return {
      id: l.id,
      pieceId: l.piece.id,
      piece: this.numero(l.piece),
      date: isoJour(l.piece.date),
      tvaCollectee: Number(l.tvaCollectee),
      tvaDeductible: Number(l.tvaDeductible),
      creditAnterieur: Number(l.creditAnterieur),
      tvaDue: Number(l.tvaDue),
      creditAReporter: Number(l.creditAReporter),
      liquideeLe: l.updatedAt.toISOString(),
      annulee: !!cp,
      contrePassation: cp ? { id: cp.id, piece: this.numero(cp) } : null,
    };
  }

  /**
   * Les comptes et le journal proposés : ceux de la dernière liquidation ; sinon 4441 et 4449 s'ils sont au plan, et le
   * journal OD (à défaut, le premier journal d'opérations diverses actif).
   */
  private async parametres() {
    const journaux = await this.prisma.journalComptable.findMany({
      where: { type: 'operations_diverses', statut: 'actif' },
      select: { id: true, code: true, intitule: true },
      orderBy: { code: 'asc' },
    });
    const derniere = await this.prisma.liquidationTva.findFirst({
      orderBy: { mois: 'desc' },
      select: { detail: true, piece: { select: { journalId: true } } },
    });
    const d = derniere?.detail as
      { compteDue?: string; compteCredit?: string } | undefined;
    const auPlan = new Set(
      (
        await this.prisma.compteGeneral.findMany({
          where: { numero: { in: [COMPTE_TVA_DUE, COMPTE_CREDIT_TVA] } },
          select: { numero: true },
        })
      ).map((c) => c.numero),
    );
    const journalId =
      journaux.find((j) => j.id === derniere?.piece.journalId)?.id ??
      journaux.find((j) => j.code === 'OD')?.id ??
      journaux[0]?.id ??
      null;
    const compteDue =
      d?.compteDue ?? (auPlan.has(COMPTE_TVA_DUE) ? COMPTE_TVA_DUE : null);
    const compteCredit =
      d?.compteCredit ??
      (auPlan.has(COMPTE_CREDIT_TVA) ? COMPTE_CREDIT_TVA : null);
    // Les deux comptes proposés, avec leur intitulé, pour les afficher dans le formulaire.
    const comptes = await this.prisma.compteGeneral.findMany({
      where: {
        numero: { in: [compteDue, compteCredit].filter((c) => c !== null) },
      },
      select: { numero: true, intitule: true, statut: true },
    });
    return { journaux, journalId, compteDue, compteCredit, comptes };
  }

  private async periode(du: string, au: string): Promise<PeriodeEtat> {
    const exercice = await this.prisma.exerciceComptable.findFirst({
      where: { debut: { lte: lireJour(au)! }, fin: { gte: lireJour(au)! } },
      select: { id: true, code: true, libelle: true, debut: true, fin: true },
    });
    return {
      exercice: {
        id: exercice?.id ?? '',
        code: exercice?.code ?? au.slice(0, 4),
        libelle: exercice?.libelle ?? '',
        debut: exercice ? isoJour(exercice.debut) : du,
        fin: exercice ? isoJour(exercice.fin) : au,
      },
      du,
      au,
      brouillard: false,
    };
  }

  private bornes(mois: string) {
    const b = bornesMois(mois);
    if (!b) throw new BadRequestException('Le mois s’écrit AAAA-MM.');
    return b;
  }

  private numero(p: {
    numero: number | null;
    journal: { code: string };
    exercice: { code: string };
  }): string {
    return p.numero === null
      ? 'brouillard'
      : numeroPiece(p.journal.code, p.exercice.code, p.numero);
  }

  private async tracerExport(user: Utilisateur, mois: string, format: string) {
    await this.audit.record({
      userId: user.id,
      action: 'comptabilite.tva.exported',
      entityType: 'LiquidationTva',
      entityId: mois,
      newValue: { format },
    });
  }
}

export type EtatTva = Awaited<ReturnType<TvaService['etat']>>;
