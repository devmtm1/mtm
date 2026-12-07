/**
 * Échanges avec Sage 100 (étape 19), sans base de données : le fichier d'écritures au format d'import paramétrable,
 * la balance au même format, et la comparaison de la balance de l'ERP avec celle de Sage à la fin d'un mois.
 * Montants en centimes entiers.
 */
import {
  longueurFixeDuPlan,
  normaliserNumero,
  numeroSansRemplissage,
  type RejetImport,
} from './comptes.regles';
import { colonnesBalance, sansAccents } from './reprise.regles';

// ---------------------------------------------------------------- le format

/** Les colonnes possibles du fichier d'écritures, avec le nom à donner au champ dans le format d'import de Sage. */
export const CHAMPS_SAGE = [
  { code: 'journal', libelle: 'Code journal' },
  { code: 'date', libelle: 'Date' },
  { code: 'piece', libelle: 'N° de pièce' },
  { code: 'reference', libelle: 'Référence' },
  { code: 'compte', libelle: 'N° compte général' },
  { code: 'tiers', libelle: 'N° compte tiers' },
  { code: 'libelle', libelle: 'Libellé écriture' },
  { code: 'debit', libelle: 'Montant débit' },
  { code: 'credit', libelle: 'Montant crédit' },
  { code: 'sens', libelle: 'Sens (D ou C)' },
  { code: 'montant', libelle: 'Montant' },
  { code: 'echeance', libelle: 'Date d’échéance' },
  { code: 'section', libelle: 'Section analytique' },
] as const;

export type ChampSage = (typeof CHAMPS_SAGE)[number]['code'];

export const COLONNES_PAR_DEFAUT: ChampSage[] = [
  'journal',
  'date',
  'piece',
  'reference',
  'compte',
  'tiers',
  'libelle',
  'debit',
  'credit',
  'echeance',
  'section',
];

export const FORMATS_DATE = [
  'JJMMAA',
  'JJMMAAAA',
  'JJ/MM/AAAA',
  'AAAA-MM-JJ',
] as const;
export type FormatDate = (typeof FORMATS_DATE)[number];

export const SEPARATEURS = [';', ',', 'tab'] as const;
export const ENCODAGES = ['windows-1252', 'utf-8'] as const;

/**
 * Les longueurs usuelles des zones de Sage 100 (libellé de l'écriture, référence), utilisées quand on coupe les textes.
 * À confirmer par l'expert-comptable sur sa version de Sage.
 */
export const LONGUEURS_SAGE = { libelle: 35, reference: 17 } as const;

export interface FormatSage {
  colonnes: ChampSage[];
  separateur: (typeof SEPARATEURS)[number];
  formatDate: FormatDate;
  separateurDecimal: ',' | '.';
  entete: boolean;
  longueurCompte: number | null;
  encodage: (typeof ENCODAGES)[number];
  tronquerTextes: boolean;
}

export const FORMAT_PAR_DEFAUT: FormatSage = {
  colonnes: COLONNES_PAR_DEFAUT,
  separateur: ';',
  formatDate: 'JJ/MM/AAAA',
  separateurDecimal: ',',
  entete: false,
  longueurCompte: null,
  encodage: 'windows-1252',
  tronquerTextes: true,
};

/** Ce qui empêche ce format de produire un fichier lisible (null : il convient). */
export function erreurFormat(f: FormatSage): string | null {
  const connus = new Set<string>(CHAMPS_SAGE.map((c) => c.code));
  if (f.colonnes.length === 0) return 'Choisissez au moins une colonne.';
  const inconnue = f.colonnes.find((c) => !connus.has(c));
  if (inconnue) return `La colonne « ${inconnue} » n’existe pas.`;
  if (new Set(f.colonnes).size !== f.colonnes.length)
    return 'Une colonne ne peut figurer qu’une fois.';
  for (const c of ['journal', 'date', 'compte'] as const) {
    if (!f.colonnes.includes(c))
      return `La colonne « ${libelleChamp(c)} » est obligatoire : Sage en a besoin.`;
  }
  const montants =
    (f.colonnes.includes('debit') && f.colonnes.includes('credit')) ||
    (f.colonnes.includes('montant') && f.colonnes.includes('sens'));
  if (!montants)
    return 'Il faut les montants : soit « Montant débit » et « Montant crédit », soit « Montant » et « Sens ».';
  if (f.separateur === f.separateurDecimal)
    return 'Le séparateur des colonnes et celui des décimales doivent être différents.';
  if (
    f.longueurCompte !== null &&
    (!Number.isInteger(f.longueurCompte) ||
      f.longueurCompte < 4 ||
      f.longueurCompte > 13)
  )
    return 'La longueur des numéros de compte va de 4 à 13 chiffres.';
  return null;
}

