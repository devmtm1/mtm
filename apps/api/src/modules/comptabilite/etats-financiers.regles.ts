/**
 * Les états financiers du SYSCOHADA révisé : bilan, compte de résultat, tableau des flux de trésorerie.
 *
 * Chaque compte de détail tombe dans un poste (sa « rubrique » : AJ terrains, BI clients, RA achats de marchandises…).
 * Le poste vient du numéro du compte, selon le tableau de correspondance postes / comptes du SYSCOHADA révisé, sauf si
 * la fiche du compte en impose un autre. Certains comptes changent de côté selon leur solde : un compte d'État débiteur
 * est une créance (BJ), créditeur une dette (DK) ; une banque créditrice est un crédit de trésorerie (DR).
 *
 * Les amortissements (28) et les dépréciations (29, 39, 49, 59) se rangent dans la colonne « amortissements et
 * dépréciations » du poste de l'actif qu'ils corrigent : 2845 corrige 245, donc le matériel de transport (AN).
 *
 * La correspondance est celle du référentiel ; l'expert-comptable la confirme, et la fiche d'un compte peut la changer.
 * Tous les montants sont en centimes.
 */

export type CoteBilan = 'actif' | 'passif';

/** Un poste des états : une ligne de détail (alimentée par des comptes) ou un total. */
export interface Poste {
  code: string;
  libelle: string;
  /** Les postes qui le composent, pour un total ; il peut en retrancher (signe −). */
  somme?: ReadonlyArray<string>;
  /** Un total de niveau supérieur (TOTAL ACTIF IMMOBILISÉ…), mis en évidence. */
  majeur?: boolean;
}

// ---------------------------------------------------------------- les postes

export const POSTES_ACTIF: ReadonlyArray<Poste> = [
  {
    code: 'AD',
    libelle: 'Immobilisations incorporelles',
    somme: ['AE', 'AF', 'AG', 'AH'],
  },
  { code: 'AE', libelle: 'Frais de développement et de prospection' },
  { code: 'AF', libelle: 'Brevets, licences, logiciels et droits similaires' },
  { code: 'AG', libelle: 'Fonds commercial et droit au bail' },
  { code: 'AH', libelle: 'Autres immobilisations incorporelles' },
  {
    code: 'AI',
    libelle: 'Immobilisations corporelles',
    somme: ['AJ', 'AK', 'AL', 'AM', 'AN'],
  },
  { code: 'AJ', libelle: 'Terrains' },
  { code: 'AK', libelle: 'Bâtiments' },
  { code: 'AL', libelle: 'Aménagements, agencements et installations' },
  { code: 'AM', libelle: 'Matériel, mobilier et actifs biologiques' },
  { code: 'AN', libelle: 'Matériel de transport' },
  { code: 'AP', libelle: 'Avances et acomptes versés sur immobilisations' },
  { code: 'AQ', libelle: 'Immobilisations financières', somme: ['AR', 'AS'] },
  { code: 'AR', libelle: 'Titres de participation' },
  { code: 'AS', libelle: 'Autres immobilisations financières' },
  {
    code: 'AZ',
    libelle: 'Total actif immobilisé',
    somme: ['AD', 'AI', 'AP', 'AQ'],
    majeur: true,
  },
  { code: 'BA', libelle: 'Actif circulant HAO' },
  { code: 'BB', libelle: 'Stocks et encours' },
  {
    code: 'BG',
    libelle: 'Créances et emplois assimilés',
    somme: ['BH', 'BI', 'BJ'],
  },
  { code: 'BH', libelle: 'Fournisseurs, avances versées' },
  { code: 'BI', libelle: 'Clients' },
  { code: 'BJ', libelle: 'Autres créances' },
  {
    code: 'BK',
    libelle: 'Total actif circulant',
    somme: ['BA', 'BB', 'BG'],
    majeur: true,
  },
  { code: 'BQ', libelle: 'Titres de placement' },
  { code: 'BR', libelle: 'Valeurs à encaisser' },
  { code: 'BS', libelle: 'Banques, chèques postaux, caisse et assimilés' },
  {
    code: 'BT',
    libelle: 'Total trésorerie-actif',
    somme: ['BQ', 'BR', 'BS'],
    majeur: true,
  },
  { code: 'BU', libelle: 'Écart de conversion-actif' },
  {
    code: 'BZ',
    libelle: 'Total général',
    somme: ['AZ', 'BK', 'BT', 'BU'],
    majeur: true,
  },
];

