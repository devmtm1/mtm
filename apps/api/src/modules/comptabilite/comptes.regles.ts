/**
 * Règles du plan comptable (SYSCOHADA révisé), sans base de données.
 *
 * Le numéro porte tout : son premier chiffre est la classe (1 à 9) ; un compte est rangé sous le plus long numéro existant
 * qui le commence (4731 sous 473, sous 47, sous la classe 4). Un compte qui a des sous-comptes est un compte de total : on ne
 * passe d'écriture que sur un compte de détail actif.
 */

export const LONGUEUR_MAX_NUMERO = 10;

/** Les neuf classes du plan SYSCOHADA révisé. */
export const CLASSES: ReadonlyArray<{
  numero: number;
  intitule: string;
  bilan: boolean;
}> = [
  { numero: 1, intitule: 'Comptes de ressources durables', bilan: true },
  { numero: 2, intitule: 'Comptes d’actif immobilisé', bilan: true },
  { numero: 3, intitule: 'Comptes de stocks', bilan: true },
  { numero: 4, intitule: 'Comptes de tiers', bilan: true },
  { numero: 5, intitule: 'Comptes de trésorerie', bilan: true },
  {
    numero: 6,
    intitule: 'Comptes de charges des activités ordinaires',
    bilan: false,
  },
  {
    numero: 7,
    intitule: 'Comptes de produits des activités ordinaires',
    bilan: false,
  },
  {
    numero: 8,
    intitule: 'Comptes des autres charges et des autres produits',
    bilan: false,
  },
  {
    numero: 9,
    intitule:
      'Comptes des engagements hors bilan et de la comptabilité analytique de gestion',
    bilan: false,
  },
];

/** Nature d'un compte, comme dans Sage : elle guide les contrôles de saisie et les états. */
export const NATURES = [
  'capitaux',
  'immobilisation',
  'amortissement',
  'stock',
  'fournisseur',
  'client',
  'salarie',
  'tiers',
  'banque',
  'caisse',
  'tresorerie',
  'charge',
  'produit',
  'hors_bilan',
  'aucune',
] as const;
export type NatureCompte = (typeof NATURES)[number];

export const LIBELLES_NATURE: Record<NatureCompte, string> = {
  capitaux: 'Capitaux et dettes financières',
  immobilisation: 'Immobilisation',
  amortissement: 'Amortissement ou dépréciation',
  stock: 'Stock',
  fournisseur: 'Fournisseur',
  client: 'Client',
  salarie: 'Personnel',
  tiers: 'Autre tiers',
  banque: 'Banque',
  caisse: 'Caisse',
  tresorerie: 'Autre trésorerie',
  charge: 'Charge',
  produit: 'Produit',
  hors_bilan: 'Hors bilan',
  aucune: 'Aucune',
};

/** Report à nouveau à la clôture : aucun (gestion), le solde, ou le détail des lignes non lettrées (tiers). */
export const REPORTS = ['aucun', 'solde', 'detail'] as const;
export type ReportANouveau = (typeof REPORTS)[number];

export const STATUTS_COMPTE = ['actif', 'sommeil'] as const;
export type StatutCompte = (typeof STATUTS_COMPTE)[number];

export const ORIGINES_COMPTE = ['syscohada', 'import', 'saisie'] as const;
export type OrigineCompte = (typeof ORIGINES_COMPTE)[number];

export interface ParametresCompte {
  nature: NatureCompte;
  collectif: boolean;
  lettrable: boolean;
  reportANouveau: ReportANouveau;
}

export function classeDe(numero: string): number {
  return Number(numero[0]);
}

/** Les deux premiers chiffres, ou plus, commencent-ils par l'un de ces préfixes ? */
const commencePar = (numero: string, ...prefixes: string[]) =>
  prefixes.some((p) => numero.startsWith(p));

/** La nature qu'un compte prend par défaut, d'après son numéro. */
export function natureParDefaut(numero: string): NatureCompte {
  const classe = classeDe(numero);
  if (classe === 1) return 'capitaux';
  if (classe === 2)
    return commencePar(numero, '28', '29') ? 'amortissement' : 'immobilisation';
  if (classe === 3)
    return commencePar(numero, '39') ? 'amortissement' : 'stock';
  if (classe === 4) {
    if (commencePar(numero, '49')) return 'amortissement';
    if (commencePar(numero, '40')) return 'fournisseur';
    if (commencePar(numero, '41')) return 'client';
    if (commencePar(numero, '42')) return 'salarie';
    return 'tiers';
  }
  if (classe === 5) {
    if (commencePar(numero, '59')) return 'amortissement';
    if (commencePar(numero, '52', '53', '54', '55')) return 'banque';
    if (commencePar(numero, '57')) return 'caisse';
    return 'tresorerie';
  }
  if (classe === 6) return 'charge';
  if (classe === 7) return 'produit';
  if (classe === 8) {
    // Classe 8 : les numéros pairs sont des produits (82, 84, 86, 88), les impairs des charges (81, 83, 85, 87, 89).
    const deuxieme = Number(numero[1] ?? '1');
    return deuxieme % 2 === 0 ? 'produit' : 'charge';
  }
  if (classe === 9) return 'hors_bilan';
  return 'aucune';
}

