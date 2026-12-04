/**
 * Règles de la saisie des pièces comptables (étape 5), sans base de données : elles se testent seules.
 *
 * Une pièce naît au brouillard, où elle se corrige librement. Validée, elle reçoit son numéro dans son journal et son
 * exercice, sans trou, et ne se modifie plus : une erreur se corrige par une contre-passation (la même pièce, débit et
 * crédit inversés). Les montants se calculent en centimes entiers, jamais en nombres à virgule.
 */

export const STATUTS_PIECE = ['brouillard', 'validee'] as const;
export type StatutPiece = (typeof STATUTS_PIECE)[number];

export const LIBELLES_STATUT_PIECE: Record<StatutPiece, string> = {
  brouillard: 'Brouillard',
  validee: 'Validée',
};

/** Le plus grand montant d'une ligne : 9 999 999 999 999,99 F, la capacité de la colonne Decimal(15,2). */
export const MONTANT_MAX_CENTIMES = 999_999_999_999_999;
/** Une pièce compte au plus 200 lignes. */
export const LIGNES_MAX = 200;

/**
 * « 150 000 », « 150000,50 », 150000 → le montant en centimes, ou null si la saisie n'est pas un montant positif avec au
 * plus deux décimales. Vide ou zéro donnent 0.
 */
export function centimes(
  saisie: string | number | null | undefined,
): number | null {
  if (saisie === null || saisie === undefined) return 0;
  const texte = String(saisie).replace(/\s/g, '').replace(',', '.');
  if (texte === '') return 0;
  const m = /^(\d{1,13})(?:\.(\d{1,2}))?$/.exec(texte);
  if (!m) return null;
  const valeur = Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
  return valeur > MONTANT_MAX_CENTIMES ? null : valeur;
}

/** 15000050 → « 150000.50 », la forme qu'attend une colonne décimale. */
export function versDecimal(valeur: number): string {
  const entier = Math.floor(valeur / 100);
  const reste = valeur % 100;
  return `${entier}.${String(reste).padStart(2, '0')}`;
}

/** « 150000.50 » (Decimal lu en base) → 15000050. */
export function depuisDecimal(
  valeur: { toString(): string } | string | number,
): number {
  return centimes(String(valeur)) ?? 0;
}

/** Le numéro affiché d'une pièce validée : « HA-2026-00012 ». */
export function numeroPiece(
  journal: string,
  exercice: string,
  numero: number,
): string {
  return `${journal}-${exercice}-${String(numero).padStart(5, '0')}`;
}

export interface LigneMontants {
  debit: number;
  credit: number;
}

export interface Totaux {
  debit: number;
  credit: number;
  /** Débit moins crédit : 0 quand la pièce est équilibrée. */
  ecart: number;
}

export function totaux(lignes: readonly LigneMontants[]): Totaux {
  let debit = 0;
  let credit = 0;
  for (const l of lignes) {
    debit += l.debit;
    credit += l.credit;
  }
  return { debit, credit, ecart: debit - credit };
}

