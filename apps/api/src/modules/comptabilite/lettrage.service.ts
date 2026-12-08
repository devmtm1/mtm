import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  PrismaService,
  type PrismaTransaction,
} from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { isoJour } from './comptabilite.regles';
import { normaliserNumero } from './comptes.regles';
import {
  TRANCHES,
  codeLettrage,
  erreurLettrage,
  estSoldee,
  propositionsLettrage,
  ventilation,
  type Tranche,
} from './lettrage.regles';
import { depuisDecimal, numeroPiece } from './pieces.regles';

type Utilisateur = { id: string };

const francs = (centimes: number) => centimes / 100;
const aujourdhui = () => new Date().toISOString().slice(0, 10);

/** Une ligne d'écriture telle que le lettrage la lit. */
const SELECTION_LIGNE = {
  id: true,
  compteNumero: true,
  tiersId: true,
  libelle: true,
  debit: true,
  credit: true,
  echeance: true,
  piece: {
    select: {
      id: true,
      date: true,
      statut: true,
      numero: true,
      reference: true,
      journal: { select: { code: true } },
      exercice: { select: { code: true } },
    },
  },
  lettrage: {
    select: {
      lettrage: { select: { id: true, numero: true, complet: true } },
    },
  },
} as const;

/**
 * Le lettrage et le suivi des tiers (étape 11). Lettrer rapproche des lignes validées d'un même compte et d'un même
 * tiers (une facture et son règlement, un loyer appelé et son encaissement) ; les lignes non lettrées sont ce qui reste
 * dû, et la balance âgée les classe par ancienneté. Les écritures ne sont jamais touchées : un lettrage est rangé à
 * part, et délettrer le supprime.
 */