export const libelleChamp = (code: string) =>
  CHAMPS_SAGE.find((c) => c.code === code)?.libelle ?? code;

// ---------------------------------------------------------------- le fichier d'écritures

export interface EcritureSage {
  journal: string;
  /** AAAA-MM-JJ */
  date: string;
  piece: string;
  reference: string | null;
  compte: string;
  tiers: string | null;
  libelle: string;
  debit: number;
  credit: number;
  /** AAAA-MM-JJ */
  echeance: string | null;
  section: string | null;
}

/** Une date AAAA-MM-JJ au format choisi. */
export function dateSage(iso: string, format: FormatDate): string {
  const [a, m, j] = iso.split('-');
  switch (format) {
    case 'JJMMAA':
      return `${j}${m}${a.slice(2)}`;
    case 'JJMMAAAA':
      return `${j}${m}${a}`;
    case 'JJ/MM/AAAA':
      return `${j}/${m}/${a}`;
    default:
      return iso;
  }
}

/** Un montant en centimes, sans séparateur de milliers ; les décimales seulement s'il y en a. */
export function montantSage(centimes: number, decimal: ',' | '.'): string {
  const entier = Math.trunc(Math.abs(centimes) / 100);
  const reste = Math.abs(centimes) % 100;
  const texte = reste
    ? `${entier}${decimal}${String(reste).padStart(2, '0')}`
    : `${entier}`;
  return centimes < 0 ? `-${texte}` : texte;
}

/** Le numéro complété par des zéros à droite, comme dans un plan Sage à longueur fixe (4011 → 40110000). */
export const compteSage = (numero: string, longueur: number | null) =>
  longueur && numero.length < longueur ? numero.padEnd(longueur, '0') : numero;

/** Un texte sans retour à la ligne ni séparateur de colonne, coupé si demandé. */
function texteSage(
  texte: string | null,
  separateur: string,
  longueur: number | null,
): string {
  let t = (texte ?? '').replace(/[\r\n\t]+/g, ' ');
  t = t.split(separateur).join(' ').replace(/\s+/g, ' ').trim();
  return longueur ? t.slice(0, longueur).trim() : t;
}

export const caractereSeparateur = (s: FormatSage['separateur']) =>
  s === 'tab' ? '\t' : s;

/** Une ligne du fichier, colonne par colonne. */
export function ligneSage(e: EcritureSage, f: FormatSage): string {
  const sep = caractereSeparateur(f.separateur);
  const couper = (n: number) => (f.tronquerTextes ? n : null);
  const valeurs = f.colonnes.map((c): string => {
    switch (c) {
      case 'journal':
        return texteSage(e.journal, sep, null);
      case 'date':
        return dateSage(e.date, f.formatDate);
      case 'piece':
        return texteSage(e.piece, sep, null);
      case 'reference':
        return texteSage(e.reference, sep, couper(LONGUEURS_SAGE.reference));
      case 'compte':
        return compteSage(e.compte, f.longueurCompte);
      case 'tiers':
        return texteSage(e.tiers, sep, null);
      case 'libelle':
        return texteSage(e.libelle, sep, couper(LONGUEURS_SAGE.libelle));
      case 'debit':
        return e.debit ? montantSage(e.debit, f.separateurDecimal) : '';
      case 'credit':
        return e.credit ? montantSage(e.credit, f.separateurDecimal) : '';
      case 'sens':
        return e.debit ? 'D' : 'C';
      case 'montant':
        return montantSage(e.debit || e.credit, f.separateurDecimal);
      case 'echeance':
        return e.echeance ? dateSage(e.echeance, f.formatDate) : '';
      case 'section':
        return texteSage(e.section, sep, null);
    }
  });
  return valeurs.join(sep);
}