export const POSTES_PASSIF: ReadonlyArray<Poste> = [
  { code: 'CA', libelle: 'Capital' },
  { code: 'CB', libelle: 'Apporteurs capital non appelé (−)' },
  { code: 'CD', libelle: 'Primes liées au capital social' },
  { code: 'CE', libelle: 'Écarts de réévaluation' },
  { code: 'CF', libelle: 'Réserves indisponibles' },
  { code: 'CG', libelle: 'Réserves libres' },
  { code: 'CH', libelle: 'Report à nouveau (+ ou −)' },
  { code: 'CJ', libelle: 'Résultat net de l’exercice (bénéfice + ou perte −)' },
  { code: 'CL', libelle: 'Subventions d’investissement' },
  { code: 'CM', libelle: 'Provisions réglementées' },
  {
    code: 'CP',
    libelle: 'Total capitaux propres et ressources assimilées',
    somme: ['CA', 'CB', 'CD', 'CE', 'CF', 'CG', 'CH', 'CJ', 'CL', 'CM'],
    majeur: true,
  },
  { code: 'DA', libelle: 'Emprunts et dettes financières diverses' },
  { code: 'DB', libelle: 'Dettes de location-acquisition' },
  { code: 'DC', libelle: 'Provisions pour risques et charges' },
  {
    code: 'DD',
    libelle: 'Total dettes financières et ressources assimilées',
    somme: ['DA', 'DB', 'DC'],
    majeur: true,
  },
  {
    code: 'DF',
    libelle: 'Total ressources stables',
    somme: ['CP', 'DD'],
    majeur: true,
  },
  { code: 'DH', libelle: 'Dettes circulantes HAO' },
  { code: 'DI', libelle: 'Clients, avances reçues' },
  { code: 'DJ', libelle: 'Fournisseurs d’exploitation' },
  { code: 'DK', libelle: 'Dettes fiscales et sociales' },
  { code: 'DM', libelle: 'Autres dettes' },
  { code: 'DN', libelle: 'Provisions pour risques à court terme' },
  {
    code: 'DP',
    libelle: 'Total passif circulant',
    somme: ['DH', 'DI', 'DJ', 'DK', 'DM', 'DN'],
    majeur: true,
  },
  { code: 'DQ', libelle: 'Banques, crédits d’escompte' },
  {
    code: 'DR',
    libelle: 'Banques, établissements financiers et crédits de trésorerie',
  },
  {
    code: 'DT',
    libelle: 'Total trésorerie-passif',
    somme: ['DQ', 'DR'],
    majeur: true,
  },
  { code: 'DV', libelle: 'Écart de conversion-passif' },
  {
    code: 'DZ',
    libelle: 'Total général',
    somme: ['DF', 'DP', 'DT', 'DV'],
    majeur: true,
  },
];

/**
 * Le compte de résultat en cascade. Chaque poste vaut « crédit − débit » : un produit est positif, une charge négative
 * (les états du SYSCOHADA l'écrivent avec un signe −). Les soldes (XA… XI) additionnent donc leurs postes.
 */
export const POSTES_RESULTAT: ReadonlyArray<Poste> = [
  { code: 'TA', libelle: 'Ventes de marchandises' },
  { code: 'RA', libelle: 'Achats de marchandises' },
  { code: 'RB', libelle: 'Variation de stocks de marchandises' },
  {
    code: 'XA',
    libelle: 'Marge commerciale',
    somme: ['TA', 'RA', 'RB'],
    majeur: true,
  },
  { code: 'TB', libelle: 'Ventes de produits fabriqués' },
  { code: 'TC', libelle: 'Travaux, services vendus' },
  { code: 'TD', libelle: 'Produits accessoires' },
  {
    code: 'XB',
    libelle: 'Chiffre d’affaires',
    somme: ['TA', 'TB', 'TC', 'TD'],
    majeur: true,
  },
  { code: 'TE', libelle: 'Production stockée (ou déstockage)' },
  { code: 'TF', libelle: 'Production immobilisée' },
  { code: 'TG', libelle: 'Subventions d’exploitation' },
  { code: 'TH', libelle: 'Autres produits' },
  { code: 'TI', libelle: 'Transferts de charges d’exploitation' },
  { code: 'RC', libelle: 'Achats de matières premières et fournitures liées' },
  {
    code: 'RD',
    libelle: 'Variation de stocks de matières premières et fournitures liées',
  },
  { code: 'RE', libelle: 'Autres achats' },
  { code: 'RF', libelle: 'Variation de stocks d’autres approvisionnements' },
  { code: 'RG', libelle: 'Transports' },
  { code: 'RH', libelle: 'Services extérieurs' },
  { code: 'RI', libelle: 'Impôts et taxes' },
  { code: 'RJ', libelle: 'Autres charges' },
  {
    code: 'XC',
    libelle: 'Valeur ajoutée',
    somme: [
      'XB',
      'RA',
      'RB',
      'TE',
      'TF',
      'TG',
      'TH',
      'TI',
      'RC',
      'RD',
      'RE',
      'RF',
      'RG',
      'RH',
      'RI',
      'RJ',
    ],
    majeur: true,
  },
  { code: 'RK', libelle: 'Charges de personnel' },
  {
    code: 'XD',
    libelle: 'Excédent brut d’exploitation',
    somme: ['XC', 'RK'],
    majeur: true,
  },
  {
    code: 'TJ',
    libelle: 'Reprises d’amortissements, de provisions et dépréciations',
  },
  {
    code: 'RL',
    libelle: 'Dotations aux amortissements, aux provisions et dépréciations',
  },
  {
    code: 'XE',
    libelle: 'Résultat d’exploitation',
    somme: ['XD', 'TJ', 'RL'],
    majeur: true,
  },
  { code: 'TK', libelle: 'Revenus financiers et assimilés' },
  {
    code: 'TL',
    libelle: 'Reprises de provisions et dépréciations financières',
  },
  { code: 'TM', libelle: 'Transferts de charges financières' },
  { code: 'RM', libelle: 'Frais financiers et charges assimilées' },
  {
    code: 'RN',
    libelle: 'Dotations aux provisions et aux dépréciations financières',
  },
  {
    code: 'XF',
    libelle: 'Résultat financier',
    somme: ['TK', 'TL', 'TM', 'RM', 'RN'],
    majeur: true,
  },
  {
    code: 'XG',
    libelle: 'Résultat des activités ordinaires',
    somme: ['XE', 'XF'],
    majeur: true,
  },
  { code: 'TN', libelle: 'Produits des cessions d’immobilisations' },
  { code: 'TO', libelle: 'Autres produits HAO' },
  { code: 'RO', libelle: 'Valeurs comptables des cessions d’immobilisations' },
  { code: 'RP', libelle: 'Autres charges HAO' },
  {
    code: 'XH',
    libelle: 'Résultat hors activités ordinaires',
    somme: ['TN', 'TO', 'RO', 'RP'],
    majeur: true,
  },
  { code: 'RQ', libelle: 'Participation des travailleurs' },
  { code: 'RS', libelle: 'Impôts sur le résultat' },
  {
    code: 'XI',
    libelle: 'Résultat net',
    somme: ['XG', 'XH', 'RQ', 'RS'],
    majeur: true,
  },
];