@Injectable()
export class LettrageService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ---------------------------------------------------------------- lecture

  /** Les comptes lettrables qui ont des écritures validées, pour choisir quoi lettrer. */
  async comptes() {
    const comptes = await this.prisma.compteGeneral.findMany({
      where: {
        lettrable: true,
        lignes: { some: { piece: { statut: 'validee' } } },
      },
      select: { numero: true, intitule: true, collectif: true },
      orderBy: { numero: 'asc' },
    });
    return comptes;
  }

  /** Les tiers d'un compte collectif qui ont des écritures validées, avec ce qui leur reste à lettrer. */
  async tiersDuCompte(numeroSaisi: string) {
    const numero = normaliserNumero(numeroSaisi);
    const ouvertes = {
      compteNumero: numero,
      tiersId: { not: null },
      piece: { statut: 'validee' },
    } as const;
    const [tous, restants] = await Promise.all([
      this.prisma.ligneEcriture.groupBy({
        by: ['tiersId'],
        where: ouvertes,
        _count: { _all: true },
      }),
      this.prisma.ligneEcriture.groupBy({
        by: ['tiersId'],
        where: {
          ...ouvertes,
          OR: [
            { lettrage: null },
            { lettrage: { lettrage: { complet: false } } },
          ],
        },
        _sum: { debit: true, credit: true },
        _count: { _all: true },
      }),
    ]);
    const parTiers = new Map(restants.map((r) => [r.tiersId, r]));
    const tiers = await this.prisma.compteTiers.findMany({
      where: { id: { in: tous.map((t) => t.tiersId!) } },
      select: { id: true, code: true, intitule: true, type: true },
      orderBy: { code: 'asc' },
    });
    return tiers.map((t) => {
      const r = parTiers.get(t.id);
      return {
        code: t.code,
        intitule: t.intitule,
        type: t.type,
        lignesOuvertes: r?._count._all ?? 0,
        nonLettre: francs(
          depuisDecimal(r?._sum.debit ?? 0) -
            depuisDecimal(r?._sum.credit ?? 0),
        ),
      };
    });
  }

  /** Les lignes validées d'un compte (et d'un tiers, sur un compte collectif), avec leur lettrage. */
  async lignes(f: {
    compteNumero: string;
    tiersCode?: string | null;
    nonLettrees?: boolean;
  }) {
    const { compte, tiers } = await this.cible(f.compteNumero, f.tiersCode);
    const lignes = await this.prisma.ligneEcriture.findMany({
      where: {
        compteNumero: compte.numero,
        tiersId: tiers?.id ?? null,
        piece: { statut: 'validee' },
        ...(f.nonLettrees
          ? {
              OR: [
                { lettrage: null },
                { lettrage: { lettrage: { complet: false } } },
              ],
            }
          : {}),
      },
      select: SELECTION_LIGNE,
      orderBy: [{ piece: { date: 'asc' } }, { piece: { numero: 'asc' } }],
    });
    const vues = lignes.map((l) => this.vue(l));
    const debit = vues.reduce((t, l) => t + l.debit, 0);
    const credit = vues.reduce((t, l) => t + l.credit, 0);
    const ouvertes = vues.filter((l) => !l.lettrage?.complet);
    return {
      compte: {
        numero: compte.numero,
        intitule: compte.intitule,
        collectif: compte.collectif,
        lettrable: compte.lettrable,
      },
      tiers: tiers && { code: tiers.code, intitule: tiers.intitule },
      lignes: vues,
      totaux: {
        debit,
        credit,
        solde: Math.round((debit - credit) * 100) / 100,
        nonLettre:
          Math.round(
            ouvertes.reduce((t, l) => t + l.debit - l.credit, 0) * 100,
          ) / 100,
      },
    };
  }

  // ---------------------------------------------------------------- lettrer

  /** Lettre une sélection : complète si elle est soldée, partielle sinon. */
  async lettrer(ligneIds: string[], user: Utilisateur) {
    const ids = [...new Set(ligneIds)];
    const lettrage = await this.prisma.$transaction(async (tx) => {
      const lignes = await tx.ligneEcriture.findMany({
        where: { id: { in: ids } },
        select: {
          id: true,
          compteNumero: true,
          tiersId: true,
          debit: true,
          credit: true,
          compte: { select: { lettrable: true } },
          piece: { select: { statut: true } },
          lettrage: { select: { lettrageId: true } },
        },
      });
      if (lignes.length !== ids.length)
        throw new NotFoundException('Une des lignes n’existe plus.');
      const aControler = lignes.map((l) => ({
        id: l.id,
        compteNumero: l.compteNumero,
        tiersId: l.tiersId,
        validee: l.piece.statut === 'validee',
        dejaLettree: !!l.lettrage,
        debit: depuisDecimal(l.debit),
        credit: depuisDecimal(l.credit),
      }));
      const erreur = erreurLettrage(aControler, lignes[0]?.compte ?? null);
      if (erreur) throw new BadRequestException(erreur);
      return this.creer(
        tx,
        lignes[0].compteNumero,
        lignes[0].tiersId,
        ids,
        estSoldee(aControler),
        'manuel',
        user.id,
      );
    });
    await this.tracer(user, 'comptabilite.lettrage.created', lettrage.id, {
      compte: lettrage.compteNumero,
      code: lettrage.code,
      complet: lettrage.complet,
      lignes: ids.length,
    });
    return lettrage;
  }

  /** Délettre : le lettrage disparaît, ses lignes reviennent dans le suivi. Les écritures ne bougent pas. */
  async delettrer(id: string, user: Utilisateur) {
    const lettrage = await this.prisma.lettrageComptable.findUnique({
      where: { id },
      select: {
        compteNumero: true,
        numero: true,
        complet: true,
        _count: { select: { lignes: true } },
      },
    });
    if (!lettrage) throw new NotFoundException('Ce lettrage n’existe plus.');
    await this.prisma.lettrageComptable.delete({ where: { id } });
    await this.tracer(user, 'comptabilite.lettrage.deleted', id, {
      compte: lettrage.compteNumero,
      code: codeLettrage(lettrage.numero, lettrage.complet),
      lignes: lettrage._count.lignes,
    });
    return { delettre: true, lignes: lettrage._count.lignes };
  }

  /**
   * Le lettrage automatique, sur un compte (et un tiers) ou sur tous les comptes lettrables : par référence de pièce,
   * puis par montant. Seuls des groupes soldés sont lettrés ; le reste attend un lettrage manuel.
   */
  async automatique(
    f: { compteNumero?: string | null; tiersCode?: string | null },
    user: Utilisateur,
  ) {
    const cible = f.compteNumero
      ? await this.cible(f.compteNumero, f.tiersCode)
      : null;
    const lignes = await this.prisma.ligneEcriture.findMany({
      where: {
        compte: { lettrable: true },
        piece: { statut: 'validee' },
        lettrage: null,
        ...(cible
          ? {
              compteNumero: cible.compte.numero,
              tiersId: cible.tiers?.id ?? null,
            }
          : {}),
      },
      select: {
        id: true,
        compteNumero: true,
        tiersId: true,
        debit: true,
        credit: true,
        piece: { select: { date: true, reference: true } },
      },
    });
    const groupes = new Map<string, typeof lignes>();
    for (const l of lignes) {
      const cle = `${l.compteNumero}|${l.tiersId ?? ''}`;
      groupes.set(cle, [...(groupes.get(cle) ?? []), l]);
    }
    let lettrages = 0;
    let lettrees = 0;
    for (const groupe of groupes.values()) {
      const propositions = propositionsLettrage(
        groupe.map((l) => ({
          id: l.id,
          date: isoJour(l.piece.date),
          reference: l.piece.reference,
          debit: depuisDecimal(l.debit),
          credit: depuisDecimal(l.credit),
        })),
      );
      if (propositions.length === 0) continue;
      await this.prisma.$transaction(async (tx) => {
        for (const ids of propositions) {
          // Une ligne lettrée entre-temps (deux passages simultanés) : le groupe est laissé de côté.
          const deja = await tx.ligneLettree.count({
            where: { ligneId: { in: ids } },
          });
          if (deja > 0) continue;
          await this.creer(
            tx,
            groupe[0].compteNumero,
            groupe[0].tiersId,
            ids,
            true,
            'automatique',
            user.id,
          );
          lettrages++;
          lettrees += ids.length;
        }
      });
    }
    await this.tracer(user, 'comptabilite.lettrage.automatique', null, {
      compte: cible?.compte.numero ?? 'tous',
      tiers: cible?.tiers?.code ?? null,
      lettrages,
      lignes: lettrees,
    });
    return { lettrages, lignes: lettrees };
  }

  // ---------------------------------------------------------------- balance âgée

  /**
   * La balance âgée des tiers, arrêtée à une date : pour chaque tiers et chaque compte, le solde des pièces validées,
   * ventilé par ancienneté (à échoir, 0-30, 31-60, 61-90, plus de 90 jours). Les lignes d'un lettrage complet sont
   * soldées et sortent du suivi ; le reste est imputé du plus ancien au plus récent. La somme des tranches est le solde.
   * Pour un locataire, les relances de ses baux (gestion locative) sont jointes.
   */
  async balanceAgee(f: { au?: string; type?: string; compteNumero?: string }) {
    const au = f.au ?? aujourdhui();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(au))
      throw new BadRequestException('La date s’écrit AAAA-MM-JJ.');
    const fin = new Date(`${au}T00:00:00.000Z`);
    const lignes = await this.prisma.ligneEcriture.findMany({
      where: {
        tiersId: { not: null },
        piece: { statut: 'validee', date: { lte: fin } },
        ...(f.type ? { tiers: { type: f.type } } : {}),
        ...(f.compteNumero
          ? { compteNumero: normaliserNumero(f.compteNumero) }
          : {}),
      },
      select: {
        compteNumero: true,
        tiersId: true,
        debit: true,
        credit: true,
        echeance: true,
        piece: { select: { date: true } },
        lettrage: {
          select: {
            lettrage: {
              select: {
                complet: true,
                lignes: {
                  select: {
                    ligne: { select: { piece: { select: { date: true } } } },
                  },
                },
              },
            },
          },
        },
      },
    });
    // Un lettrage complet ne solde ses lignes qu'à la date où toutes ses lignes sont passées.
    const lettreeAu = (l: (typeof lignes)[number]) =>
      !!l.lettrage?.lettrage.complet &&
      l.lettrage.lettrage.lignes.every((x) => x.ligne.piece.date <= fin);

    const groupes = new Map<string, typeof lignes>();
    for (const l of lignes) {
      const cle = `${l.tiersId}|${l.compteNumero}`;
      groupes.set(cle, [...(groupes.get(cle) ?? []), l]);
    }
    const ids = [...new Set(lignes.map((l) => l.tiersId!))];
    const tiers = await this.prisma.compteTiers.findMany({
      where: { id: { in: ids } },
      select: {
        id: true,
        code: true,
        intitule: true,
        type: true,
        locataireId: true,
      },
    });
    const parId = new Map(tiers.map((t) => [t.id, t]));
    const relances = await this.relances(
      tiers.map((t) => t.locataireId).filter((x): x is string => !!x),
    );

    const totaux: Record<Tranche | 'solde', number> = {
      solde: 0,
      a_echoir: 0,
      j0_30: 0,
      j31_60: 0,
      j61_90: 0,
      plus_90: 0,
    };
    const lignesBalance = [];
    for (const [cle, groupe] of groupes) {
      const solde = groupe.reduce(
        (t, l) => t + depuisDecimal(l.debit) - depuisDecimal(l.credit),
        0,
      );
      if (solde === 0) continue;
      const v = ventilation(
        groupe
          .filter((l) => !lettreeAu(l))
          .map((l) => ({
            exigible: isoJour(l.echeance ?? l.piece.date),
            debit: depuisDecimal(l.debit),
            credit: depuisDecimal(l.credit),
          })),
        au,
      );
      const t = parId.get(cle.split('|')[0])!;
      totaux.solde += solde;
      for (const { cle: c } of TRANCHES) totaux[c] += v[c];
      lignesBalance.push({
        tiers: { code: t.code, intitule: t.intitule, type: t.type },
        compteNumero: groupe[0].compteNumero,
        solde: francs(solde),
        tranches: Object.fromEntries(
          TRANCHES.map(({ cle: c }) => [c, francs(v[c])]),
        ) as Record<Tranche, number>,
        relances: t.locataireId ? (relances.get(t.locataireId) ?? null) : null,
      });
    }
    lignesBalance.sort(
      (a, b) =>
        a.compteNumero.localeCompare(b.compteNumero) ||
        a.tiers.code.localeCompare(b.tiers.code),
    );
    return {
      au,
      tranches: TRANCHES,
      lignes: lignesBalance,
      totaux: Object.fromEntries(
        Object.entries(totaux).map(([k, v]) => [k, francs(v)]),
      ) as Record<Tranche | 'solde', number>,
    };
  }

  // ---------------------------------------------------------------- outils

  /** Le compte (lettrable ou non) et le tiers : sur un compte collectif, le tiers est obligatoire. */
  private async cible(numeroSaisi: string, tiersCode?: string | null) {
    const numero = normaliserNumero(numeroSaisi);
    const compte = await this.prisma.compteGeneral.findUnique({
      where: { numero },
      select: {
        numero: true,
        intitule: true,
        collectif: true,
        lettrable: true,
      },
    });
    if (!compte)
      throw new NotFoundException(`Le compte ${numero} n’existe pas.`);
    const code = tiersCode?.trim().toUpperCase() || null;
    if (compte.collectif && !code)
      throw new BadRequestException(
        `Le compte ${numero} est un compte de tiers : choisissez le tiers.`,
      );
    const tiers = code
      ? await this.prisma.compteTiers.findUnique({
          where: { code },
          select: { id: true, code: true, intitule: true },
        })
      : null;
    if (code && !tiers)
      throw new NotFoundException(`Le tiers ${code} n’existe pas.`);
    return { compte, tiers };
  }

  /** Crée un lettrage et lui donne le code suivant du compte et du tiers (deux lettrages simultanés attendent). */
  private async creer(
    tx: PrismaTransaction,
    compteNumero: string,
    tiersId: string | null,
    ligneIds: string[],
    complet: boolean,
    mode: 'manuel' | 'automatique',
    createdById: string,
  ) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`lettrage|${compteNumero}|${tiersId ?? ''}`}))`;
    const dernier = await tx.lettrageComptable.aggregate({
      where: { compteNumero, tiersId },
      _max: { numero: true },
    });
    const numero = (dernier._max.numero ?? 0) + 1;
    const lettrage = await tx.lettrageComptable.create({
      data: {
        compteNumero,
        tiersId,
        numero,
        complet,
        mode,
        createdById,
        lignes: { create: ligneIds.map((ligneId) => ({ ligneId })) },
      },
    });
    return {
      id: lettrage.id,
      compteNumero,
      code: codeLettrage(numero, complet),
      complet,
    };
  }

  /** Les relances de loyer des locataires, d'après leurs baux : envoyées, à envoyer, et la dernière. */
  private async relances(locataireIds: string[]) {
    const m = new Map<
      string,
      { envoyees: number; aEnvoyer: number; derniere: string | null }
    >();
    if (locataireIds.length === 0) return m;
    const relances = await this.prisma.relanceLoyer.findMany({
      where: {
        bailLocatif: { locataireId: { in: locataireIds } },
        statut: { in: ['a_envoyer', 'envoyee'] },
      },
      select: {
        statut: true,
        envoyeeLe: true,
        bailLocatif: { select: { locataireId: true } },
      },
    });
    for (const r of relances) {
      const id = r.bailLocatif.locataireId;
      const x = m.get(id) ?? { envoyees: 0, aEnvoyer: 0, derniere: null };
      if (r.statut === 'envoyee') {
        x.envoyees++;
        const jour = r.envoyeeLe ? isoJour(r.envoyeeLe) : null;
        if (jour && (!x.derniere || jour > x.derniere)) x.derniere = jour;
      } else x.aEnvoyer++;
      m.set(id, x);
    }
    return m;
  }

  private vue(l: {
    id: string;
    libelle: string;
    debit: { toString(): string };
    credit: { toString(): string };
    echeance: Date | null;
    piece: {
      id: string;
      date: Date;
      numero: number | null;
      reference: string | null;
      journal: { code: string };
      exercice: { code: string };
    };
    lettrage: {
      lettrage: { id: string; numero: number; complet: boolean };
    } | null;
  }) {
    const lettrage = l.lettrage?.lettrage;
    return {
      id: l.id,
      date: isoJour(l.piece.date),
      echeance: l.echeance ? isoJour(l.echeance) : null,
      pieceId: l.piece.id,
      piece:
        l.piece.numero === null
          ? null
          : numeroPiece(
              l.piece.journal.code,
              l.piece.exercice.code,
              l.piece.numero,
            ),
      reference: l.piece.reference,
      libelle: l.libelle,
      debit: Number(l.debit),
      credit: Number(l.credit),
      lettrage: lettrage
        ? {
            id: lettrage.id,
            code: codeLettrage(lettrage.numero, lettrage.complet),
            complet: lettrage.complet,
          }
        : null,
    };
  }

  private async tracer(
    user: Utilisateur,
    action: string,
    entityId: string | null,
    valeur: Record<string, unknown>,
  ) {
    await this.audit.record({
      userId: user.id,
      action,
      entityType: 'LettrageComptable',
      entityId: entityId ?? undefined,
      newValue: valeur,
    });
  }
}
