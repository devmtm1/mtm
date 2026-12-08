import type { BalanceEtat, TotauxBalance } from '../../core/services/api/comptabilite-api.service';

/** Règles d'affichage des états comptables : montants, soldes, balance découpée par classe. */

const NOMBRE = new Intl.NumberFormat('fr-FR', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});
/** Espace insécable ordinaire : l'espace fine qu'Intl met entre les milliers n'existe pas dans toutes les polices. */
const INSECABLE = String.fromCharCode(0xa0);
const nombre = (valeur: number) => NOMBRE.format(valeur).replace(/\s/g, INSECABLE);

/** Un montant de colonne : vide quand il est nul, pour que les colonnes se lisent d'un coup d'œil. */
export function montantEtat(valeur: number, vide = true): string {
  if (vide && valeur === 0) return '';
  return nombre(valeur);
}

/** Un solde signé, porté du côté qui l'emporte : « 12 000 D » (débiteur), « 3 500 C » (créditeur). */
export function soldeEtat(valeur: number): string {
  if (valeur === 0) return '0';
  return `${nombre(Math.abs(valeur))} ${valeur > 0 ? 'D' : 'C'}`;
}

export type LigneAffichee =
  | ({ genre: 'compte'; cle: string; intitule: string } & TotauxBalance)
  | ({ genre: 'classe'; classe: number } & TotauxBalance);

/** La balance générale, avec le sous-total de chaque classe à la suite de ses comptes. */
export function lignesAvecClasses(balance: BalanceEtat): LigneAffichee[] {
  const lignes: LigneAffichee[] = [];
  const classes = new Map(balance.classes.map((c) => [c.classe, c]));
  balance.lignes.forEach((l, i) => {
    lignes.push({ genre: 'compte', ...l });
    if (balance.type !== 'general') return;
    const classe = Number(l.cle.charAt(0));
    const suivante = balance.lignes[i + 1];
    if (!suivante || Number(suivante.cle.charAt(0)) !== classe) {
      const t = classes.get(classe);
      if (t) lignes.push({ genre: 'classe', ...t });
    }
  });
  return lignes;
}

const MOIS = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/** « 2026-11 » → « novembre 2026 ». */
export function moisLisible(mois: string): string {
  const [annee, m] = mois.split('-').map(Number);
  return MOIS.format(new Date(Date.UTC(annee, m - 1, 1)));
}

/**
 * Un lien de l'API (« /finances/reversements?onglet=loyers ») coupé en chemin et paramètres, pour `routerLink` et
 * `queryParams` : un « ? » dans `routerLink` serait encodé et mènerait nulle part.
 */
export function decouperLien(lien: string | null): {
  chemin: string | null;
  parametres: Record<string, string> | null;
} {
  if (!lien) return { chemin: null, parametres: null };
  const [chemin, requete] = lien.split('?', 2);
  if (!requete) return { chemin, parametres: null };
  return { chemin, parametres: Object.fromEntries(new URLSearchParams(requete)) };
}