export const POSTES_FLUX: ReadonlyArray<Poste> = [
  {
    code: 'ZA',
    libelle: 'Trésorerie nette au début de l’exercice',
    majeur: true,
  },
  { code: 'FA', libelle: 'Capacité d’autofinancement globale (CAFG)' },
  { code: 'FB', libelle: 'Variation de l’actif et du passif circulant HAO' },
  { code: 'FC', libelle: 'Variation des stocks' },
  { code: 'FD', libelle: 'Variation des créances' },
  { code: 'FE', libelle: 'Variation du passif circulant' },
  {
    code: 'ZB',
    libelle: 'Flux de trésorerie provenant des activités opérationnelles',
    somme: ['FA', 'FB', 'FC', 'FD', 'FE'],
    majeur: true,
  },
  {
    code: 'FF',
    libelle:
      'Décaissements liés aux acquisitions d’immobilisations incorporelles',
  },
  {
    code: 'FG',
    libelle:
      'Décaissements liés aux acquisitions d’immobilisations corporelles',
  },
  {
    code: 'FH',
    libelle:
      'Décaissements liés aux acquisitions d’immobilisations financières',
  },
  {
    code: 'FI',
    libelle:
      'Encaissements liés aux cessions d’immobilisations incorporelles et corporelles',
  },
  {
    code: 'FJ',
    libelle: 'Encaissements liés aux cessions d’immobilisations financières',
  },
  {
    code: 'ZC',
    libelle: 'Flux de trésorerie provenant des activités d’investissement',
    somme: ['FF', 'FG', 'FH', 'FI', 'FJ'],
    majeur: true,
  },
  { code: 'FK', libelle: 'Augmentations de capital par apports nouveaux' },
  { code: 'FL', libelle: 'Subventions d’investissement reçues' },
  { code: 'FM', libelle: 'Prélèvements sur le capital' },
  { code: 'FN', libelle: 'Dividendes versés' },
  {
    code: 'ZD',
    libelle: 'Flux de trésorerie provenant des capitaux propres',
    somme: ['FK', 'FL', 'FM', 'FN'],
    majeur: true,
  },
  { code: 'FO', libelle: 'Emprunts' },
  { code: 'FP', libelle: 'Autres dettes financières' },
  {
    code: 'FQ',
    libelle: 'Remboursements des emprunts et autres dettes financières',
  },
  {
    code: 'ZE',
    libelle: 'Flux de trésorerie provenant des capitaux étrangers',
    somme: ['FO', 'FP', 'FQ'],
    majeur: true,
  },
  {
    code: 'ZF',
    libelle: 'Flux de trésorerie provenant des activités de financement',
    somme: ['ZD', 'ZE'],
    majeur: true,
  },
  /** Ce qui ne rentre dans aucune ligne (une réévaluation, une reprise de subvention…) : zéro en temps normal. */
  { code: 'FZ', libelle: 'Flux non ventilés, à analyser' },
  {
    code: 'ZG',
    libelle: 'Variation de la trésorerie nette de la période',
    somme: ['ZB', 'ZC', 'ZF', 'FZ'],
    majeur: true,
  },
  {
    code: 'ZH',
    libelle: 'Trésorerie nette à la fin de la période',
    somme: ['ZG', 'ZA'],
    majeur: true,
  },
];

const tousLesPostes = [...POSTES_ACTIF, ...POSTES_PASSIF, ...POSTES_RESULTAT];
/** Les postes qu'un compte peut alimenter (les lignes de détail, pas les totaux). */
export const POSTES_DETAIL: ReadonlyMap<
  string,
  { libelle: string; etat: 'actif' | 'passif' | 'resultat' }