/**
 * Un compte collectif regroupe des tiers (comme dans Sage) : clients, fournisseurs, personnel, associés, et les
 * intermédiaires pour compte de tiers (4731 Mandants, 4732 Mandataires…), au cœur du métier de MTM.
 */
export function collectifParDefaut(numero: string): boolean {
  const nature = natureParDefaut(numero);
  if (nature === 'fournisseur' || nature === 'client' || nature === 'salarie')
    return true;
  return commencePar(numero, '46', '473');
}

/** Les comptes qu'on rapproche ligne à ligne (lettrage) : les collectifs, les débiteurs et créditeurs divers, les virements internes. */
export function lettrableParDefaut(numero: string): boolean {
  return collectifParDefaut(numero) || commencePar(numero, '471', '585');
}

export function reportParDefaut(numero: string): ReportANouveau {
  const classe = classeDe(numero);
  if (classe >= 6 && classe <= 8) return 'aucun';
  return lettrableParDefaut(numero) ? 'detail' : 'solde';
}

export function parametresParDefaut(numero: string): ParametresCompte {
  return {
    nature: natureParDefaut(numero),
    collectif: collectifParDefaut(numero),
    lettrable: lettrableParDefaut(numero),
    reportANouveau: reportParDefaut(numero),
  };
}

/** Le numéro saisi, sans espaces ni points (« 471 100 », « 471.100 » → « 471100 »). */
export function normaliserNumero(saisie: string): string {
  return (saisie ?? '').replace(/[\s.\-_]/g, '');
}

/** Ce qui empêche ce numéro d'exister (null : il convient). */
export function erreurFormatNumero(numero: string): string | null {
  if (!numero) return 'Le numéro de compte est obligatoire.';
  if (!/^\d+$/.test(numero))
    return 'Un numéro de compte ne contient que des chiffres.';
  if (numero[0] === '0')
    return 'Un numéro de compte commence par sa classe, de 1 à 9.';
  if (numero.length > LONGUEUR_MAX_NUMERO) {
    return `Un numéro de compte compte au plus ${LONGUEUR_MAX_NUMERO} chiffres.`;
  }
  return null;
}

/** Le compte sous lequel celui-ci se range : le plus long numéro existant qui le commence. */
export function parentDe(
  numero: string,
  existants: ReadonlySet<string>,
): string | null {
  for (let longueur = numero.length - 1; longueur >= 1; longueur--) {
    const prefixe = numero.slice(0, longueur);
    if (existants.has(prefixe)) return prefixe;
  }
  return null;
}

/** Ce qui empêche de créer ce compte dans le plan (null : il peut l'être). */
export function erreurCreationCompte(
  numero: string,
  existants: ReadonlySet<string>,
): string | null {
  const format = erreurFormatNumero(numero);
  if (format) return format;
  if (numero.length < 2)
    return 'Les neuf classes existent déjà : un compte compte au moins deux chiffres.';
  if (existants.has(numero)) return `Le compte ${numero} existe déjà.`;
  if (!parentDe(numero, existants)) {
    return `Aucun compte du plan ne commence ${numero} : il doit se ranger sous un compte de sa classe.`;
  }
  return null;
}

/** Ce qui empêche de supprimer ce compte (null : il peut l'être). */
export function erreurSuppressionCompte(compte: {
  numero: string;
  mouvemente: boolean;
  sousComptes: number;
}): string | null {
  if (compte.numero.length < 2) return 'Une classe du plan ne se supprime pas.';
  if (compte.mouvemente) {
    return 'Ce compte a reçu des écritures : il ne se supprime pas. Mettez-le en sommeil pour qu’il ne serve plus.';
  }
  if (compte.sousComptes > 0) {
    return 'Ce compte a des sous-comptes : supprimez-les d’abord, ou mettez-le en sommeil.';
  }
  return null;
}

// ------------------------------------------------------------------ import d'un plan (Sage, Excel)

export interface LigneImport {
  /** Numéro de la ligne dans le fichier, pour les messages. */
  ligne: number;
  numero: string;
  intitule: string;
  /** Le numéro tel qu'il est écrit dans le fichier, quand il a été lu autrement (40110000 lu 4011). */
  ecrit?: string;
}

/** En dessous de 6 chiffres, un plan n'est pas « à longueur fixe » : ses numéros se lisent tels quels. */
const LONGUEUR_FIXE_MIN = 6;

/**
 * La longueur fixe d'un plan exporté de Sage, qui complète les numéros par des zéros (8 chiffres le plus souvent :
 * 40110000 pour 4011). C'est celle d'au moins 80 % des numéros, à partir de 6 chiffres ; sinon le plan n'en a pas.
 */
