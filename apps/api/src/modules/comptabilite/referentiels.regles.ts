/**
 * Règles des référentiels de la comptabilité (journaux, codes taxes, sections analytiques, articles, rattachements),
 * sans base de données.
 *
 * Tout ce qui sert à la saisie pointe vers un compte de détail actif du plan, et vers la bonne classe : un journal de
 * trésorerie vers la classe 5, une taxe vers la classe 4, une catégorie de dépense vers la classe 6, une catégorie de
 * recette ou un article vers la classe 7.
 */

export const TYPES_JOURNAL = [
  'achats',
  'ventes',
  'tresorerie',
  'operations_diverses',
  'a_nouveaux',
] as const;
export type TypeJournal = (typeof TYPES_JOURNAL)[number];

export const LIBELLES_TYPE_JOURNAL: Record<TypeJournal, string> = {
  achats: 'Achats',
  ventes: 'Ventes',
  tresorerie: 'Trésorerie',
  operations_diverses: 'Opérations diverses',
  a_nouveaux: 'À-nouveaux',
};

export const TYPES_TAXE = [
  'tva_collectee',
  'tva_deductible',
  'retenue',
] as const;
export type TypeTaxe = (typeof TYPES_TAXE)[number];

export const LIBELLES_TYPE_TAXE: Record<TypeTaxe, string> = {
  tva_collectee: 'TVA collectée',
  tva_deductible: 'TVA déductible',
  retenue: 'Retenue à la source',
};

/** Où le SYSCOHADA range chaque type de taxe : sert à proposer les bons comptes, pas à les imposer. */
export const RACINE_TYPE_TAXE: Record<TypeTaxe, string> = {
  tva_collectee: '443',
  tva_deductible: '445',
  retenue: '447',
};

export const STATUTS_REFERENTIEL = ['actif', 'sommeil'] as const;
export type StatutReferentiel = (typeof STATUTS_REFERENTIEL)[number];

/** Les activités de l'ERP (champ `activite` des opérations de Finances). */
export const ACTIVITES = [
  'vente',
  'locatif',
  'demarches',
  'construction',
  'general',
] as const;
export type Activite = (typeof ACTIVITES)[number];

export const LIBELLES_ACTIVITE: Record<Activite, string> = {
  vente: 'Ventes',
  locatif: 'Gestion locative',
  demarches: 'Démarches',
  construction: 'Construction',
  general: 'Général',
};

export const SENS_CATEGORIE = ['depense', 'recette'] as const;
export type SensCategorie = (typeof SENS_CATEGORIE)[number];

/** Les journaux qui ne dépendent d'aucun compte de trésorerie, créés en un clic. Les codes sont ceux du plan de travail. */
export const JOURNAUX_USUELS: ReadonlyArray<{
  code: string;
  intitule: string;
  type: TypeJournal;
}> = [
  { code: 'VT', intitule: 'Ventes', type: 'ventes' },
  { code: 'HA', intitule: 'Achats', type: 'achats' },
  { code: 'GL', intitule: 'Gestion locative', type: 'operations_diverses' },
  { code: 'OD', intitule: 'Opérations diverses', type: 'operations_diverses' },
  { code: 'AN', intitule: 'À-nouveaux', type: 'a_nouveaux' },
];

/** Les sections analytiques : une par activité de MTM, plus la structure (frais généraux). */
export const SECTIONS_USUELLES: ReadonlyArray<{
  code: string;
  intitule: string;
  activite: Activite | null;
}> = [
  { code: 'VEN', intitule: 'Ventes de terrains', activite: 'vente' },
  { code: 'LOC', intitule: 'Gestion locative', activite: 'locatif' },
  { code: 'SEJ', intitule: 'Séjours meublés', activite: null },
  { code: 'DEM', intitule: 'Démarches administratives', activite: 'demarches' },
  { code: 'LOT', intitule: 'Lotissements', activite: null },
  { code: 'CON', intitule: 'Construction', activite: 'construction' },
  { code: 'STR', intitule: 'Structure (frais généraux)', activite: 'general' },
];

/**
 * Comptes proposés pour les comptes de trésorerie et les catégories de Finances. Ce sont des propositions : rien n'est
 * rattaché sans un clic, et l'expert-comptable valide. Une catégorie ambiguë (« communication », « électricité et
 * internet ») n'a pas de proposition.
 */
export const PROPOSITIONS_TRESORERIE: Record<string, string> = {
  caisse: '5711',
  banque: '5211',
  wave: '552',
  orange_money: '552',
};
export const PROPOSITIONS_CATEGORIES: Record<
  SensCategorie,
  Record<string, string>
> = {
  depense: {
    salaires: '6611',
    loyer_bureaux: '6222',
    fournitures: '6047',
    honoraires_externes: '6324',
    transport: '6181',
  },
  recette: {},
};

/** Préfixe du code d'un journal de trésorerie, selon le type du compte de trésorerie. */
const PREFIXE_JOURNAL_TRESORERIE: Record<string, string> = {
  caisse: 'CA',
  banque: 'BQ',
  wave: 'MM',
  orange_money: 'MM',
};