> = new Map(
  [
    ...POSTES_ACTIF.map((p) => [p, 'actif'] as const),
    ...POSTES_PASSIF.map((p) => [p, 'passif'] as const),
    ...POSTES_RESULTAT.map((p) => [p, 'resultat'] as const),
  ]
    .filter(([p]) => !p.somme)
    .map(([p, etat]) => [p.code, { libelle: p.libelle, etat }]),
);

export const libellePoste = (code: string) =>
  tousLesPostes.find((p) => p.code === code)?.libelle ??
  POSTES_FLUX.find((p) => p.code === code)?.libelle ??
  code;

// ---------------------------------------------------------------- correspondance comptes → postes

/**
 * [début de numéro, poste si le solde est débiteur, poste s'il est créditeur]. Le début le plus long l'emporte : 409
 * avant 40. Un seul poste : le compte y reste quel que soit son sens (une perte en report à nouveau, CH, reste en CH).
 */
const CORRESPONDANCE: ReadonlyArray<readonly [string, string, string?]> = [
  // Classe 1 — ressources durables
  ['10', 'CA'],
  ['105', 'CD'],
  ['106', 'CE'],
  ['109', 'CB'],
  ['11', 'CF'],
  ['118', 'CG'],
  ['12', 'CH'],
  ['13', 'CJ'],
  ['14', 'CL'],
  ['15', 'CM'],
  ['16', 'DA'],
  ['17', 'DB'],
  ['18', 'DA'],
  ['19', 'DC'],
  // Classe 2 — actif immobilisé
  ['21', 'AH'],
  ['211', 'AE'],
  ['2181', 'AE'],
  ['2191', 'AE'],
  ['212', 'AF'],
  ['213', 'AF'],
  ['214', 'AF'],
  ['2193', 'AF'],
  ['215', 'AG'],
  ['216', 'AG'],
  ['22', 'AJ'],
  ['23', 'AK'],
  ['234', 'AL'],
  ['235', 'AL'],
  ['238', 'AL'],
  ['2392', 'AL'],
  ['2393', 'AL'],
  ['24', 'AM'],
  ['245', 'AN'],
  ['2495', 'AN'],
  ['25', 'AP'],
  ['26', 'AR'],
  ['27', 'AS'],
  // Classe 3 — stocks
  ['3', 'BB'],
  // Classe 4 — tiers
  ['40', 'DJ'],
  ['409', 'BH'],
  ['41', 'BI'],
  ['419', 'DI'],
  ['42', 'BJ', 'DK'],
  ['43', 'BJ', 'DK'],
  ['44', 'BJ', 'DK'],
  ['45', 'BJ', 'DM'],
  ['46', 'BJ', 'DM'],
  ['47', 'BJ', 'DM'],
  ['478', 'BU'],
  ['479', 'DV'],
  ['48', 'BA', 'DH'],
  ['481', 'DH'],
  ['482', 'DH'],
  ['484', 'DH'],
  ['485', 'BA'],
  ['488', 'BA'],
  ['499', 'DN'],
  // Classe 5 — trésorerie
  ['50', 'BQ'],
  ['51', 'BR'],
  ['52', 'BS', 'DR'],
  ['53', 'BS', 'DR'],
  ['54', 'BS', 'DR'],
  ['55', 'BS', 'DR'],
  ['56', 'DR'],
  ['564', 'DQ'],
  ['565', 'DQ'],
  ['57', 'BS', 'DR'],
  ['58', 'BS', 'DR'],
  ['599', 'DN'],
  // Classe 6 — charges
  ['60', 'RE'],
  ['601', 'RA'],
  ['602', 'RC'],
  ['603', 'RB'],
  ['6032', 'RD'],
  ['6033', 'RF'],
  ['61', 'RG'],
  ['62', 'RH'],
  ['63', 'RH'],
  ['64', 'RI'],
  ['65', 'RJ'],
  ['66', 'RK'],
  ['67', 'RM'],
  ['68', 'RL'],
  ['69', 'RL'],
  ['697', 'RN'],
  // Classe 7 — produits
  ['70', 'TC'],
  ['701', 'TA'],
  ['702', 'TB'],
  ['703', 'TB'],
  ['704', 'TB'],
  ['707', 'TD'],
  ['71', 'TG'],
  ['72', 'TF'],
  ['73', 'TE'],
  ['75', 'TH'],
  ['77', 'TK'],
  ['78', 'TI'],
  ['787', 'TM'],
  ['79', 'TJ'],
  ['797', 'TL'],
  // Classe 8 — hors activités ordinaires
  ['81', 'RO'],
  ['82', 'TN'],
  ['83', 'RP'],
  ['84', 'TO'],
  ['85', 'RP'],
  ['86', 'TO'],
  ['87', 'RQ'],
  ['88', 'TO'],
  ['89', 'RS'],
];

/**
 * Le compte d'actif qu'un compte d'amortissement ou de dépréciation corrige, ou null : 2845 → 245, 2913 → 213,
 * 391 → 31, 4911 → 411, 590 → 50. Les provisions pour risques à court terme (499, 599) n'en corrigent aucun.
 */