export function longueurFixeDuPlan(numeros: readonly string[]): number | null {
  if (numeros.length === 0) return null;
  const parLongueur = new Map<number, number>();
  for (const n of numeros)
    parLongueur.set(n.length, (parLongueur.get(n.length) ?? 0) + 1);
  const [longueur, nombre] = [...parLongueur].sort((a, b) => b[1] - a[1])[0];
  return longueur >= LONGUEUR_FIXE_MIN && nombre >= numeros.length * 0.8
    ? longueur
    : null;
}

/**
 * Le numéro sans les zéros que Sage ajoute pour la longueur fixe : le plus long, en retirant les zéros de la fin un à un,
 * qui existe déjà dans le plan (49000000 → 490 s'il existe, sinon 49) ; s'il n'en existe aucun, le plus court, d'au
 * moins deux chiffres (40811000 → 40811). Un numéro déjà présent tel quel est gardé.
 */
export function numeroSansRemplissage(
  numero: string,
  existants: ReadonlySet<string>,
): string {
  let candidat = numero;
  while (candidat.length > 2 && candidat.endsWith('0')) {
    if (existants.has(candidat)) return candidat;
    candidat = candidat.slice(0, -1);
  }
  return candidat;
}

export interface RejetImport {
  ligne: number;
  valeur: string;
  raison: string;
}

const sansAccents = (texte: string) =>
  texte.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** Repère les colonnes « numéro » et « intitulé » d'après l'en-tête ; sans en-tête, les deux premières colonnes. */
export function colonnesDuPlan(premiere: string[]): {
  numero: number;
  intitule: number;
  entete: boolean;
} {
  const entetes = premiere.map(sansAccents);
  const numero = entetes.findIndex((e) =>
    /^(n[°o]?\.?\s*(de\s*)?compte|numero( de compte)?|compte( general)?|code)$/.test(
      e,
    ),
  );
  const intitule = entetes.findIndex((e) =>
    /^(intitule|libelle|designation|nom)( du compte)?$/.test(e),
  );
  if (numero >= 0 && intitule >= 0) return { numero, intitule, entete: true };
  return { numero: 0, intitule: 1, entete: false };
}

/**
 * Lit les lignes d'un plan exporté (Sage, Excel) : numéro et intitulé. Les lignes vides sont ignorées ; une ligne au numéro
 * invalide ou sans intitulé est rejetée avec sa raison ; un numéro présent deux fois n'est gardé qu'une fois. Un plan
 * Sage à longueur fixe (40110000) se lit sans ses zéros de remplissage, d'après les comptes `existants` du plan.
 */
export function lireLignesDuPlan(
  lignes: string[][],
  existants: ReadonlySet<string> = new Set(),
): {
  comptes: LigneImport[];
  rejets: RejetImport[];
  longueurFixe: number | null;
} {
  const lus: LigneImport[] = [];
  const rejets: RejetImport[] = [];
  if (lignes.length === 0) return { comptes: [], rejets, longueurFixe: null };
  const colonnes = colonnesDuPlan(lignes[0]);
  lignes.forEach((cellules, index) => {
    if (index === 0 && colonnes.entete) return;
    const brut = (cellules[colonnes.numero] ?? '').trim();
    const intitule = (cellules[colonnes.intitule] ?? '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!brut && !intitule) return;
    const ligne = index + 1;
    const numero = normaliserNumero(brut);
    const erreur = erreurFormatNumero(numero);
    if (erreur) {
      rejets.push({ ligne, valeur: brut, raison: erreur });
      return;
    }
    if (!intitule) {
      rejets.push({ ligne, valeur: brut, raison: 'L’intitulé est vide.' });
      return;
    }
    if (intitule.length > 200) {
      rejets.push({
        ligne,
        valeur: brut,
        raison: 'L’intitulé dépasse 200 caractères.',
      });
      return;
    }
    lus.push({ ligne, numero, intitule });
  });

  const longueurFixe = longueurFixeDuPlan(lus.map((c) => c.numero));
  const comptes: LigneImport[] = [];
  const vus = new Set<string>();
  for (const lu of lus) {
    const numero =
      longueurFixe && lu.numero.length === longueurFixe
        ? numeroSansRemplissage(lu.numero, existants)
        : lu.numero;
    const ecrit = numero === lu.numero ? undefined : lu.numero;
    if (vus.has(numero)) {
      rejets.push({
        ligne: lu.ligne,
        valeur: lu.numero,
        raison: ecrit
          ? `Lu comme le compte ${numero}, qui figure déjà plus haut dans le fichier.`
          : 'Ce numéro figure déjà plus haut dans le fichier.',
      });
      continue;
    }
    vus.add(numero);
    comptes.push({ ...lu, numero, ...(ecrit ? { ecrit } : {}) });
  }
  rejets.sort((a, b) => a.ligne - b.ligne);
  return { comptes, rejets, longueurFixe };
}
