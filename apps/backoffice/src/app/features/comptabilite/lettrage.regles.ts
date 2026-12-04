import type { LigneALettrer, TypeTiers } from '../../core/services/api/comptabilite-api.service';

export interface Selection {
  lignes: number;
  debit: number;
  credit: number;
  /** Débit moins crédit : zéro quand la sélection est soldée. */
  ecart: number;
  /** Pourquoi la sélection ne peut pas être lettrée ; null si elle le peut. */
  refus: string | null;
}

/** Arrondi au centime, pour comparer des sommes de montants décimaux. */
const arrondi = (n: number) => Math.round(n * 100) / 100;

/**
 * La sélection à lettrer : ses totaux et ce qui l'empêche d'être lettrée. Le lettrage est complet si l'écart est nul,
 * partiel sinon (le reste demeure en suivi).
 */
export function selectionLettrage(
  lignes: readonly LigneALettrer[],
  ids: ReadonlySet<string>,
): Selection {
  const choisies = lignes.filter((l) => ids.has(l.id));
  const debit = arrondi(choisies.reduce((t, l) => t + l.debit, 0));
  const credit = arrondi(choisies.reduce((t, l) => t + l.credit, 0));
  let refus: string | null = null;
  if (choisies.length < 2) refus = 'Choisissez au moins deux lignes.';
  else if (choisies.some((l) => l.lettrage))
    refus = 'Une des lignes est déjà lettrée : délettrez-la d’abord.';
  else if (debit === 0 || credit === 0) refus = 'Il faut au moins un débit et un crédit.';
  return { lignes: choisies.length, debit, credit, ecart: arrondi(debit - credit), refus };
}

export const LIBELLES_TYPE_TIERS: Record<TypeTiers, string> = {
  client: 'Clients',
  locataire: 'Locataires',
  proprietaire: 'Propriétaires',
  fournisseur: 'Fournisseurs',
  salarie: 'Salariés',
};