export function compteCorrige(numero: string): string | null {
  const classe = numero[0];
  const second = numero[1];
  if (!second || numero.length < 3) return null;
  if (classe === '2' && (second === '8' || second === '9'))
    return `2${numero.slice(2)}`;
  if ((classe === '3' || classe === '4' || classe === '5') && second === '9') {
    if (numero.startsWith('499') || numero.startsWith('599')) return null;
    return `${classe}${numero.slice(2)}`;
  }
  return null;
}

export interface RubriqueCompte {
  /** Le poste quand le solde est débiteur, et quand il est créditeur (le même, le plus souvent). */
  debit: string;
  credit: string;
  /** Un compte d'amortissement ou de dépréciation : il va dans la colonne des amortissements de l'actif. */
  correction: boolean;
}

/** Le poste que donne le référentiel pour ce numéro, sans tenir compte de la fiche du compte. */
export function rubriqueParDefaut(numero: string): RubriqueCompte | null {
  const corrige = compteCorrige(numero);
  const cible = corrige ?? numero;
  let meilleure: (typeof CORRESPONDANCE)[number] | null = null;
  for (const entree of CORRESPONDANCE) {
    if (
      cible.startsWith(entree[0]) &&
      (!meilleure || entree[0].length > meilleure[0].length)
    )
      meilleure = entree;
  }
  if (!meilleure) return null;
  return {
    debit: meilleure[1],
    credit: meilleure[2] ?? meilleure[1],
    correction: corrige !== null,
  };
}

/** La rubrique écrite sur la fiche : « BJ » ou « BJ/DK » (débiteur / créditeur). */
export function lireRubrique(
  texte: string,
): { debit: string; credit: string } | null {
  const [d, c] = texte.trim().toUpperCase().split('/');
  if (!d) return null;
  return { debit: d, credit: c || d };
}

/** Pourquoi la rubrique saisie sur une fiche est refusée, ou null. */
export function erreurRubrique(numero: string, texte: string): string | null {
  const r = lireRubrique(texte);
  if (!r || !/^[A-Z]{2}(\/[A-Z]{2})?$/.test(texte.trim().toUpperCase()))
    return 'La rubrique s’écrit en deux lettres (BJ), ou deux rubriques séparées par « / » (BJ/DK) : débiteur, puis créditeur.';
  const etats = new Set<string>();
  for (const code of [r.debit, r.credit]) {
    const poste = POSTES_DETAIL.get(code);
    if (!poste)
      return `${code} n’est pas une rubrique de ligne du bilan ou du compte de résultat.`;
    etats.add(poste.etat === 'resultat' ? 'resultat' : 'bilan');
  }
  const classe = Number(numero[0]);
  const attendu =
    classe >= 6 && classe <= 8
      ? 'resultat'
      : classe >= 1 && classe <= 5
        ? 'bilan'
        : null;
  if (!attendu)
    return 'Les comptes de la classe 9 ne vont pas dans les états financiers.';
  if (etats.size !== 1 || !etats.has(attendu))
    return attendu === 'resultat'
      ? 'Un compte des classes 6 à 8 va dans une rubrique du compte de résultat.'
      : 'Un compte des classes 1 à 5 va dans une rubrique du bilan.';
  return null;
}

/** La rubrique d'un compte : celle de sa fiche, sinon celle du référentiel. */
export function rubriqueDuCompte(
  numero: string,
  explicite: string | null,
): RubriqueCompte | null {
  const defaut = rubriqueParDefaut(numero);
  const fiche = explicite ? lireRubrique(explicite) : null;
  if (fiche) return { ...fiche, correction: defaut?.correction ?? false };
  return defaut;
}

/** La rubrique telle que la fiche l'affiche : « BJ / DK », ou « AN » (amortissements). */
export function rubriqueEnClair(r: RubriqueCompte | null): string | null {
  if (!r) return null;
  const base = r.debit === r.credit ? r.debit : `${r.debit}/${r.credit}`;
  return r.correction ? `${base} (amortissements)` : base;
}

// ---------------------------------------------------------------- calculs

/** Un compte et son solde (débit − crédit) à une date, en centimes. */
export interface SoldeCompte {
  numero: string;
  intitule: string;
  classe: number;
  solde: number;
  rubrique: RubriqueCompte | null;
}

/** Les comptes d'un poste, avec leur part (pour le détail des postes). */
export interface DetailPoste {
  numero: string;
  intitule: string;
  montant: number;
}

export interface LigneActif {
  code: string;
  brut: number;
  amortissements: number;
  net: number;
}

/** Ce que chaque poste reçoit d'un jeu de soldes : l'actif (brut, amortissements), le passif, le résultat. */
export interface Ventilation {
  /** Actif : brut (débiteur) et amortissements (créditeur) par poste. */
  brut: Map<string, number>;
  amortissements: Map<string, number>;
  /** Passif et résultat : crédit − débit par poste. */
  passif: Map<string, number>;
  resultat: Map<string, number>;
  detail: Map<string, DetailPoste[]>;
  /** Les comptes mouvementés sans poste : les états ne peuvent pas être justes. */
  sansRubrique: { numero: string; intitule: string; solde: number }[];
}

const ajouter = (m: Map<string, number>, code: string, v: number) =>
  m.set(code, (m.get(code) ?? 0) + v);

