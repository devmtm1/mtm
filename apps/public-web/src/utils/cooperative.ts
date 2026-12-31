import type { EditableStep } from '../hooks/useEditableContent';
import type { StatutRealisationCoop, StatutTerrainCoop, TerrainCoop, TypeDocumentCoop } from '../types/cooperative';
import { isValidTelephone, MESSAGE_TELEPHONE_INVALIDE } from './telephone';
import { isValidEmail, type FieldErrors } from './validation';

/*
 * Textes par défaut de la page « Coopérative d'habitat » (cahier des charges, § 4). Chacun se remplace dans le
 * back-office (Contenus du site › Coopérative d'habitat) ; aucun prix, aucun nom de coopérative n'est écrit ici :
 * ceux-là viennent uniquement des fiches publiées.
 */

export const TITRE_COOPERATIVE = 'Coopérative d’Habitat';
export const SOUS_TITRE_COOPERATIVE = 'Un partenaire fiable pour les coopératives et organisations collectives';
// Texte de la maquette, sans « Délibération » : seuls Titre Foncier et Bail sont commercialisés (§ 4.4).
export const INTRO_COOPERATIVE =
  'MTM Immobilier SUARL accompagne les coopératives d’habitat, associations et regroupements (GIE, amicales, mutuelles) dans l’acquisition de terrains sécurisés (Titre Foncier, Bail) et la réalisation de projets d’habitat.';

/** Le bandeau blanc sous la bannière : une ligne par engagement, « Titre | précision » (deuxième ligne). */
export const ENGAGEMENTS_COOPERATIVE = [
  'Sécurité foncière | (TF, Bail)',
  'Accompagnement | du début à la livraison',
  'Offres adaptées | aux coopératives',
  'Modalités de paiement | flexibles',
  'Possibilité de construction | avec notre pôle BTP',
];

export const SERVICES_COOPERATIVE: EditableStep[] = [
  { title: 'Recherche de terrains', description: 'Nous identifions des sites adaptés aux besoins de votre coopérative.' },
  { title: 'Sites selon vos membres et votre budget', description: 'Des propositions calibrées sur le nombre de membres et le budget prévu.' },
  { title: 'Titre Foncier ou Bail', description: 'Nous commercialisons uniquement des terrains sous Titre Foncier ou Bail.' },
  { title: 'Vérifications foncières', description: 'Accompagnement dans les vérifications foncières et les démarches administratives.' },
  { title: 'Étude des besoins et des modalités', description: 'Analyse de votre projet et des modalités commerciales adaptées.' },
  { title: 'Construction avec le pôle BTP', description: 'Possibilité d’accompagnement pour vos projets de construction.' },
];

/** Les cinq étapes de la maquette : « Écoute » en gras, « de vos besoins » dessous. */
export const ETAPES_COOPERATIVE: EditableStep[] = [
  { title: 'Écoute', description: 'de vos besoins' },
  { title: 'Sélection', description: 'du site adapté' },
  { title: 'Sécurisation', description: 'foncière' },
  { title: 'Modalités de', description: 'paiement sur mesure' },
  { title: 'Livraison', description: 'des parcelles' },
];

export const APPEL_COOPERATIVE =
  'Vous représentez une coopérative d’habitat ? Présentez-nous votre projet. MTM Immobilier vous accompagne dans la recherche de solutions foncières adaptées à vos membres.';

export const MESSAGE_WHATSAPP_COOPERATIVE = 'Bonjour, je représente une coopérative d’habitat et je souhaite présenter notre projet à MTM Immobilier.';

export function messageWhatsappTerrain(terrain: Pick<TerrainCoop, 'nom' | 'region'>): string {
  return `Bonjour, je représente une coopérative d’habitat et je souhaite une offre pour le site « ${terrain.nom} » (${terrain.region}).`;
}

// --- Libellés ----------------------------------------------------------------

export const LIBELLES_DOCUMENT: Record<TypeDocumentCoop, string> = {
  titre_foncier: 'Titre Foncier',
  bail: 'Bail',
};

export const LIBELLES_STATUT_TERRAIN: Record<StatutTerrainCoop, string> = {
  disponible: 'Disponible',
  option: 'Sous option',
  reserve: 'Réservé',
  indisponible: 'Indisponible',
};

export const TONS_STATUT_TERRAIN: Record<StatutTerrainCoop, 'success' | 'warning' | 'info' | 'neutral'> = {
  disponible: 'success',
  option: 'warning',
  reserve: 'info',
  indisponible: 'neutral',
};

export const LIBELLES_STATUT_REALISATION: Record<StatutRealisationCoop, string> = {
  realise: 'Réalisé',
  livre: 'Livré',
  en_cours: 'En cours',
};

// --- Filtres du catalogue (§ 4.5) --------------------------------------------

export interface FiltresTerrains {
  lieu: string;
  /** Superficie d'une parcelle, en m² ; vide : toutes. */
  superficie: string;
  /** Budget maximum par parcelle, en FCFA. */
  budget: string;
  typeDocument: '' | TypeDocumentCoop;
  /** Nombre de parcelles recherchées. */
  parcelles: string;
  statut: '' | StatutTerrainCoop;
}

export const FILTRES_VIDES: FiltresTerrains = {
  lieu: '',
  superficie: '',
  budget: '',
  typeDocument: '',
  parcelles: '',
  statut: '',
};

