import { BadRequestException } from '@nestjs/common';
import type { PrismaTransaction } from '../../database/prisma.service';
import { compteDuMode } from '../finances/tresorerie.calculs';
import {
  REGLES,
  SECTION_PAR_ACTIVITE,
  lignesInversees,
  type CompteLigne,
  type LigneProposee,
} from './comptabilisation.regles';
import { depuisDecimal, numeroPiece } from './pieces.regles';
import type { TypeTiers } from './tiers.regles';
import type { TiersService } from './tiers.service';

/**
 * Outils partagés par les propositions du moteur de comptabilisation : la règle d'un code, la caisse ou la banque d'un
 * mode de paiement, le journal, la section d'une activité, la contre-passation d'une pièce déjà proposée.
 */

export interface Proposition {
  journalId: string;
  date: Date;
  libelle: string;
  reference: string | null;
  lignes: LigneProposee[];
  contrePasseDeId?: string | null;
  motifContrePassation?: string | null;
}

/** Ce que donne un événement : une pièce à proposer, ou rien (l'opération a été annulée avant d'être comptabilisée). */
export type Resultat = Proposition | { rien: string };

/** L'erreur d'un événement : un message pour la comptable, qui dit quoi régler. */
export class ErreurComptabilisation extends BadRequestException {}

export function intituleRegle(code: string): string {
  return REGLES.find((r) => r.code === code)?.intitule ?? code;
}

export async function regle(tx: PrismaTransaction, code: string) {
  return tx.regleComptabilisation.upsert({
    where: { code },
    create: { code },
    update: {},
    include: {
      compte: { select: { numero: true, collectif: true } },
      tiers: { select: { code: true } },
      section: { select: { code: true } },
      taxe: {
        select: { code: true, taux: true, compteNumero: true, statut: true },
      },
    },
  });
}

export type Regle = Awaited<ReturnType<typeof regle>>;

export function contrepartieDeRegle(regle: Regle, code: string): CompteLigne {
  if (!regle.compte) {
    throw new ErreurComptabilisation(
      `La règle « ${intituleRegle(code)} » n’a pas de compte : réglez-la dans À comptabiliser › Règles.`,
    );
  }
  return {
    compteNumero: regle.compte.numero,
    tiersCode: regle.tiers?.code ?? null,
    sectionCode: regle.section?.code ?? null,
  };
}

export function compteCinq(c: {
  nom: string;
  compteGeneralNumero: string | null;
}): CompteLigne & { compteNumero: string } {
  if (!c.compteGeneralNumero) {
    throw new ErreurComptabilisation(
      `« ${c.nom} » n’est rattaché à aucun compte de classe 5 : faites-le dans Paramètres comptables › Rattachements.`,
    );
  }
  return { compteNumero: c.compteGeneralNumero };
}

/** Le compte de trésorerie d'une opération : celui qu'elle impose, sinon celui qui sert son mode de paiement. */
export async function tresorerieDe(
  tx: PrismaTransaction,
  impose: {
    id: string;
    nom: string;
    compteGeneralNumero: string | null;
  } | null,
  modePaiement: string | null,
) {
  let compte = impose;
  if (!compte) {
    const comptes = await tx.compteTresorerie.findMany({
      orderBy: { code: 'asc' },
    });
    const id = compteDuMode(modePaiement, comptes);
    compte = comptes.find((c) => c.id === id) ?? null;
  }
  if (!compte) {
    throw new ErreurComptabilisation(
      modePaiement
        ? `Aucune caisse ni banque ne sert le mode de paiement « ${modePaiement} » : déclarez ce mode sur un compte de trésorerie (Finances › Trésorerie).`
        : 'Le mode de paiement n’est pas indiqué : la caisse ou la banque est inconnue. Saisissez cette pièce à la main, puis écartez l’événement.',
    );
  }
  return { ...compteCinq(compte), id: compte.id, nom: compte.nom };
}

/** Le journal de trésorerie d'une caisse ou d'une banque, à défaut d'un journal imposé par la règle. */
export async function journalDe(
  tx: PrismaTransaction,
  compte: { id: string; nom: string },
  code: string,
) {
  const journal = await tx.journalComptable.findUnique({
    where: { compteTresorerieId: compte.id },
    select: { id: true },
  });
  if (!journal) {
    throw new ErreurComptabilisation(
      `« ${compte.nom} » n’a pas de journal : rattachez-lui un journal de trésorerie, ou choisissez un journal dans la règle « ${intituleRegle(code)} ».`,
    );
  }
  return journal.id;
}

