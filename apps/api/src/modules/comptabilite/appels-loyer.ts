import { Injectable } from '@nestjs/common';
import {
  PrismaService,
  type PrismaTransaction,
} from '../../database/prisma.service';
import { compteTiersDe } from './comptabilisation.outils';
import { derniereVersion, type CompteLigne } from './comptabilisation.regles';
import {
  deposerAnnulation,
  deposerVersion,
  type EvenementADeposer,
} from './evenements.depot';
import { TiersService } from './tiers.service';

type Client = PrismaService | PrismaTransaction;

/** L'appel des loyers, quand la règle « Appel de loyer » a son compte d'attente et sa date de départ. */
export interface ModeAppel {
  compteNumero: string;
  collectif: boolean;
  tiersCode: string | null;
  sectionCode: string | null;
  journalId: string | null;
  depuis: Date;
}

export async function modeAppel(client: Client): Promise<ModeAppel | null> {
  const r = await client.regleComptabilisation.findUnique({
    where: { code: 'appel_loyer' },
    include: {
      compte: { select: { numero: true, collectif: true } },
      tiers: { select: { code: true } },
      section: { select: { code: true } },
    },
  });
  if (!r?.compte || !r.depuis) return null;
  return {
    compteNumero: r.compte.numero,
    collectif: r.compte.collectif,
    tiersCode: r.tiers?.code ?? null,
    sectionCode: r.section?.code ?? null,
    journalId: r.journalId,
    depuis: r.depuis,
  };
}

/**
 * Un encaissement de loyer solde un loyer appelé quand son échéance tombe à partir de la date de départ de l'appel.
 * Sans échéance désignée (le versement est imputé sur les plus anciennes), c'est sa date qui compte : à la mise en
 * route, un versement d'après la date de départ qui paierait un loyer d'avant se corrige par une opération diverse.
 */
export function estAppelee(
  mode: ModeAppel | null,
  paiement: {
    type: string;
    datePaiement: Date;
    echeance: { dateEcheance: Date } | null;
  },
): boolean {
  if (!mode || paiement.type === 'regularisation') return false;
  return (
    (paiement.echeance?.dateEcheance ?? paiement.datePaiement) >= mode.depuis
  );
}

/**
 * La référence commune à l'appel d'un loyer et à son encaissement, « B-2026-0001 12/2026 » : le lettrage automatique
 * les rapproche par elle.
 */
export function referenceAppel(bail: string, periode: Date): string {
  const mois = String(periode.getUTCMonth() + 1).padStart(2, '0');
  return `${bail} ${mois}/${periode.getUTCFullYear()}`;
}

/**
 * Le compte d'attente des loyers appelés. S'il est collectif (un 471 suivi par mandant), il porte le propriétaire du
 * bien, sauf si la règle impose un tiers.
 */
export async function compteAttente(
  tiers: TiersService,
  tx: PrismaTransaction,
  mode: ModeAppel,
  proprietaireId: string,
): Promise<CompteLigne> {
  let tiersCode = mode.tiersCode;
  if (mode.collectif && !tiersCode)
    tiersCode = (await compteTiersDe(tiers, tx, 'proprietaire', proprietaireId))
      .tiersCode!;
  return {
    compteNumero: mode.compteNumero,
    tiersCode: mode.collectif ? tiersCode : null,
    sectionCode: mode.sectionCode,
  };
}

const BASE = 'emission';

/**
 * Dépose les appels des loyers : chaque échéance arrivée à terme depuis la date de départ reçoit son événement ; une
 * échéance dont le loyer a changé reçoit une nouvelle version (l'ancienne sera contre-passée), une échéance annulée
 * l'annulation de son appel. Rejouer ne dépose rien de plus.
 */
@Injectable()
export class AppelsLoyerService {
  constructor(private readonly prisma: PrismaService) {}

  /** Les appels à déposer d'une période (bornes incluse, exclue), ou jusqu'à aujourd'hui. */
  async aDeposer(bornes: { debut?: Date; fin?: Date } = {}): Promise<{
    versions: EvenementADeposer[];
    annulations: EvenementADeposer[];
  }> {
    const vide = { versions: [], annulations: [] };
    const mode = await modeAppel(this.prisma);
    if (!mode) return vide;
    const finDuJour = new Date();
    finDuJour.setUTCHours(23, 59, 59, 999);
    const debut =
      bornes.debut && bornes.debut > mode.depuis ? bornes.debut : mode.depuis;
    const echeances = await this.prisma.echeanceLoyer.findMany({
      where: {
        dateEcheance: {
          gte: debut,
          ...(bornes.fin ? { lt: bornes.fin } : {}),
          lte: finDuJour,
        },
        montantPrevu: { gt: 0 },
      },
      select: {
        id: true,
        periode: true,
        dateEcheance: true,
        montantPrevu: true,
        statut: true,
        bailLocatif: { select: { referenceInterne: true } },
      },
    });
    if (echeances.length === 0) return vide;
    const evenements = await this.prisma.evenementComptable.findMany({
      where: {
        source: 'appel_loyer',
        sourceId: { in: echeances.map((e) => e.id) },
      },
      select: { sourceId: true, type: true, montant: true },
      orderBy: { createdAt: 'asc' },
    });
    const parEcheance = new Map<string, { type: string; montant: number }[]>();
    for (const ev of evenements)
      parEcheance.set(ev.sourceId, [
        ...(parEcheance.get(ev.sourceId) ?? []),
        { type: ev.type, montant: Number(ev.montant) },
      ]);

    const versions: EvenementADeposer[] = [];
    const annulations: EvenementADeposer[] = [];
    for (const e of echeances) {
      const deposes = parEcheance.get(e.id) ?? [];
      const types = deposes.map((d) => d.type);
      const n = derniereVersion(types, BASE);
      const active = n > 0 && !types.includes(`annulation-${n}`);
      const ref = referenceAppel(e.bailLocatif.referenceInterne, e.periode);
      const evenement: EvenementADeposer = {
        source: 'appel_loyer',
        sourceId: e.id,
        type: BASE,
        // Le premier appel est daté de l'échéance ; une correction, du jour où elle est constatée.
        date: n === 0 ? e.dateEcheance : new Date(),
        libelle: `Appel de loyer — ${ref}`,
        montant: e.montantPrevu,
      };
      if (e.statut === 'annulee') {
        if (active) annulations.push({ ...evenement, date: new Date() });
        continue;
      }
      const derniere = deposes.find(
        (d) => d.type === (n <= 1 ? BASE : `${BASE}-${n}`),
      );
      if (active && derniere?.montant === Number(e.montantPrevu)) continue;
      versions.push(evenement);
    }
    return { versions, annulations };
  }

  /** Dépose ce qui manque ; renvoie le nombre d'événements déposés. */
  async deposer(bornes: { debut?: Date; fin?: Date } = {}): Promise<number> {
    const { versions, annulations } = await this.aDeposer(bornes);
    if (versions.length === 0 && annulations.length === 0) return 0;
    await this.prisma.$transaction(
      async (tx) => {
        for (const e of versions)
          await deposerVersion(tx, e, BASE, { siMontantChange: true });
        for (const e of annulations) await deposerAnnulation(tx, e, BASE);
      },
      { timeout: 120_000 },
    );
    return versions.length + annulations.length;
  }
}