export function ventiler(soldes: ReadonlyArray<SoldeCompte>): Ventilation {
  const v: Ventilation = {
    brut: new Map(),
    amortissements: new Map(),
    passif: new Map(),
    resultat: new Map(),
    detail: new Map(),
    sansRubrique: [],
  };
  for (const s of soldes) {
    if (s.classe < 1 || s.classe > 8) continue;
    if (s.solde === 0) continue;
    const r = s.rubrique;
    const poste = r ? (s.solde > 0 ? r.debit : r.credit) : null;
    const info = poste ? POSTES_DETAIL.get(poste) : undefined;
    if (!r || !poste || !info) {
      v.sansRubrique.push({
        numero: s.numero,
        intitule: s.intitule,
        solde: s.solde,
      });
      continue;
    }
    let montant: number;
    if (info.etat === 'resultat') {
      montant = -s.solde;
      ajouter(v.resultat, poste, montant);
    } else if (info.etat === 'actif') {
      // Un compte d'actif reste à l'actif même créditeur (un fournisseur débiteur soldé à l'envers) : il diminue le brut,
      // sauf un amortissement, qui va dans sa colonne.
      if (r.correction) {
        montant = -s.solde;
        ajouter(v.amortissements, poste, montant);
      } else {
        montant = s.solde;
        ajouter(v.brut, poste, montant);
      }
    } else {
      montant = -s.solde;
      ajouter(v.passif, poste, montant);
    }
    const liste = v.detail.get(poste) ?? [];
    liste.push({ numero: s.numero, intitule: s.intitule, montant });
    v.detail.set(poste, liste);
  }
  return v;
}

/** Calcule les totaux d'une liste de postes à partir des lignes de détail. */
export function totaliser(
  postes: ReadonlyArray<Poste>,
  valeurs: ReadonlyMap<string, number>,
): Map<string, number> {
  const resultat = new Map<string, number>();
  const valeur = (code: string): number => {
    const deja = resultat.get(code);
    if (deja !== undefined) return deja;
    const poste = postes.find((p) => p.code === code);
    const v = poste?.somme
      ? poste.somme.reduce((t, c) => t + valeur(c), 0)
      : (valeurs.get(code) ?? 0);
    resultat.set(code, v);
    return v;
  };
  for (const p of postes) valeur(p.code);
  return resultat;
}

export interface Bilan {
  actif: LigneActif[];
  passif: { code: string; montant: number }[];
  totalActif: number;
  totalPassif: number;
  /** Trésorerie nette : trésorerie-actif − trésorerie-passif. */
  tresorerie: number;
  /** Le résultat porté au bilan (dans CJ) : celui du compte de résultat. */
  resultat: number;
}

/**
 * Le bilan à une date. Tant que l'exercice n'est pas clôturé, les comptes 6 à 8 ne sont pas soldés : leur résultat
 * s'ajoute au poste CJ, à côté de ce qui est déjà en 13 (le résultat d'un exercice précédent pas encore affecté).
 */
export function bilan(v: Ventilation): Bilan {
  const resultatNet = totaliser(POSTES_RESULTAT, v.resultat).get('XI') ?? 0;
  const brut = totaliser(POSTES_ACTIF, v.brut);
  const amort = totaliser(POSTES_ACTIF, v.amortissements);
  const passifDetail = new Map(v.passif);
  ajouter(passifDetail, 'CJ', resultatNet);
  const passif = totaliser(POSTES_PASSIF, passifDetail);
  return {
    actif: POSTES_ACTIF.map((p) => {
      const b = brut.get(p.code) ?? 0;
      const a = amort.get(p.code) ?? 0;
      return { code: p.code, brut: b, amortissements: a, net: b - a };
    }),
    passif: POSTES_PASSIF.map((p) => ({
      code: p.code,
      montant: passif.get(p.code) ?? 0,
    })),
    totalActif: (brut.get('BZ') ?? 0) - (amort.get('BZ') ?? 0),
    totalPassif: passif.get('DZ') ?? 0,
    tresorerie:
      (brut.get('BT') ?? 0) - (amort.get('BT') ?? 0) - (passif.get('DT') ?? 0),
    resultat: resultatNet,
  };
}

export function compteDeResultat(
  v: Ventilation,
): { code: string; montant: number }[] {
  const t = totaliser(POSTES_RESULTAT, v.resultat);
  return POSTES_RESULTAT.map((p) => ({
    code: p.code,
    montant: t.get(p.code) ?? 0,
  }));
}

/** Les mouvements de l'exercice d'un compte, sans ses à-nouveaux, en centimes. */
export interface MouvementCompte {
  numero: string;
  debit: number;
  credit: number;
}

/** Ce que le tableau des flux lit : les postes à l'ouverture et à la clôture, le résultat, les mouvements. */
export interface DonneesFlux {
  ouverture: Ventilation;
  cloture: Ventilation;
  /** Les mouvements de l'exercice hors à-nouveaux (pour les acquisitions, emprunts, dividendes…). */
  mouvements: ReadonlyArray<MouvementCompte>;
}

const commencePar = (numero: string, debuts: ReadonlyArray<string>) =>
  debuts.some((d) => numero.startsWith(d));

