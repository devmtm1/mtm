/**
 * Les immobilisations et leurs amortissements. Montants en centimes.
 *
 * Règles retenues (à confirmer par l'expert-comptable) :
 * - l'amortissement est linéaire, par mois entiers, à partir du mois de mise en service ;
 * - la dotation mensuelle est arrondie au franc ; le dernier mois prend l'écart, pour que la somme des dotations égale
 *   exactement la valeur à amortir (valeur d'origine moins valeur résiduelle) ;
 * - le mois d'une sortie (cession, mise au rebut) compte entier.
 */

const FRANC = 100;

/** « 2026-11 » → le mois suivant. */
export function moisSuivant(mois: string): string {
  const [a, m] = mois.split('-').map(Number);
  return m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, '0')}`;
}

/** Le mois d'une date ISO : « 2026-11-30 » → « 2026-11 ». */
export const moisDe = (jour: string) => jour.slice(0, 7);

/** Le dernier jour d'un mois « AAAA-MM ». */
export function finDuMois(mois: string): string {
  const [a, m] = mois.split('-').map(Number);
  const dernier = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return `${mois}-${String(dernier).padStart(2, '0')}`;
}

/** Les mois de `du` à `au` compris (vide si `au` précède `du`). */
export function moisEntre(du: string, au: string): string[] {
  const mois: string[] = [];
  for (let m = du; m <= au; m = moisSuivant(m)) mois.push(m);
  return mois;
}

export interface LignePlan {
  mois: string;
  dotation: number;
  cumul: number;
  /** Valeur nette comptable à la fin du mois (valeur d'origine moins le cumul). */
  vnc: number;
}

/**
 * Le plan d'amortissement linéaire, mois par mois. Sans durée (un terrain), rien ne s'amortit.
 */
export function planAmortissement(p: {
  valeurOrigine: number;
  valeurResiduelle: number;
  dureeMois: number | null;
  debut: string;
}): LignePlan[] {
  const base = p.valeurOrigine - p.valeurResiduelle;
  if (!p.dureeMois || p.dureeMois <= 0 || base <= 0) return [];
  const mensuelle = Math.round(base / p.dureeMois / FRANC) * FRANC;
  const plan: LignePlan[] = [];
  let cumul = 0;
  let mois = p.debut;
  for (let i = 1; i <= p.dureeMois; i++) {
    const dotation =
      i === p.dureeMois ? base - cumul : Math.min(mensuelle, base - cumul);
    cumul += dotation;
    plan.push({ mois, dotation, cumul, vnc: p.valeurOrigine - cumul });
    mois = moisSuivant(mois);
  }
  return plan;
}

/** Le plan regroupé par année civile : dotation de l'année, cumul et valeur nette à la fin de l'année. */
export function planParAnnee(plan: readonly LignePlan[]) {
  const annees = new Map<
    string,
    {
      annee: string;
      mois: number;
      dotation: number;
      cumul: number;
      vnc: number;
    }
  >();
  for (const l of plan) {
    const annee = l.mois.slice(0, 4);
    const a = annees.get(annee) ?? {
      annee,
      mois: 0,
      dotation: 0,
      cumul: 0,
      vnc: 0,
    };
    a.mois += 1;
    a.dotation += l.dotation;
    a.cumul = l.cumul;
    a.vnc = l.vnc;
    annees.set(annee, a);
  }
  return [...annees.values()];
}

/** Le cumul du plan à la fin d'un mois (0 avant le début, tout après la fin). */
export function cumulAu(plan: readonly LignePlan[], mois: string): number {
  let cumul = 0;
  for (const l of plan) {
    if (l.mois > mois) break;
    cumul = l.cumul;
  }
  return cumul;
}

/**
 * Le compte d'amortissement d'un compte d'immobilisation, selon la règle du plan SYSCOHADA : « 28 » suivi des chiffres
 * du compte après le « 2 » (2441 → 2844, 2451 → 2845, 213 → 2813), en prenant le plus long qui existe au plan.
 */
export function compteAmortissementPropose(
  numero: string,
  existe: (numero: string) => boolean,
): string | null {
  for (let n = numero.length; n >= 2; n--) {
    const candidat = `28${numero.slice(1, n)}`;
    if (candidat.length > 2 && existe(candidat)) return candidat;
  }
  return null;
}

/** Les comptes proposés pour une immobilisation, selon qu'elle est incorporelle (21) ou corporelle. */
export function comptesProposes(numero: string) {
  const incorporelle = numero.startsWith('21');
  return {
    dotation: incorporelle ? '6812' : '6813',
    valeurSortie: incorporelle ? '811' : '812',
    produitCession: incorporelle ? '821' : '822',
    creanceCession: incorporelle ? '4851' : '4852',
  };
}

/** Ce qui empêche d'enregistrer cette immobilisation ; null si elle convient. */
export function erreurImmobilisation(p: {
  compteNumero: string;
  compteAmortissementNumero: string | null;
  compteDotationNumero: string | null;
  valeurOrigine: number;
  valeurResiduelle: number;
  dureeMois: number | null;
  dateAcquisition: string;
  dateMiseEnService: string;
  comptabiliseDepuis: string;
}): string | null {
  if (!/^2[0-7]/.test(p.compteNumero))
    return 'Une immobilisation va sur un compte de classe 2 (pas 28 ni 29, qui sont les amortissements et les dépréciations).';
  if (p.valeurOrigine <= 0) return 'La valeur d’origine doit être positive.';
  if (p.valeurResiduelle < 0 || p.valeurResiduelle >= p.valeurOrigine)
    return 'La valeur résiduelle est positive et reste sous la valeur d’origine.';
  if (p.dateMiseEnService < p.dateAcquisition)
    return 'La mise en service ne peut pas précéder l’acquisition.';
  if (p.dureeMois !== null) {
    if (!Number.isInteger(p.dureeMois) || p.dureeMois < 1 || p.dureeMois > 1200)
      return 'La durée d’amortissement se compte en mois, de 1 à 1 200.';
    if (!p.compteAmortissementNumero?.startsWith('28'))
      return 'Choisissez le compte d’amortissement (28…).';
    if (!p.compteDotationNumero?.startsWith('681'))
      return 'Choisissez le compte de dotation (681…).';
    if (p.comptabiliseDepuis < moisDe(p.dateMiseEnService))
      return 'Les dotations ne se passent qu’à partir du mois de mise en service.';
  }
  return null;
}

export interface LigneEcritureImmo {
  compteNumero: string;
  libelle: string;
  debit: number;
  credit: number;
  /** La section analytique de la dotation, s'il y en a une. */
  section?: string | null;
}

/** La dotation d'une immobilisation : la charge (681) au débit, l'amortissement (28) au crédit. */
export function lignesDotation(p: {
  montant: number;
  compteDotation: string;
  compteAmortissement: string;
  section: string | null;
  libelle: string;
}): LigneEcritureImmo[] {
  if (p.montant <= 0) return [];
  return [
    {
      compteNumero: p.compteDotation,
      libelle: p.libelle,
      debit: p.montant,
      credit: 0,
      section: p.section,
    },
    {
      compteNumero: p.compteAmortissement,
      libelle: p.libelle,
      debit: 0,
      credit: p.montant,
    },
  ];
}

/**
 * La sortie d'une immobilisation : ses amortissements (28) et sa valeur nette (81) au débit, sa valeur d'origine (2)
 * au crédit ; pour une cession, le prix au débit de la contrepartie (créance ou trésorerie) et au crédit du produit
 * de cession (82). Une ligne à zéro n'est pas écrite.
 */
export function lignesSortie(p: {
  valeurOrigine: number;
  cumulAmorti: number;
  prix: number;
  compteImmobilisation: string;
  compteAmortissement: string | null;
  compteValeurSortie: string;
  compteProduit: string;
  compteContrepartie: string | null;
  libelle: string;
}): LigneEcritureImmo[] {
  if (p.cumulAmorti > p.valeurOrigine)
    throw new Error('Les amortissements dépassent la valeur d’origine.');
  const lignes: LigneEcritureImmo[] = [];
  const ajouter = (compteNumero: string, debit: number, credit: number) => {
    if (debit > 0 || credit > 0)
      lignes.push({ compteNumero, libelle: p.libelle, debit, credit });
  };
  if (p.cumulAmorti > 0) {
    if (!p.compteAmortissement)
      throw new Error('Il manque le compte d’amortissement.');
    ajouter(p.compteAmortissement, p.cumulAmorti, 0);
  }
  ajouter(p.compteValeurSortie, p.valeurOrigine - p.cumulAmorti, 0);
  ajouter(p.compteImmobilisation, 0, p.valeurOrigine);
  if (p.prix > 0) {
    if (!p.compteContrepartie)
      throw new Error('Il manque le compte qui reçoit le prix de cession.');
    ajouter(p.compteContrepartie, p.prix, 0);
    ajouter(p.compteProduit, 0, p.prix);
  }
  return lignes;
}

/** « IMM-0007 ». */
export const codeImmobilisation = (numero: number) =>
  `IMM-${String(numero).padStart(4, '0')}`;