/** Le fichier entier : l'en-tête si demandé, une ligne par écriture, fins de ligne Windows. */
export function fichierEcritures(
  ecritures: readonly EcritureSage[],
  f: FormatSage,
): string {
  const lignes = ecritures.map((e) => ligneSage(e, f));
  if (f.entete)
    lignes.unshift(
      f.colonnes
        .map((c) => libelleChamp(c))
        .join(caractereSeparateur(f.separateur)),
    );
  return lignes.length ? `${lignes.join('\r\n')}\r\n` : '';
}

// ---------------------------------------------------------------- la balance au même format

export interface LigneBalanceSage {
  compte: string;
  intitule: string;
  /** Le solde, positif au débit. */
  solde: number;
}

/** La balance : n° de compte, intitulé, solde débiteur, solde créditeur, avec un en-tête que la comparaison sait relire. */
export function fichierBalance(
  lignes: readonly LigneBalanceSage[],
  f: FormatSage,
): string {
  const sep = caractereSeparateur(f.separateur);
  const sortie = [
    ['N° compte', 'Intitulé', 'Solde débiteur', 'Solde créditeur'].join(sep),
  ];
  for (const l of lignes) {
    if (l.solde === 0) continue;
    sortie.push(
      [
        compteSage(l.compte, f.longueurCompte),
        texteSage(l.intitule, sep, null),
        l.solde > 0 ? montantSage(l.solde, f.separateurDecimal) : '',
        l.solde < 0 ? montantSage(-l.solde, f.separateurDecimal) : '',
      ].join(sep),
    );
  }
  return `${sortie.join('\r\n')}\r\n`;
}

// ---------------------------------------------------------------- l'encodage

/** Les caractères de Windows-1252 entre 0x80 et 0x9F qui ne sont pas ceux de Latin-1. */
const CP1252: Record<string, number> = {
  '€': 0x80,
  '‚': 0x82,
  ƒ: 0x83,
  '„': 0x84,
  '…': 0x85,
  '†': 0x86,
  '‡': 0x87,
  ˆ: 0x88,
  '‰': 0x89,
  Š: 0x8a,
  '‹': 0x8b,
  Œ: 0x8c,
  Ž: 0x8e,
  '‘': 0x91,
  '’': 0x92,
  '“': 0x93,
  '”': 0x94,
  '•': 0x95,
  '–': 0x96,
  '—': 0x97,
  '˜': 0x98,
  '™': 0x99,
  š: 0x9a,
  '›': 0x9b,
  œ: 0x9c,
  ž: 0x9e,
  Ÿ: 0x9f,
};

/**
 * Le texte en octets. En Windows-1252, un caractère qui n'y existe pas devient « ? » ; les espaces insécables
 * deviennent des espaces simples.
 */
export function encoder(
  texte: string,
  encodage: FormatSage['encodage'],
): Buffer {
  if (encodage === 'utf-8') return Buffer.from(texte, 'utf-8');
  const octets: number[] = [];
  for (const car of texte.replace(/[\u00a0\u202f]/g, ' ')) {
    const code = car.codePointAt(0)!;
    if (code < 0x80 || (code >= 0xa0 && code <= 0xff)) octets.push(code);
    else octets.push(CP1252[car] ?? 0x3f);
  }
  return Buffer.from(octets);
}

// ---------------------------------------------------------------- la comparaison des balances

/**
 * Un montant lu au centime près (« 1 600 000,50 », « (250,00) », « 1.250.000 »), en centimes ; null si illisible.
 * Mêmes règles que la lecture des relevés bancaires, sans l'arrondi au franc : la comparaison doit voir un écart de
 * 50 centimes.
 */