/** La section d'une activité, si elle existe et est active (sinon, pas de section). */
export async function sectionActivite(
  tx: PrismaTransaction,
  activite: string,
): Promise<string | null> {
  const code = SECTION_PAR_ACTIVITE[activite];
  if (!code) return null;
  const section = await tx.sectionAnalytique.findUnique({
    where: { code },
    select: { statut: true },
  });
  return section?.statut === 'actif' ? code : null;
}

/**
 * La contre-passation de la pièce proposée pour un événement d'origine, quand il en a une ; sinon null. Si la pièce
 * d'origine est validée et pas encore contre-passée, la nouvelle s'y rattache comme une contre-passation.
 */
export async function contrePassation(
  tx: PrismaTransaction,
  origine: { source: string; sourceId: string; type?: string },
  p: {
    date: Date;
    libelle: string;
    reference: string | null;
    motif: string | null;
    motifParDefaut: string;
  },
): Promise<Proposition | null> {
  const evenement = await tx.evenementComptable.findFirst({
    where: { ...origine, pieceId: { not: null } },
    include: {
      piece: {
        include: {
          contrePassePar: { select: { id: true } },
          lignes: {
            orderBy: { ordre: 'asc' },
            include: {
              tiers: { select: { code: true } },
              section: { select: { code: true } },
            },
          },
          journal: { select: { code: true } },
          exercice: { select: { code: true } },
        },
      },
    },
  });
  const piece = evenement?.piece;
  if (!piece) return null;
  const libelle = p.libelle.slice(0, 200);
  const lignes = lignesInversees(
    piece.lignes.map((l) => ({
      compteNumero: l.compteNumero,
      tiersCode: l.tiers?.code ?? null,
      sectionCode: l.section?.code ?? null,
      libelle,
      debit: depuisDecimal(l.debit),
      credit: depuisDecimal(l.credit),
    })),
  );
  const lier = piece.statut === 'validee' && !piece.contrePassePar;
  return {
    journalId: piece.journalId,
    date: p.date,
    libelle: lier
      ? `Contre-passation de ${numeroPiece(piece.journal.code, piece.exercice.code, piece.numero!)} — ${libelle}`.slice(
          0,
          200,
        )
      : libelle,
    reference: p.reference ?? piece.reference,
    lignes,
    contrePasseDeId: lier ? piece.id : null,
    motifContrePassation: lier ? p.motif?.trim() || p.motifParDefaut : null,
  };
}

const PLURIEL_TIERS: Record<TypeTiers, string> = {
  client: 'clients',
  locataire: 'locataires',
  proprietaire: 'propriétaires',
  fournisseur: 'fournisseurs',
  salarie: 'salariés',
};

/**
 * Le compte tiers d'une fiche de l'ERP (créé au besoin), sur son compte collectif : le sien, sinon celui de son type.
 */
export async function compteTiersDe(
  tiers: TiersService,
  tx: PrismaTransaction,
  type: TypeTiers,
  ficheId: string,
): Promise<CompteLigne> {
  const code = await tiers.assurer(type, ficheId, null, tx);
  const t = await tx.compteTiers.findUniqueOrThrow({
    where: { code },
    select: { compteCollectifNumero: true },
  });
  const collectif =
    t.compteCollectifNumero ??
    (await tx.collectifTiers.findUnique({ where: { type } }))?.compteNumero;
  if (!collectif) {
    throw new ErreurComptabilisation(
      `Aucun compte collectif n’est choisi pour les ${PLURIEL_TIERS[type]} : réglez-le dans Paramètres comptables › À rattacher.`,
    );
  }
  return { compteNumero: collectif, tiersCode: code };
}

/** Le compte de la taxe d'une règle, s'il y en a une ; une taxe en sommeil est refusée. */
export function taxeDeRegle(r: Regle): CompteLigne | null {
  if (!r.taxe) return null;
  if (r.taxe.statut !== 'actif') {
    throw new ErreurComptabilisation(
      `La taxe ${r.taxe.code} de la règle « ${intituleRegle(r.code)} » est en sommeil : choisissez-en une autre.`,
    );
  }
  return { compteNumero: r.taxe.compteNumero };
}

/** Le taux de la taxe d'une règle, 0 sans taxe. */
export function tauxTaxe(r: Regle): number {
  return r.taxe ? Number(r.taxe.taux) : 0;
}
