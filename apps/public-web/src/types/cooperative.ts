/** Reflet des réponses publiques de l'API `cooperative/*` (page « Coopérative d'habitat »). */

export type TypeDocumentCoop = 'titre_foncier' | 'bail';
export type StatutTerrainCoop = 'disponible' | 'option' | 'reserve' | 'indisponible';
export type StatutRealisationCoop = 'realise' | 'livre' | 'en_cours';

export interface PhotoCoop {
  id: string;
  url: string;
  legende: string | null;
}

export interface RealisationCoop {
  id: string;
  slug: string;
  nom: string;
  annee: number | null;
  localisation: string | null;
  nombreParcelles: number | null;
  surfaceParcelle: string | null;
  description: string | null;
  statut: StatutRealisationCoop;
  logoUrl: string | null;
  coverUrl: string | null;
  photos: PhotoCoop[];
}

export interface TerrainCoop {
  id: string;
  slug: string;
  nom: string;
  region: string;
  localisation: string | null;
  /** En m². */
  superficieParcelle: number;
  superficieTotale: number | null;
  typeDocument: TypeDocumentCoop;
  /** Prix indicatif d'une parcelle en FCFA ; absent : « sur demande ». */
  prixIndicatif: number | null;
  nombreParcelles: number | null;
  modalitesPaiement: string | null;
  description: string | null;
  statut: StatutTerrainCoop;
  coverUrl: string | null;
  photos: PhotoCoop[];
}

export interface DemandeCooperativePayload {
  nomCooperative: string;
  nomRepresentant: string;
  fonction: string;
  telephone: string;
  email: string;
  region?: string;
  nombreMembres?: number;
  nombreParcelles?: number;
  superficieSouhaitee?: string;
  budgetParMembre?: number;
  typeTitre?: TypeDocumentCoop | 'indifferent';
  delai?: string;
  informations?: string;
  offerId?: string;
  consentement: boolean;
  /** Piège à robots. */
  siteWeb?: string;
}