function sansAccents(texte: string): string {
  return texte
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/** Régions et localités présentes dans le catalogue, pour la liste du filtre « Région ou localité ». */
export function lieuxDu(terrains: TerrainCoop[]): string[] {
  const lieux = new Set<string>();
  for (const t of terrains) lieux.add(t.region.trim());
  return [...lieux].filter(Boolean).sort((a, b) => a.localeCompare(b, 'fr'));
}

/** Les superficies de parcelle proposées, de la plus petite à la plus grande. */
export function superficiesDu(terrains: TerrainCoop[]): number[] {
  return [...new Set(terrains.map((t) => t.superficieParcelle))].sort((a, b) => a - b);
}

/**
 * Applique les critères combinés du visiteur. Une information que MTM n'a pas publiée (prix « sur demande », nombre
 * de parcelles non communiqué) n'écarte pas un terrain : l'équipe la précisera, mieux vaut montrer le site que le
 * cacher. Un nombre connu et insuffisant, en revanche, l'écarte.
 */
export function filtrerTerrains(terrains: TerrainCoop[], filtres: FiltresTerrains): TerrainCoop[] {
  const lieu = sansAccents(filtres.lieu);
  const superficie = Number(filtres.superficie) || 0;
  const budget = Number(filtres.budget) || 0;
  const parcelles = Number(filtres.parcelles) || 0;
  return terrains.filter((t) => {
    if (lieu && !sansAccents(`${t.region} ${t.localisation ?? ''} ${t.nom}`).includes(lieu)) return false;
    if (superficie && t.superficieParcelle !== superficie) return false;
    if (budget && t.prixIndicatif !== null && t.prixIndicatif > budget) return false;
    if (filtres.typeDocument && t.typeDocument !== filtres.typeDocument) return false;
    if (parcelles && t.nombreParcelles !== null && t.nombreParcelles < parcelles) return false;
    if (filtres.statut && t.statut !== filtres.statut) return false;
    return true;
  });
}

/** Les sites disponibles d'abord, les indisponibles en dernier ; l'ordre choisi par MTM est gardé à statut égal. */
export function trierParDisponibilite(terrains: TerrainCoop[]): TerrainCoop[] {
  const rang: Record<StatutTerrainCoop, number> = { disponible: 0, option: 1, reserve: 2, indisponible: 3 };
  return terrains
    .map((t, index) => ({ t, index }))
    .sort((a, b) => rang[a.t.statut] - rang[b.t.statut] || a.index - b.index)
    .map(({ t }) => t);
}

export function nombreFiltresActifs(filtres: FiltresTerrains): number {
  return Object.values(filtres).filter((valeur) => valeur !== '').length;
}

// --- Formulaire de demande (§ 4.8) -------------------------------------------

export interface DemandeCooperativeValues {
  nomCooperative: string;
  nomRepresentant: string;
  fonction: string;
  telephone: string;
  email: string;
  region: string;
  nombreMembres: string;
  nombreParcelles: string;
  superficieSouhaitee: string;
  budgetParMembre: string;
  typeTitre: '' | TypeDocumentCoop | 'indifferent';
  delai: string;
  informations: string;
  consentement: boolean;
}

export const DEMANDE_VIDE: DemandeCooperativeValues = {
  nomCooperative: '',
  nomRepresentant: '',
  fonction: '',
  telephone: '',
  email: '',
  region: '',
  nombreMembres: '',
  nombreParcelles: '',
  superficieSouhaitee: '',
  budgetParMembre: '',
  typeTitre: '',
  delai: '',
  informations: '',
  consentement: false,
};

function entierPositif(valeur: string): boolean {
  return /^\d+$/.test(valeur.trim()) && Number(valeur) >= 1;
}

/** Reflet de CreateCooperativeRequestDto (API) : retour immédiat au visiteur, le serveur reste l'autorité. */
export function validateDemandeCooperative(values: DemandeCooperativeValues): FieldErrors {
  const errors: FieldErrors = {};
  if (values.nomCooperative.trim().length < 2) errors.nomCooperative = 'Indiquez le nom de la coopérative ou de l’organisation.';
  if (values.nomRepresentant.trim().length < 2) errors.nomRepresentant = 'Indiquez vos nom et prénom.';
  if (values.fonction.trim().length < 2) errors.fonction = 'Indiquez votre fonction (président, secrétaire général…).';
  const telephone = values.telephone.trim();
  if (!telephone) errors.telephone = 'Indiquez un numéro pour vous joindre.';
  else if (!isValidTelephone(telephone)) errors.telephone = MESSAGE_TELEPHONE_INVALIDE;
  if (!values.email.trim()) errors.email = 'Indiquez une adresse e-mail : l’accusé de réception y sera envoyé.';
  else if (!isValidEmail(values.email)) errors.email = 'Adresse e-mail invalide.';
  if (values.nombreMembres && !entierPositif(values.nombreMembres)) errors.nombreMembres = 'Nombre invalide.';
  if (values.nombreParcelles && !entierPositif(values.nombreParcelles)) errors.nombreParcelles = 'Nombre invalide.';
  if (values.budgetParMembre && !/^\d+$/.test(values.budgetParMembre.trim())) errors.budgetParMembre = 'Montant invalide (en FCFA, sans espace).';
  if (values.informations.length > 3000) errors.informations = '3000 caractères au maximum.';
  if (!values.consentement) errors.consentement = 'Votre accord est nécessaire pour que nous traitions votre demande.';
  return errors;
}
