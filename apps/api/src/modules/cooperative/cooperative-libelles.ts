/**
 * Valeurs et libellés de la page « Coopérative d'habitat ». Les terrains proposés aux coopératives sont seulement
 * sous Titre Foncier ou Bail : c'est la politique de commercialisation de MTM (cahier des charges, § 4.4).
 */

export const TYPES_DOCUMENT = ['titre_foncier', 'bail'] as const;
export type TypeDocument = (typeof TYPES_DOCUMENT)[number];

/** Ce que la coopérative souhaite : un des deux titres, ou peu importe. */
export const TYPES_TITRE_SOUHAITE = [...TYPES_DOCUMENT, 'indifferent'] as const;

export const STATUTS_OFFRE = [
  'disponible',
  'option',
  'reserve',
  'indisponible',
] as const;

export const STATUTS_REALISATION = ['realise', 'livre', 'en_cours'] as const;

export const STATUTS_DEMANDE = [
  'nouvelle',
  'en_cours',
  'traitee',
  'sans_suite',
] as const;

export const LIBELLES_DOCUMENT: Record<string, string> = {
  titre_foncier: 'Titre Foncier',
  bail: 'Bail',
  indifferent: 'Titre Foncier ou Bail',
};

export const LIBELLES_STATUT_OFFRE: Record<string, string> = {
  disponible: 'Disponible',
  option: 'Sous option',
  reserve: 'Réservé',
  indisponible: 'Indisponible',
};

export const LIBELLES_STATUT_DEMANDE: Record<string, string> = {
  nouvelle: 'Nouvelle',
  en_cours: 'En cours',
  traitee: 'Traitée',
  sans_suite: 'Sans suite',
};

/** « 5500000 » → « 5 500 000 FCFA », avec des espaces simples (lisibles dans un PDF et un tableur). */
export function montantFcfa(valeur: number): string {
  return `${Math.round(valeur)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} FCFA`;
}

/** « 300 » → « 300 m² ». */
export function surface(valeur: number): string {
  return `${valeur.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} m²`;
}
