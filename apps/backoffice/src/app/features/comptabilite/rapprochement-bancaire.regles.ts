import type {
  EcritureBanque,
  LigneReleveCompta,
} from '../../core/services/api/comptabilite-api.service';

/** Le dernier jour du mois « AAAA-MM ». */
export function finDeMois(mois: string): string {
  const [a, m] = mois.split('-').map(Number);
  return new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
}

/** Le mois dernier, « AAAA-MM » : celui qu'on rapproche d'habitude, une fois son relevé reçu. */
export function moisPrecedent(maintenant = new Date()): string {
  const d = new Date(Date.UTC(maintenant.getUTCFullYear(), maintenant.getUTCMonth() - 1, 1));
  return d.toISOString().slice(0, 7);
}

/** Pourquoi on ne peut pas pointer ces deux lignes ensemble ; null si on le peut. */
export function refusPointage(
  releve: LigneReleveCompta | null,
  ecriture: EcritureBanque | null,
): string | null {
  if (!releve || !ecriture) return 'Choisissez une ligne du relevé et une écriture.';
  if (Math.round(releve.montant * 100) !== Math.round(ecriture.montant * 100))
    return 'Les montants diffèrent : une entrée en banque répond à un débit du compte.';
  return null;
}