/**
 * Le tableau des flux de trésorerie, par la méthode indirecte du SYSCOHADA révisé : la capacité d'autofinancement,
 * corrigée de la variation du besoin en fonds de roulement, puis les investissements et les financements.
 *
 * Le compte des dividendes (465) est suivi à part : sa hausse par l'affectation et sa baisse au paiement se
 * compensent, seul le paiement est un flux (FN). Ce qui n'entre dans aucune ligne va en FZ, pour que le tableau
 * retombe toujours sur la trésorerie du bilan ; FZ est nul quand les écritures suivent le schéma habituel.
 */
export function fluxDeTresorerie(d: DonneesFlux): Map<string, number> {
  const bo = bilan(sans465(d.ouverture));
  const bc = bilan(sans465(d.cloture));
  const actif = (b: Bilan, code: string) =>
    b.actif.find((l) => l.code === code)?.net ?? 0;
  const passif = (b: Bilan, code: string) =>
    b.passif.find((l) => l.code === code)?.montant ?? 0;
  const varActif = (code: string) => actif(bc, code) - actif(bo, code);
  const varPassif = (code: string) => passif(bc, code) - passif(bo, code);
  const cr = totaliser(POSTES_RESULTAT, d.cloture.resultat);
  const r = (code: string) => cr.get(code) ?? 0;

  const mvt = (
    debuts: ReadonlyArray<string>,
    sens: 'debit' | 'credit',
    sauf: ReadonlyArray<string> = [],
  ) =>
    d.mouvements
      .filter(
        (m) => commencePar(m.numero, debuts) && !commencePar(m.numero, sauf),
      )
      .reduce((t, m) => t + m[sens], 0);

  const f = new Map<string, number>();
  f.set('ZA', bo.tresorerie);
  // CAFG = résultat net + dotations − reprises + valeur comptable des cessions − produits des cessions.
  f.set(
    'FA',
    r('XI') - r('RL') - r('RN') - r('TJ') - r('TL') - r('RO') - r('TN'),
  );
  f.set('FB', -varActif('BA') + varPassif('DH'));
  f.set('FC', -varActif('BB'));
  f.set('FD', -(varActif('BG') + varActif('BU')));
  f.set(
    'FE',
    varPassif('DI') +
      varPassif('DJ') +
      varPassif('DK') +
      varPassif('DM') +
      varPassif('DN') +
      varPassif('DV'),
  );
  f.set('FF', -mvt(['21'], 'debit'));
  f.set('FG', -mvt(['22', '23', '24', '25'], 'debit'));
  f.set('FH', -mvt(['26', '27'], 'debit'));
  f.set('FI', r('TN'));
  f.set('FJ', mvt(['27'], 'credit'));
  f.set(
    'FK',
    mvt(['101', '102', '103', '105', '109'], 'credit') -
      mvt(['101', '102', '103', '105', '109'], 'debit'),
  );
  f.set('FL', mvt(['14'], 'credit'));
  f.set('FM', mvt(['104'], 'credit') - mvt(['104'], 'debit'));
  f.set('FN', -mvt(['465'], 'debit'));
  f.set('FO', mvt(['16'], 'credit'));
  f.set('FP', mvt(['17', '18'], 'credit'));
  f.set('FQ', -mvt(['16', '17', '18'], 'debit'));
  const avant = totaliser(POSTES_FLUX, f);
  const variation = bc.tresorerie - bo.tresorerie;
  f.set(
    'FZ',
    variation -
      ((avant.get('ZB') ?? 0) +
        (avant.get('ZC') ?? 0) +
        (avant.get('ZF') ?? 0)),
  );
  return totaliser(POSTES_FLUX, f);
}

/** Les postes sans le compte des dividendes (465), suivi à part dans le tableau des flux. */
function sans465(v: Ventilation): Ventilation {
  const passif = new Map(v.passif);
  const brut = new Map(v.brut);
  for (const [poste, lignes] of v.detail) {
    for (const l of lignes) {
      if (!l.numero.startsWith('465')) continue;
      if (passif.has(poste))
        passif.set(poste, (passif.get(poste) ?? 0) - l.montant);
      else if (brut.has(poste))
        brut.set(poste, (brut.get(poste) ?? 0) - l.montant);
    }
  }
  return { ...v, passif, brut };
}

/**
 * Les mouvements des immobilisations et de leurs amortissements dans l'exercice (notes 3A et 3C) : ouverture,
 * augmentations, diminutions, clôture, par poste de l'actif immobilisé.
 */
export interface LigneNoteImmobilisations {
  code: string;
  ouverture: number;
  augmentations: number;
  diminutions: number;
  cloture: number;
}