export function lireCentimes(brut: string): number | null {
  let texte = brut.replace(/\s/g, '').replace(/FCFA|XOF|CFA|F$/gi, '');
  if (texte === '') return null;
  let negatif = false;
  if (/^\(.*\)$/.test(texte)) {
    negatif = true;
    texte = texte.slice(1, -1);
  }
  if (texte.startsWith('-')) {
    negatif = !negatif;
    texte = texte.slice(1);
  } else if (texte.startsWith('+')) texte = texte.slice(1);
  if (!/^[\d.,]+$/.test(texte)) return null;
  const virgule = texte.lastIndexOf(',');
  const point = texte.lastIndexOf('.');
  let decimal = -1;
  if (virgule >= 0 && point >= 0) decimal = Math.max(virgule, point);
  else if (virgule >= 0) decimal = virgule;
  else if (point >= 0) {
    const apres = texte.length - point - 1;
    decimal = apres <= 2 && texte.split('.').length === 2 ? point : -1;
  }
  const entier = (decimal >= 0 ? texte.slice(0, decimal) : texte).replace(
    /[.,]/g,
    '',
  );
  const fraction = decimal >= 0 ? texte.slice(decimal + 1) : '';
  if (!/^\d*$/.test(entier) || !/^\d{0,2}$/.test(fraction)) return null;
  const centimes =
    Number(entier || '0') * 100 + Number(fraction.padEnd(2, '0') || '0');
  if (!Number.isSafeInteger(centimes)) return null;
  return negatif ? -centimes : centimes;
}

export interface LectureBalanceSage {
  lignesLues: number;
  /** Le solde de chaque compte (positif au débit), lignes d'un même compte additionnées. */
  soldes: Map<string, number>;
  rejets: RejetImport[];
  longueurFixe: number | null;
}

/**
 * Lit une balance générale exportée de Sage (même en-têtes que la reprise de l'étape 10). Les lignes de total sont
 * ignorées, les lignes d'un même compte additionnées (une balance par tiers donne ainsi le solde du compte), les numéros
 * à longueur fixe ramenés à ceux du plan de l'ERP.
 */
export function lireBalanceSage(
  lignes: readonly (readonly string[])[],
  comptesErp: ReadonlySet<string>,
): LectureBalanceSage {
  const resultat: LectureBalanceSage = {
    lignesLues: 0,
    soldes: new Map(),
    rejets: [],
    longueurFixe: null,
  };
  if (lignes.length === 0) {
    resultat.rejets.push({
      ligne: 1,
      valeur: '',
      raison: 'Le fichier est vide.',
    });
    return resultat;
  }
  const colonnes = colonnesBalance(lignes[0]);
  if (!colonnes) {
    resultat.rejets.push({
      ligne: 1,
      valeur: lignes[0].join(' ; ').slice(0, 120),
      raison:
        'L’en-tête doit nommer la colonne du compte, et soit « Débit » et « Crédit » (ou « Solde débiteur » et « Solde créditeur »), soit « Solde ».',
    });
    return resultat;
  }
  const cellule = (c: readonly string[], i: number | null) =>
    i === null ? '' : (c[i] ?? '').trim();
  const lus: { numero: string; net: number }[] = [];
  lignes.slice(1).forEach((c, index) => {
    const ligne = index + 2;
    const brut = cellule(c, colonnes.compte);
    if (!brut && c.every((x) => !(x ?? '').trim())) return;
    if (
      /^total/i.test(sansAccents(brut)) ||
      (!brut && c.some((x) => /total/i.test(x ?? '')))
    )
      return;
    resultat.lignesLues++;
    const numero = normaliserNumero(brut);
    if (!/^\d{1,20}$/.test(numero)) {
      resultat.rejets.push({
        ligne,
        valeur: brut,
        raison: 'Le numéro de compte n’est pas lisible.',
      });
      return;
    }
    let net: number | null;
    if (colonnes.solde !== null) {
      net = lireCentimes(cellule(c, colonnes.solde) || '0');
    } else {
      const d = lireCentimes(cellule(c, colonnes.debit) || '0');
      const cr = lireCentimes(cellule(c, colonnes.credit) || '0');
      net = d === null || cr === null ? null : d - cr;
    }
    if (net === null) {
      resultat.rejets.push({
        ligne,
        valeur: brut,
        raison: 'Un montant n’est pas lisible.',
      });
      return;
    }
    lus.push({ numero, net });
  });
  resultat.longueurFixe = longueurFixeDuPlan(lus.map((l) => l.numero));
  for (const l of lus) {
    const numero =
      resultat.longueurFixe &&
      l.numero.length === resultat.longueurFixe &&
      !comptesErp.has(l.numero)
        ? numeroSansRemplissage(l.numero, comptesErp)
        : l.numero;
    resultat.soldes.set(numero, (resultat.soldes.get(numero) ?? 0) + l.net);
  }
  return resultat;
}

