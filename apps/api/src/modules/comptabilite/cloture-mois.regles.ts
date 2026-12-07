/**
 * Les règles de la clôture du mois (étape 15) : la liste des contrôles à mettre au vert avant de fermer un mois, et les
 * calculs qui les nourrissent. Montants en centimes entiers.
 */
import {
  commissionDuPaiement,
  honorairesGestion,
} from './comptabilisation.regles';

/** ok : au vert ; bloquant : la fermeture est refusée ; info : à savoir, sans bloquer. */
export type EtatControle = 'ok' | 'bloquant' | 'info';

export type CodeControle =
  | 'brouillard'
  | 'evenements'
  | 'caisses'
  | 'banques'
  | 'mandants'
  | 'dotations'
  | 'tva';

export interface DetailControle {
  libelle: string;
  /** Une précision : un montant, une date… */
  valeur?: string | null;
  /** La page où corriger, dans le back-office. */
  lien?: string | null;
}

export interface Controle {
  code: CodeControle;
  libelle: string;
  etat: EtatControle;
  /** Ce qu'il faut savoir en une phrase. */
  resume: string;
  details: DetailControle[];
  /** La page où régler ce contrôle. */
  lien: string | null;
}

/** L'ordre d'affichage des contrôles, du plus simple à régler au plus long. */
export const ORDRE_CONTROLES: CodeControle[] = [
  'brouillard',
  'evenements',
  'caisses',
  'banques',
  'dotations',
  'tva',
  'mandants',
];

/** Les contrôles rouges, dans l'ordre ; le mois ne se ferme que s'il n'y en a aucun. */
export function bilanControles(controles: Controle[]): {
  peutFermer: boolean;
  bloquants: Controle[];
} {
  const bloquants = controles.filter((c) => c.etat === 'bloquant');
  return { peutFermer: bloquants.length === 0, bloquants };
}

/** Le message qui refuse la fermeture : les contrôles encore rouges, en clair. */
export function refusFermeture(libelleMois: string, bloquants: Controle[]) {
  if (bloquants.length === 0) return null;
  const liste = bloquants.map((c) => c.resume).join(' ; ');
  return `${libelleMois} ne peut pas encore être clôturé : ${liste}.`;
}

/**
 * Les jours du mois où une caisse n'a pas été clôturée. La clôture de caisse est quotidienne, même sans opération,
 * sauf le dimanche (règle des Finances) ; les jours d'avant son solde initial ne comptent pas.
 */
export function joursCaisseManquants(p: {
  du: string;
  au: string;
  depuis: string;
  faites: ReadonlySet<string>;
}): string[] {
  const manquants: string[] = [];
  const debut = p.du > p.depuis ? p.du : p.depuis;
  for (
    let jour = new Date(`${debut}T00:00:00Z`);
    jour <= new Date(`${p.au}T00:00:00Z`);
    jour = new Date(jour.getTime() + 86_400_000)
  ) {
    if (jour.getUTCDay() === 0) continue;
    const iso = jour.toISOString().slice(0, 10);
    if (!p.faites.has(iso)) manquants.push(iso);
  }
  return manquants;
}

/** « les 2, 3, 4 et 6 novembre », « le 4 novembre » : des jours d’un même mois, lisibles. */
export function joursEnClair(jours: string[], nomMois: string): string {
  const n = jours.map((j) => String(Number(j.slice(8, 10))));
  if (n.length === 0) return '';
  if (n.length === 1) return `le ${n[0]} ${nomMois}`;
  if (n.length > 8) return `${n.length} jours en ${nomMois}`;
  return `les ${n.slice(0, -1).join(', ')} et ${n.at(-1)} ${nomMois}`;
}

/**
 * Ce que la gestion dit devoir à un propriétaire à une date, comme les pièces le passent :
 * - ses loyers et séjours encaissés, moins les honoraires de gestion retenus (TVA comprise, arrondis par encaissement) ;
 * - pour chaque vente d'un terrain confié, l'encaissé moins la commission acquise (arrondie sur le cumul) ;
 * - moins les reversements payés.
 */
export function attenduProprietaire(p: {
  encaissementsLocatifs: Array<{ montant: number; taux: number }>;
  tauxTva: number;
  ventes: Array<{ commission: number; prixVente: number; encaisse: number }>;
  reverse: number;
}): number {
  let du = 0;
  for (const e of p.encaissementsLocatifs) {
    du += e.montant;
    if (e.taux > 0) du -= honorairesGestion(e.montant, e.taux, p.tauxTva).ttc;
  }
  for (const v of p.ventes) {
    du +=
      v.encaisse -
      commissionDuPaiement({
        commission: v.commission,
        prixVente: v.prixVente,
        encaisseAvant: 0,
        montant: v.encaisse,
      });
  }
  return du - p.reverse;
}

/** Les soldes de comptes à garder pour un mois : une ligne par compte et tiers, les lignes nulles écartées. */
export function soldesAGarder<T extends { debit: number; credit: number }>(
  lignes: T[],
): T[] {
  return lignes.filter((l) => l.debit !== 0 || l.credit !== 0);
}
