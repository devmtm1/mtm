/**
 * La comptabilité analytique et le pilotage (étape 18) : le résultat par activité (section analytique) et par dossier
 * (chantier, programme, dossier de vente, mission), et les soldes intermédiaires de gestion mois par mois.
 *
 * Tout part des lignes de charges et de produits (classes 6 à 8) des pièces validées. Un produit compte en plus, une
 * charge en moins : le résultat d'une activité est ses produits moins ses charges, et la somme des activités (avec la
 * part « sans activité ») redonne toujours le résultat de l'exercice. Montants en centimes.
 */
import {
  compteDeResultat,
  ventiler,
  type RubriqueCompte,
  type SoldeCompte,
} from './etats-financiers.regles';

/** Une ligne de charges ou de produits, additionnée par compte, activité, mois et dossier. */
export interface LigneAnalytique {
  numero: string;
  classe: number;
  rubrique: RubriqueCompte | null;
  /** Le code de la section (LOC, VEN…), ou null : sans activité. */
  section: string | null;
  /** AAAA-MM */
  mois: string;
  /** La clé du dossier (« chantier:… »), ou null : hors dossier. */
  dossier: string | null;
  /** Crédit − débit : positif pour un produit, négatif pour une charge. */
  montant: number;
}

export interface Resultat {
  produits: number;
  charges: number;
  resultat: number;
}

/**
 * Un produit ou une charge, selon le poste du compte de résultat (T… produits, R… charges) ; sans poste, selon le
 * numéro : 7 produits, 6 charges ; en classe 8, les numéros pairs (82, 84, 86, 88) sont des produits.
 */
export function estProduit(numero: string, rubrique: RubriqueCompte | null): boolean {
  if (rubrique) return rubrique.debit.startsWith('T');
  if (numero[0] === '7') return true;
  if (numero[0] === '8') return ['2', '4', '6', '8'].includes(numero[1] ?? '');
  return false;
}

const vide = (): Resultat => ({ produits: 0, charges: 0, resultat: 0 });

function ajouter(r: Resultat, l: LigneAnalytique): void {
  if (estProduit(l.numero, l.rubrique)) r.produits += l.montant;
  else r.charges -= l.montant;
  r.resultat += l.montant;
}

/** Produits, charges et résultat, regroupés par une clé (la section, le dossier, le mois). */
export function resultatPar(
  lignes: ReadonlyArray<LigneAnalytique>,
  cle: (l: LigneAnalytique) => string | null,
): Map<string | null, Resultat> {
  const m = new Map<string | null, Resultat>();
  for (const l of lignes) {
    const k = cle(l);
    const r = m.get(k) ?? vide();
    ajouter(r, l);
    m.set(k, r);
  }
  return m;
}

export function total(lignes: ReadonlyArray<LigneAnalytique>): Resultat {
  const r = vide();
  for (const l of lignes) ajouter(r, l);
  return r;
}

/** Les soldes intermédiaires de gestion du SYSCOHADA, dans l'ordre de la cascade du compte de résultat. */
export const SOLDES_DE_GESTION = [
  { code: 'XB', libelle: 'Chiffre d’affaires' },
  { code: 'XA', libelle: 'Marge commerciale' },
  { code: 'XC', libelle: 'Valeur ajoutée' },
  { code: 'XD', libelle: 'Excédent brut d’exploitation' },
  { code: 'XE', libelle: 'Résultat d’exploitation' },
  { code: 'XF', libelle: 'Résultat financier' },
  { code: 'XG', libelle: 'Résultat des activités ordinaires' },
  { code: 'XH', libelle: 'Résultat hors activités ordinaires' },
  { code: 'XI', libelle: 'Résultat net' },
] as const;

/** Les soldes de gestion d'un ensemble de lignes (un mois, ou toute la période). */
export function soldesDeGestion(lignes: ReadonlyArray<LigneAnalytique>): Map<string, number> {
  const parCompte = new Map<string, SoldeCompte>();
  for (const l of lignes) {
    const s = parCompte.get(l.numero) ?? {
      numero: l.numero,
      intitule: l.numero,
      classe: l.classe,
      solde: 0,
      rubrique: l.rubrique,
    };
    s.solde -= l.montant;
    parCompte.set(l.numero, s);
  }
  const cr = new Map(compteDeResultat(ventiler([...parCompte.values()])).map((p) => [p.code, p.montant]));
  return new Map(SOLDES_DE_GESTION.map((s) => [s.code, cr.get(s.code) ?? 0]));
}

/** Les mois d'une période, du premier au dernier (AAAA-MM). */
export function moisEntre(du: string, au: string): string[] {
  const mois: string[] = [];
  let [a, m] = du.slice(0, 7).split('-').map(Number);
  const fin = au.slice(0, 7);
  for (;;) {
    const courant = `${a}-${String(m).padStart(2, '0')}`;
    mois.push(courant);
    if (courant >= fin || mois.length > 36) break;
    m += 1;
    if (m > 12) {
      m = 1;
      a += 1;
    }
  }
  return mois;
}

/** Une opération de l'ERP, par son type et son identifiant (ceux de l'événement comptable). */
export type TypeDossier = 'chantier' | 'programme' | 'vente' | 'mission';

export const LIBELLES_DOSSIER: Record<TypeDossier, string> = {
  chantier: 'Chantiers',
  programme: 'Programmes et lotissements',
  vente: 'Dossiers de vente (hors programme)',
  mission: 'Missions de vérification',
};