/** « 1 500 000 F » pour les messages. */
export function montantLisible(valeur: number): string {
  const entier = Math.floor(Math.abs(valeur) / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const reste = Math.abs(valeur) % 100;
  return `${valeur < 0 ? '−' : ''}${entier}${reste ? ',' + String(reste).padStart(2, '0') : ''} F`;
}

/** Le compte d'une ligne, tel que les règles en ont besoin. */
export interface CompteDeLigne {
  numero: string;
  classe: number;
  aDesSousComptes: boolean;
  statut: string;
  collectif: boolean;
  analytiqueObligatoire: boolean;
}

export interface ReferenceDeLigne {
  code: string;
  statut: string;
}

export interface LigneAControler extends LigneMontants {
  compteNumero: string;
  compte: CompteDeLigne | null;
  tiersCode: string | null;
  tiers: ReferenceDeLigne | null;
  sectionCode: string | null;
  section: ReferenceDeLigne | null;
}

/**
 * Ce qui ne va pas sur une ligne (null : elle est bonne). Le compte reçoit des écritures (il existe, il est de détail,
 * il est actif) ; un montant au débit ou au crédit, pas les deux ; un compte collectif demande son tiers, et seul un
 * compte collectif en porte un ; une section analytique ne va que sur une charge ou un produit (classes 6 et 7), et un
 * compte qui l'exige ne s'en passe pas.
 */
export function erreurLigne(l: LigneAControler): string | null {
  const n = l.compteNumero;
  if (!n) return 'Le compte est obligatoire.';
  if (!l.compte) return `Le compte ${n} n’existe pas dans le plan.`;
  if (l.compte.aDesSousComptes)
    return `Le compte ${n} regroupe des sous-comptes : choisissez l’un d’eux.`;
  if (l.compte.statut !== 'actif') return `Le compte ${n} est en sommeil.`;
  if (l.compte.classe > 8)
    return `Le compte ${n} est un compte analytique ou hors bilan (classe 9) : il ne se saisit pas ici.`;

  if (l.debit < 0 || l.credit < 0)
    return 'Un montant ne peut pas être négatif.';
  if (l.debit > 0 && l.credit > 0)
    return 'Une ligne va au débit ou au crédit, pas aux deux.';
  if (l.debit === 0 && l.credit === 0) return 'La ligne n’a pas de montant.';

  if (l.tiersCode) {
    if (!l.tiers) return `Le tiers ${l.tiersCode} n’existe pas.`;
    if (l.tiers.statut !== 'actif')
      return `Le tiers ${l.tiersCode} est en sommeil.`;
    if (!l.compte.collectif)
      return `Le compte ${n} n’est pas un compte de tiers : le tiers ${l.tiersCode} ne peut pas y être porté.`;
  } else if (l.compte.collectif) {
    return `Le compte ${n} est un compte de tiers : indiquez le tiers.`;
  }

  if (l.sectionCode) {
    if (!l.section) return `La section ${l.sectionCode} n’existe pas.`;
    if (l.section.statut !== 'actif')
      return `La section ${l.sectionCode} est en sommeil.`;
    if (l.compte.classe !== 6 && l.compte.classe !== 7)
      return `Une section analytique ne va que sur une charge ou un produit (classes 6 et 7) : ${n} est en classe ${l.compte.classe}.`;
  } else if (l.compte.analytiqueObligatoire) {
    return `Le compte ${n} demande une section analytique.`;
  }
  return null;
}

/** Ce qui empêche de valider la pièce, vue dans son ensemble (null : elle s'équilibre). */
export function erreurEquilibre(
  lignes: readonly LigneMontants[],
): string | null {
  if (lignes.length < 2) return 'Une pièce compte au moins deux lignes.';
  const t = totaux(lignes);
  if (t.debit === 0) return 'La pièce n’a aucun montant.';
  if (t.ecart !== 0) {
    const sens =
      t.ecart > 0 ? 'le débit dépasse le crédit' : 'le crédit dépasse le débit';
    return `La pièce n’est pas équilibrée : ${sens} de ${montantLisible(Math.abs(t.ecart))}.`;
  }
  return null;
}

/** Un journal de trésorerie suit un compte de classe 5 : chaque pièce de ce journal le mouvemente. */
export function erreurJournalDeLaPiece(
  journal: {
    code: string;
    type: string;
    statut: string;
    compteNumero: string | null;
  },
  comptes: readonly string[],
): string | null {
  if (journal.statut !== 'actif')
    return `Le journal ${journal.code} est en sommeil.`;
  if (
    journal.type === 'tresorerie' &&
    journal.compteNumero &&
    !comptes.includes(journal.compteNumero)
  ) {
    return `Une pièce du journal ${journal.code} passe par son compte ${journal.compteNumero}.`;
  }
  return null;
}

/** Les lignes d'une contre-passation : les mêmes, débit et crédit inversés. */
export function lignesContrePassees<T extends LigneMontants>(
  lignes: readonly T[],
): T[] {
  return lignes.map((l) => ({ ...l, debit: l.credit, credit: l.debit }));
}

/** Le motif d'une contre-passation : obligatoire, il dit pourquoi l'écriture est annulée. */
export function erreurMotif(motif: string | null | undefined): string | null {
  const texte = motif?.trim() ?? '';
  if (texte.length < 3) return 'Indiquez pourquoi la pièce est contre-passée.';
  if (texte.length > 300) return 'Le motif fait 300 caractères au plus.';
  return null;
}
