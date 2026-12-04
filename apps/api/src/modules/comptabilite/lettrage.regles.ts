/**
 * Lettrage et balance âgée (étape 11), sans base de données. Montants en centimes entiers.
 *
 * Lettrer, c'est rapprocher des lignes d'un même compte et d'un même tiers : une facture et son règlement, un appel de
 * loyer et son encaissement. Un lettrage est complet quand la sélection est soldée ; sinon il est partiel, et ses lignes
 * restent dans le suivi (balance âgée).
 */

/** « A », « B »… « Z », « AA », « AB »… : le code d'un lettrage, d'après son numéro (1, 2, 3…). */
export function codeLettrage(numero: number, complet = true): string {
  let n = numero;
  let code = '';
  while (n > 0) {
    const reste = (n - 1) % 26;
    code = String.fromCharCode(65 + reste) + code;
    n = Math.floor((n - 1) / 26);
  }
  // Comme dans Sage : un lettrage partiel s'écrit en minuscules.
  return complet ? code : code.toLowerCase();
}

export interface LigneALettrer {
  id: string;
  compteNumero: string;
  tiersId: string | null;
  /** La pièce est validée : une ligne au brouillard peut encore changer. */
  validee: boolean;
  dejaLettree: boolean;
  debit: number;
  credit: number;
}

/** Ce qui empêche de lettrer cette sélection (null : elle peut l'être). */
export function erreurLettrage(
  lignes: readonly LigneALettrer[],
  compte: { lettrable: boolean } | null,
): string | null {
  if (lignes.length < 2) return 'Choisissez au moins deux lignes.';
  const [premiere] = lignes;
  if (
    lignes.some(
      (l) =>
        l.compteNumero !== premiere.compteNumero ||
        l.tiersId !== premiere.tiersId,
    )
  )
    return 'Les lignes d’un lettrage sont du même compte et du même tiers.';
  if (!compte?.lettrable)
    return `Le compte ${premiere.compteNumero} n’est pas lettrable : cochez « lettrable » sur sa fiche.`;
  if (lignes.some((l) => !l.validee))
    return 'Seules les lignes de pièces validées se lettrent.';
  if (lignes.some((l) => l.dejaLettree))
    return 'Une des lignes est déjà lettrée : délettrez-la d’abord.';
  if (!lignes.some((l) => l.debit > 0) || !lignes.some((l) => l.credit > 0))
    return 'Un lettrage rapproche au moins un débit et un crédit.';
  return null;
}

/** Un lettrage est complet quand la sélection est soldée. */
export function estSoldee(
  lignes: readonly { debit: number; credit: number }[],
) {
  return (
    lignes.reduce((t, l) => t + l.debit, 0) ===
    lignes.reduce((t, l) => t + l.credit, 0)
  );
}

export interface LigneOuverte {
  id: string;
  date: string;
  reference: string | null;
  debit: number;
  credit: number;
}

/**
 * Le lettrage automatique d'un compte et d'un tiers, sur ses lignes non lettrées : d'abord par référence de pièce (les
 * lignes d'une même référence, si elles se soldent), puis par montant (un débit et un crédit égaux, les plus anciens
 * d'abord). Renvoie les groupes de lignes à lettrer, tous soldés.
 */
export function propositionsLettrage(
  lignes: readonly LigneOuverte[],
): string[][] {
  const groupes: string[][] = [];
  const prises = new Set<string>();
  const parReference = new Map<string, LigneOuverte[]>();
  for (const l of lignes) {
    if (!l.reference) continue;
    parReference.set(l.reference, [
      ...(parReference.get(l.reference) ?? []),
      l,
    ]);
  }
  for (const groupe of parReference.values()) {
    if (
      groupe.length >= 2 &&
      groupe.some((l) => l.debit > 0) &&
      groupe.some((l) => l.credit > 0) &&
      estSoldee(groupe)
    ) {
      groupes.push(groupe.map((l) => l.id));
      for (const l of groupe) prises.add(l.id);
    }
  }
  const ordre = (a: LigneOuverte, b: LigneOuverte) =>
    a.date.localeCompare(b.date) || a.id.localeCompare(b.id);
  const restantes = lignes.filter((l) => !prises.has(l.id)).sort(ordre);
  const credits = restantes.filter((l) => l.credit > 0 && l.debit === 0);
  for (const d of restantes.filter((l) => l.debit > 0 && l.credit === 0)) {
    const i = credits.findIndex((c) => c.credit === d.debit);
    if (i < 0) continue;
    groupes.push([d.id, credits[i].id]);
    credits.splice(i, 1);
  }
  return groupes;
}

// ---------------------------------------------------------------- balance âgée

export const TRANCHES = [
  { cle: 'a_echoir', libelle: 'À échoir' },
  { cle: 'j0_30', libelle: '0 à 30 jours' },
  { cle: 'j31_60', libelle: '31 à 60 jours' },
  { cle: 'j61_90', libelle: '61 à 90 jours' },
  { cle: 'plus_90', libelle: 'Plus de 90 jours' },
] as const;
export type Tranche = (typeof TRANCHES)[number]['cle'];

/** La tranche d'une somme due depuis `jours` jours (négatif : pas encore due). */
export function tranche(jours: number): Tranche {
  if (jours < 0) return 'a_echoir';
  if (jours <= 30) return 'j0_30';
  if (jours <= 60) return 'j31_60';
  if (jours <= 90) return 'j61_90';
  return 'plus_90';
}

/** Le nombre de jours entre deux dates « AAAA-MM-JJ ». */
export function joursEntre(depuis: string, jusqua: string): number {
  return Math.round(
    (Date.parse(`${jusqua}T00:00:00Z`) - Date.parse(`${depuis}T00:00:00Z`)) /
      86_400_000,
  );
}

export interface LigneSuivie {
  /** La date d'exigibilité : l'échéance de la ligne, sinon la date de la pièce. */
  exigible: string;
  debit: number;
  credit: number;
}

export type Ventilation = Record<Tranche, number>;

/**
 * La ventilation par ancienneté du solde d'un tiers, arrêtée à une date. Les sommes en sens inverse du solde (les
 * règlements d'un client débiteur) s'imputent sur les plus anciennes ; ce qui reste est classé selon son ancienneté.
 * Signée comme le solde (positive au débit) : la somme des tranches est toujours le solde.
 */
export function ventilation(
  lignes: readonly LigneSuivie[],
  au: string,
): Ventilation {
  const v: Ventilation = {
    a_echoir: 0,
    j0_30: 0,
    j31_60: 0,
    j61_90: 0,
    plus_90: 0,
  };
  const solde = lignes.reduce((t, l) => t + l.debit - l.credit, 0);
  if (solde === 0) return v;
  const debiteur = solde > 0;
  // Ce qui va dans le sens du solde, du plus ancien au plus récent ; ce qui va dans l'autre sens s'y impute.
  const dues = lignes
    .map((l) => ({
      exigible: l.exigible,
      montant: debiteur ? l.debit - l.credit : l.credit - l.debit,
    }))
    .filter((l) => l.montant > 0)
    .sort((a, b) => a.exigible.localeCompare(b.exigible));
  let aImputer = lignes.reduce((t, l) => {
    const m = debiteur ? l.credit - l.debit : l.debit - l.credit;
    return m > 0 ? t + m : t;
  }, 0);
  const signe = debiteur ? 1 : -1;
  for (const d of dues) {
    const impute = Math.min(aImputer, d.montant);
    aImputer -= impute;
    const reste = d.montant - impute;
    if (reste > 0) v[tranche(joursEntre(d.exigible, au))] += signe * reste;
  }
  return v;
}