export function noteImmobilisations(
  soldesOuverture: ReadonlyArray<SoldeCompte>,
  mouvements: ReadonlyArray<
    MouvementCompte & { rubrique: RubriqueCompte | null }
  >,
  correction: boolean,
): LigneNoteImmobilisations[] {
  const postes = POSTES_ACTIF.filter(
    (p) =>
      !p.somme &&
      [
        'AE',
        'AF',
        'AG',
        'AH',
        'AJ',
        'AK',
        'AL',
        'AM',
        'AN',
        'AP',
        'AR',
        'AS',
      ].includes(p.code),
  );
  const lignes = new Map(
    postes.map((p) => [
      p.code,
      {
        code: p.code,
        ouverture: 0,
        augmentations: 0,
        diminutions: 0,
        cloture: 0,
      },
    ]),
  );
  // Un amortissement augmente au crédit ; une immobilisation au débit.
  const signe = correction ? -1 : 1;
  for (const s of soldesOuverture) {
    if (s.classe !== 2 || !s.rubrique || s.rubrique.correction !== correction)
      continue;
    const l = lignes.get(s.rubrique.debit);
    if (l) l.ouverture += signe * s.solde;
  }
  for (const m of mouvements) {
    if (
      m.numero[0] !== '2' ||
      !m.rubrique ||
      m.rubrique.correction !== correction
    )
      continue;
    const l = lignes.get(m.rubrique.debit);
    if (!l) continue;
    l.augmentations += correction ? m.credit : m.debit;
    l.diminutions += correction ? m.debit : m.credit;
  }
  for (const l of lignes.values())
    l.cloture = l.ouverture + l.augmentations - l.diminutions;
  return [...lignes.values()];
}

// ---------------------------------------------------------------- notes annexes du bilan

/**
 * Les notes annexes qui détaillent les créances, la trésorerie, les capitaux propres et les dettes, compte par compte,
 * avec l'exercice précédent. Numérotation du SYSCOHADA révisé, à confirmer par l'expert-comptable avant la clôture.
 */
export const NOTES_ANNEXES: ReadonlyArray<{
  numero: string;
  titre: string;
  postes: ReadonlyArray<string>;
}> = [
  { numero: '7', titre: 'Clients', postes: ['BI'] },
  { numero: '8', titre: 'Autres créances', postes: ['BJ'] },
  { numero: '11', titre: 'Disponibilités', postes: ['BS'] },
  { numero: '13', titre: 'Capital', postes: ['CA', 'CB'] },
  {
    numero: '14',
    titre: 'Primes, écarts de réévaluation et réserves',
    postes: ['CD', 'CE', 'CF', 'CG', 'CH'],
  },
  { numero: '17', titre: 'Fournisseurs d’exploitation', postes: ['DJ'] },
  { numero: '18', titre: 'Dettes fiscales et sociales', postes: ['DK'] },
  {
    numero: '19',
    titre: 'Autres dettes et provisions pour risques à court terme',
    postes: ['DM', 'DN'],
  },
  {
    numero: '20',
    titre: 'Banques, crédits d’escompte et de trésorerie',
    postes: ['DQ', 'DR'],
  },
];

export interface LigneNoteAnnexe {
  poste: string;
  numero: string;
  intitule: string;
  montant: number;
  /** null sans exercice précédent. */
  precedent: number | null;
}

export interface NoteAnnexe {
  numero: string;
  titre: string;
  lignes: LigneNoteAnnexe[];
  total: number;
  precedent: number | null;
}

/**
 * Les notes annexes, à partir du détail des postes de l'exercice et de l'exercice précédent : une ligne par compte qui
 * a un montant sur l'un ou l'autre, rangée par poste puis par numéro. Une note sans aucun compte est quand même
 * rendue, à zéro, pour que l'annexe reste complète. Les dépréciations des créances (49…) et de la trésorerie (59…)
 * viennent en moins : la note donne le net, comme le bilan.
 */
export function notesAnnexes(
  detail: ReadonlyMap<string, ReadonlyArray<DetailPoste>>,
  detailPrecedent: ReadonlyMap<string, ReadonlyArray<DetailPoste>> | null,
): NoteAnnexe[] {
  return NOTES_ANNEXES.map((note) => {
    const lignes: LigneNoteAnnexe[] = [];
    for (const poste of note.postes) {
      const parCompte = new Map<string, LigneNoteAnnexe>();
      const actif = POSTES_DETAIL.get(poste)?.etat === 'actif';
      const signe = (numero: string) =>
        actif && (numero.startsWith('49') || numero.startsWith('59')) ? -1 : 1;
      for (const c of detail.get(poste) ?? []) {
        const l = parCompte.get(c.numero) ?? {
          poste,
          numero: c.numero,
          intitule: c.intitule,
          montant: 0,
          precedent: detailPrecedent ? 0 : null,
        };
        l.montant += signe(c.numero) * c.montant;
        parCompte.set(c.numero, l);
      }
      for (const c of detailPrecedent?.get(poste) ?? []) {
        const l = parCompte.get(c.numero) ?? {
          poste,
          numero: c.numero,
          intitule: c.intitule,
          montant: 0,
          precedent: 0,
        };
        l.precedent = (l.precedent ?? 0) + signe(c.numero) * c.montant;
        parCompte.set(c.numero, l);
      }
      lignes.push(
        ...[...parCompte.values()]
          .filter((l) => l.montant !== 0 || (l.precedent ?? 0) !== 0)
          .sort((a, b) => a.numero.localeCompare(b.numero)),
      );
    }
    return {
      numero: note.numero,
      titre: note.titre,
      lignes,
      total: lignes.reduce((t, l) => t + l.montant, 0),
      precedent: detailPrecedent
        ? lignes.reduce((t, l) => t + (l.precedent ?? 0), 0)
        : null,
    };
  });
}
