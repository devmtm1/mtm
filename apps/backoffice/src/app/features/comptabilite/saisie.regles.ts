/**
 * Calculs de l'écran de saisie d'une pièce, en centimes entiers (jamais en nombres à virgule) : lecture des montants
 * tapés, totaux de la grille, montant qui équilibre la pièce.
 */

/** « 150 000 », « 150000,5 » → 15000050 ; vide → 0 ; null si ce n'est pas un montant positif à deux décimales. */
export function lireMontant(saisie: string | null | undefined): number | null {
  const texte = (saisie ?? '').replace(/\s/g, '').replace(',', '.');
  if (texte === '') return 0;
  const m = /^(\d{1,13})(?:\.(\d{1,2}))?$/.exec(texte);
  if (!m) return null;
  return Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
}

/** 15000050 → « 150 000,50 » ; 0 → « ». */
export function ecrireMontant(centimes: number): string {
  if (!centimes) return '';
  const entier = Math.floor(Math.abs(centimes) / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const reste = Math.abs(centimes) % 100;
  return `${centimes < 0 ? '−' : ''}${entier}${reste ? ',' + String(reste).padStart(2, '0') : ''}`;
}

/** 15000050 → « 150000,50 » : la forme envoyée à l'API (texte, sans séparateur de milliers). */
export function montantPourApi(centimes: number): string {
  if (!centimes) return '';
  const reste = centimes % 100;
  return `${Math.floor(centimes / 100)}${reste ? ',' + String(reste).padStart(2, '0') : ''}`;
}

export interface MontantsSaisis {
  debit: string;
  credit: string;
}

export interface TotauxSaisie {
  debit: number;
  credit: number;
  /** Débit moins crédit, en centimes. */
  ecart: number;
  /** Une ligne au moins porte un montant illisible. */
  illisible: boolean;
}

export function totauxSaisie(lignes: readonly MontantsSaisis[]): TotauxSaisie {
  let debit = 0;
  let credit = 0;
  let illisible = false;
  for (const l of lignes) {
    const d = lireMontant(l.debit);
    const c = lireMontant(l.credit);
    if (d === null || c === null) illisible = true;
    debit += d ?? 0;
    credit += c ?? 0;
  }
  return { debit, credit, ecart: debit - credit, illisible };
}

/** Le montant qui équilibre la pièce, à proposer sur une nouvelle ligne (comme Sage), ou null si elle l'est déjà. */
export function soldeAProposer(
  lignes: readonly MontantsSaisis[],
): { sens: 'debit' | 'credit'; montant: number } | null {
  const t = totauxSaisie(lignes);
  if (t.illisible || t.ecart === 0) return null;
  return t.ecart > 0 ? { sens: 'credit', montant: t.ecart } : { sens: 'debit', montant: -t.ecart };
}
