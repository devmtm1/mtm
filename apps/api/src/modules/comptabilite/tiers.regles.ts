/**
 * Règles du plan tiers, sans base de données.
 *
 * Chaque client, locataire, propriétaire, fournisseur ou salarié a un compte tiers, avec un code stable : un préfixe par
 * type et un numéro attribué une fois pour toutes (LOC00012). Ses écritures passent sur le compte collectif de son type,
 * un compte de détail de classe 4.
 */
import { erreurCompteDeSaisie, type CompteVise } from './referentiels.regles';

export const TYPES_TIERS = [
  'client',
  'locataire',
  'proprietaire',
  'fournisseur',
  'salarie',
] as const;
export type TypeTiers = (typeof TYPES_TIERS)[number];

export const PREFIXES_TIERS: Record<TypeTiers, string> = {
  client: 'CLI',
  locataire: 'LOC',
  proprietaire: 'PRO',
  fournisseur: 'FRS',
  salarie: 'SAL',
};

export const LIBELLES_TYPE_TIERS: Record<TypeTiers, string> = {
  client: 'Client',
  locataire: 'Locataire',
  proprietaire: 'Propriétaire',
  fournisseur: 'Fournisseur',
  salarie: 'Salarié',
};

/**
 * Comptes collectifs proposés, à valider par l'expert-comptable : rien n'est réglé sans un clic. Les fonds des
 * propriétaires vont en 4731 (mandants), comme le prévoit le plan de travail.
 */
export const PROPOSITIONS_COLLECTIFS: Record<TypeTiers, string> = {
  client: '4111',
  locataire: '4111',
  proprietaire: '4731',
  fournisseur: '4011',
  salarie: '422',
};

export const MODES_REGLEMENT = [
  'especes',
  'virement',
  'cheque',
  'wave',
  'orange_money',
  'prelevement',
] as const;
export type ModeReglement = (typeof MODES_REGLEMENT)[number];

export const LIBELLES_MODE_REGLEMENT: Record<ModeReglement, string> = {
  especes: 'Espèces',
  virement: 'Virement',
  cheque: 'Chèque',
  wave: 'Wave',
  orange_money: 'Orange Money',
  prelevement: 'Prélèvement',
};

export const DELAI_REGLEMENT_MAX = 365;

/** Le code d'un tiers : préfixe du type et numéro sur cinq chiffres (LOC00012). */
export function codeTiers(type: TypeTiers, numero: number): string {
  if (!Number.isInteger(numero) || numero < 1)
    throw new Error(`Numéro de tiers invalide : ${numero}`);
  return `${PREFIXES_TIERS[type]}${String(numero).padStart(5, '0')}`;
}

/** Le type d'un code, d'après son préfixe, ou null. */
export function typeDuCode(code: string): TypeTiers | null {
  const prefixe = code.slice(0, 3).toUpperCase();
  return (
    (Object.entries(PREFIXES_TIERS).find(([, p]) => p === prefixe)?.[0] as
      TypeTiers | undefined) ?? null
  );
}

/** « Ndiaye », « Awa » → « Awa Ndiaye » ; un nom seul reste seul. */
export function nomComplet(
  prenom: string | null | undefined,
  nom: string | null | undefined,
): string {
  return [prenom, nom]
    .map((x) => x?.trim())
    .filter(Boolean)
    .join(' ');
}

/** Un compte collectif de tiers : un compte de détail actif de classe 4. */
export function erreurCollectif(
  numero: string,
  compte: CompteVise | null,
): string | null {
  return erreurCompteDeSaisie(
    numero,
    compte,
    [4],
    'Un compte collectif de tiers',
  );
}

/** Le délai de règlement : un nombre entier de jours, de 0 à 365. */
export function erreurDelai(delai: number | null | undefined): string | null {
  if (delai === null || delai === undefined) return null;
  if (!Number.isInteger(delai) || delai < 0 || delai > DELAI_REGLEMENT_MAX)
    return `Le délai de règlement est un nombre de jours, de 0 à ${DELAI_REGLEMENT_MAX}.`;
  return null;
}

/** Le NINEA s'écrit sans espaces ni points, en majuscules ; il ne contient que des lettres et des chiffres. */
export function normaliserNinea(ninea: string): string {
  return ninea.replace(/[\s.-]/g, '').toUpperCase();
}

export function erreurNinea(ninea: string): string | null {
  if (!ninea) return null;
  if (!/^[0-9A-Z]{7,15}$/.test(ninea))
    return 'Le NINEA ne contient que des chiffres et des lettres (7 à 15 caractères).';
  return null;
}

/**
 * Un téléphone réduit à ses chiffres, sans indicatif du Sénégal (+221, 00221) : « +221 77 123 45 67 » et
 * « 77.123.45.67 » donnent tous deux 771234567. Null s'il n'y a pas assez de chiffres pour reconnaître quelqu'un.
 */
export function normaliserTelephone(
  telephone: string | null | undefined,
): string | null {
  let chiffres = (telephone ?? '').replace(/\D/g, '');
  if (chiffres.startsWith('00')) chiffres = chiffres.slice(2);
  if (chiffres.startsWith('221') && chiffres.length === 12)
    chiffres = chiffres.slice(3);
  return chiffres.length >= 7 ? chiffres : null;
}

/** Ce qui permet de reconnaître un fournisseur déjà connu. */
export interface IdentiteFournisseur {
  ninea: string | null;
  telephone: string | null;
}

/**
 * Le même fournisseur ? Par son NINEA quand les deux en ont un (deux NINEA différents : deux entreprises, même avec le
 * même téléphone) ; sinon par son téléphone. Jamais par le nom seul : deux « Moussa Diop » maçons ne sont pas forcément
 * la même personne.
 */
export function memeFournisseur(
  a: IdentiteFournisseur,
  b: IdentiteFournisseur,
): boolean {
  if (a.ninea && b.ninea) return a.ninea === b.ninea;
  const ta = normaliserTelephone(a.telephone);
  return ta !== null && ta === normaliserTelephone(b.telephone);
}