/** Le compte du plan tel que les règles en ont besoin. */
export interface CompteVise {
  numero: string;
  classe: number;
  /** A-t-il des sous-comptes ? Alors c'est un compte de total, qui ne reçoit pas d'écriture. */
  aDesSousComptes: boolean;
  statut: string;
}

/** « bq 1 » → « BQ1 ». */
export function normaliserCode(code: string): string {
  return code.replace(/\s+/g, '').toUpperCase();
}

/** Le message d'erreur d'un code de journal, de section ou d'article, ou null s'il est bon. */
export function erreurCode(code: string, longueurMax = 6): string | null {
  if (!code) return 'Le code est obligatoire.';
  if (!/^[A-Z0-9]+$/.test(code))
    return 'Le code ne contient que des lettres sans accent et des chiffres.';
  if (code.length > longueurMax)
    return `Le code fait ${longueurMax} caractères au plus.`;
  return null;
}

/** Un compte qui reçoit des écritures : il existe, il est de détail, il est actif, et il est dans la bonne classe. */
export function erreurCompteDeSaisie(
  numero: string,
  compte: CompteVise | null,
  classes: readonly number[],
  usage: string,
): string | null {
  if (!compte) return `Le compte ${numero} n’existe pas dans le plan.`;
  if (!classes.includes(compte.classe)) {
    const liste =
      classes.length === 1
        ? `de classe ${classes[0]}`
        : `de classe ${classes.slice(0, -1).join(', ')} ou ${classes[classes.length - 1]}`;
    return `${usage} demande un compte ${liste} : ${numero} est en classe ${compte.classe}.`;
  }
  if (compte.aDesSousComptes)
    return `Le compte ${numero} regroupe des sous-comptes : choisissez l’un d’eux.`;
  if (compte.statut !== 'actif')
    return `Le compte ${numero} est en sommeil : réactivez-le d’abord.`;
  return null;
}

/** Un journal de trésorerie suit un compte de classe 5 ; les autres journaux n'ont pas de compte. */
export function erreurJournal(
  type: TypeJournal,
  compteNumero: string | null,
  compte: CompteVise | null,
): string | null {
  if (type !== 'tresorerie') {
    return compteNumero
      ? 'Seul un journal de trésorerie porte un compte.'
      : null;
  }
  if (!compteNumero)
    return 'Un journal de trésorerie a forcément un compte de classe 5 (banque, portefeuille ou caisse).';
  return erreurCompteDeSaisie(
    compteNumero,
    compte,
    [5],
    'Un journal de trésorerie',
  );
}

/** Une taxe : un taux de 0 à 100 avec deux décimales au plus, et un compte de classe 4. */
export function erreurTaxe(
  taux: number,
  compteNumero: string,
  compte: CompteVise | null,
): string | null {
  if (!Number.isFinite(taux) || taux < 0 || taux > 100)
    return 'Le taux est un pourcentage entre 0 et 100.';
  if (Math.round(taux * 100) !== taux * 100)
    return 'Le taux a deux décimales au plus.';
  return erreurCompteDeSaisie(compteNumero, compte, [4], 'Une taxe');
}

/** Une catégorie de dépense va en classe 6, une catégorie de recette en classe 7. */
export function erreurRattachementCategorie(
  sens: SensCategorie,
  compteNumero: string,
  compte: CompteVise | null,
): string | null {
  return sens === 'depense'
    ? erreurCompteDeSaisie(
        compteNumero,
        compte,
        [6],
        'Une catégorie de dépense',
      )
    : erreurCompteDeSaisie(
        compteNumero,
        compte,
        [7],
        'Une catégorie de recette',
      );
}

/** Une prestation facturée va en classe 7 ; sa taxe, s'il y en a une, est une TVA collectée. */
export function erreurArticle(
  compteNumero: string,
  compte: CompteVise | null,
  typeTaxe: string | null,
): string | null {
  if (typeTaxe && typeTaxe !== 'tva_collectee')
    return 'La taxe d’un article facturé est une TVA collectée.';
  return erreurCompteDeSaisie(compteNumero, compte, [7], 'Un article facturé');
}

/** Un compte de trésorerie de l'ERP (caisse, banque, Wave) suit un compte de classe 5. */
export function erreurRattachementTresorerie(
  compteNumero: string,
  compte: CompteVise | null,
): string | null {
  return erreurCompteDeSaisie(
    compteNumero,
    compte,
    [5],
    'Un compte de trésorerie',
  );
}

/** Le premier code libre pour le journal d'un compte de trésorerie : BQ1, BQ2… CA1, MM1. */
export function proposerCodeJournal(
  typeTresorerie: string,
  codesPris: ReadonlySet<string>,
): string {
  const prefixe = PREFIXE_JOURNAL_TRESORERIE[typeTresorerie] ?? 'TR';
  for (let n = 1; ; n++) {
    const code = `${prefixe}${n}`;
    if (!codesPris.has(code)) return code;
  }
}
