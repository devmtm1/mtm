/**
 * Rapprochement bancaire en comptabilité : règles pures, montants en centimes.
 *
 * Une ligne du relevé (positive : entrée sur le compte, négative : sortie) répond à une écriture du compte de la banque
 * dont le débit moins le crédit lui est égal : la banque crédite le client quand la comptabilité débite son compte 52x.
 */
import { joursEntre } from './lettrage.regles';

/** Écart de dates accepté par le pointage automatique, en jours. */
export const FENETRE_POINTAGE = 5;

export interface LigneRelevePointable {
  id: string;
  /** AAAA-MM-JJ */
  date: string;
  /** Centimes, signé comme sur le relevé. */
  montant: number;
  reference: string | null;
}

export interface EcriturePointable {
  id: string;
  date: string;
  /** Débit moins crédit, en centimes. */
  montant: number;
  reference: string | null;
}

const net = (texte: string | null): string =>
  (texte ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

/** Deux références se répondent si l'une contient l'autre (au moins 4 caractères utiles). */
export function memeReference(a: string | null, b: string | null): boolean {
  const x = net(a);
  const y = net(b);
  if (x.length < 4 || y.length < 4) return false;
  return x.includes(y) || y.includes(x);
}

/** Les écritures qui peuvent répondre à une ligne du relevé : même montant, dates proches, la même référence d'abord. */
export function candidatsPointage(
  ligne: LigneRelevePointable,
  ecritures: readonly EcriturePointable[],
): EcriturePointable[] {
  const proches = ecritures.filter(
    (e) =>
      e.montant === ligne.montant &&
      Math.abs(joursEntre(e.date, ligne.date)) <= FENETRE_POINTAGE,
  );
  const memeRef = proches.filter((e) =>
    memeReference(e.reference, ligne.reference),
  );
  const retenus = memeRef.length > 0 ? memeRef : proches;
  return [...retenus].sort(
    (a, b) =>
      Math.abs(joursEntre(a.date, ligne.date)) -
      Math.abs(joursEntre(b.date, ligne.date)),
  );
}

/**
 * Le pointage automatique : une ligne du relevé n'est pointée que si une seule écriture lui répond, et que cette écriture
 * ne répond à aucune autre ligne. Ce qui reste ambigu attend un pointage à la main.
 */
export function pointageAutomatique(
  releve: readonly LigneRelevePointable[],
  ecritures: readonly EcriturePointable[],
): { releveLigneId: string; ligneId: string }[] {
  const choix = new Map<string, string[]>();
  for (const l of releve)
    choix.set(
      l.id,
      candidatsPointage(l, ecritures).map((e) => e.id),
    );
  const demandes = new Map<string, number>();
  for (const ids of choix.values())
    for (const id of ids) demandes.set(id, (demandes.get(id) ?? 0) + 1);
  const paires: { releveLigneId: string; ligneId: string }[] = [];
  for (const [releveLigneId, ids] of choix) {
    if (ids.length === 1 && demandes.get(ids[0]) === 1)
      paires.push({ releveLigneId, ligneId: ids[0] });
  }
  return paires;
}

export interface EtatCalcule {
  soldeComptable: number;
  ecrituresEnAttente: number;
  releveNonComptabilise: number;
  /** Ce que le relevé doit montrer : le solde comptable, moins ce que la banque n'a pas encore passé, plus ce que la
   * comptabilité n'a pas encore passé. */
  soldeReleveAttendu: number;
  /** Solde du relevé saisi moins le solde attendu ; null tant que le solde du relevé n'est pas saisi. */
  ecart: number | null;
}

export function etatRapprochement(e: {
  soldeComptable: number;
  enAttente: readonly number[];
  nonComptabilise: readonly number[];
  soldeReleve?: number | null;
}): EtatCalcule {
  const ecrituresEnAttente = e.enAttente.reduce((t, m) => t + m, 0);
  const releveNonComptabilise = e.nonComptabilise.reduce((t, m) => t + m, 0);
  const soldeReleveAttendu =
    e.soldeComptable - ecrituresEnAttente + releveNonComptabilise;
  return {
    soldeComptable: e.soldeComptable,
    ecrituresEnAttente,
    releveNonComptabilise,
    soldeReleveAttendu,
    ecart:
      e.soldeReleve === null || e.soldeReleve === undefined
        ? null
        : e.soldeReleve - soldeReleveAttendu,
  };
}

/**
 * La pièce d'une ligne du relevé sans écriture (frais, agios, intérêts) : la banque d'un côté, le compte choisi de
 * l'autre. Une sortie du relevé crédite la banque ; une entrée la débite.
 */
export function lignesComptabilisationReleve<C>(p: {
  montant: number;
  banque: C;
  contrepartie: C;
  libelle: string;
}): { compte: C; libelle: string; debit: number; credit: number }[] {
  const m = Math.abs(p.montant);
  const sortie = p.montant < 0;
  return [
    {
      compte: p.contrepartie,
      libelle: p.libelle,
      debit: sortie ? m : 0,
      credit: sortie ? 0 : m,
    },
    {
      compte: p.banque,
      libelle: p.libelle,
      debit: sortie ? 0 : m,
      credit: sortie ? m : 0,
    },
  ];
}

/** Le dernier jour du mois « AAAA-MM ». */
export function finDeMois(mois: string): string {
  const [a, m] = mois.split('-').map(Number);
  return new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
}