export interface EcartCompte {
  compte: string;
  intitule: string | null;
  erp: number;
  sage: number;
  /** ERP moins Sage. */
  ecart: number;
}

export interface Comparaison {
  comptesCompares: number;
  ecarts: EcartCompte[];
  /** La somme des écarts en valeur absolue. */
  totalEcart: number;
  totaux: { erp: number; sage: number };
}

/** Compte par compte, le solde de l'ERP et celui de Sage ; un compte absent d'un côté y vaut zéro. */
export function comparerBalances(
  erp: ReadonlyMap<string, { intitule: string; solde: number }>,
  sage: ReadonlyMap<string, number>,
): Comparaison {
  const comptes = new Set([...erp.keys(), ...sage.keys()]);
  const ecarts: EcartCompte[] = [];
  let compares = 0;
  let totalErp = 0;
  let totalSage = 0;
  for (const compte of [...comptes].sort()) {
    const e = erp.get(compte)?.solde ?? 0;
    const s = sage.get(compte) ?? 0;
    if (e === 0 && s === 0) continue;
    compares++;
    totalErp += e;
    totalSage += s;
    if (e !== s)
      ecarts.push({
        compte,
        intitule: erp.get(compte)?.intitule ?? null,
        erp: e,
        sage: s,
        ecart: e - s,
      });
  }
  return {
    comptesCompares: compares,
    ecarts,
    totalEcart: ecarts.reduce((t, x) => t + Math.abs(x.ecart), 0),
    totaux: { erp: totalErp, sage: totalSage },
  };
}

/**
 * Le nombre de mois concordants d'affilée, en remontant depuis le dernier mois comparé : la marche en parallèle peut
 * s'arrêter quand ce nombre atteint trois (un trimestre). `resultats` : le dernier essai de chaque mois, par mois.
 */
export function moisConcordantsDeSuite(
  resultats: ReadonlyMap<string, { ecarts: number }>,
): number {
  const mois = [...resultats.keys()].sort().reverse();
  let n = 0;
  let attendu: string | null = null;
  for (const m of mois) {
    if (attendu && m !== attendu) break;
    if (resultats.get(m)!.ecarts !== 0) break;
    n++;
    attendu = moisPrecedent(m);
  }
  return n;
}

export function moisPrecedent(mois: string): string {
  const [a, m] = mois.split('-').map(Number);
  return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, '0')}`;
}

/** Les mois d'un exercice, AAAA-MM. */
export function moisDeLExercice(debut: string, fin: string): string[] {
  const liste: string[] = [];
  let [a, m] = debut.slice(0, 7).split('-').map(Number);
  const dernier = fin.slice(0, 7);
  for (let i = 0; i < 36; i++) {
    const cle = `${a}-${String(m).padStart(2, '0')}`;
    liste.push(cle);
    if (cle === dernier) break;
    m++;
    if (m === 13) {
      m = 1;
      a++;
    }
  }
  return liste;
}

/** Le dernier jour d'un mois AAAA-MM, AAAA-MM-JJ. */
export function finDuMois(mois: string): string {
  const [a, m] = mois.split('-').map(Number);
  const jour = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return `${mois}-${String(jour).padStart(2, '0')}`;
}

/** Deux périodes se chevauchent-elles (dates AAAA-MM-JJ) ? */
export const chevauche = (
  a: { du: string; au: string },
  b: { du: string; au: string },
) => a.du <= b.au && b.du <= a.au;
