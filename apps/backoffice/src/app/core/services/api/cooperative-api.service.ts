import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../../environments/environment';

/** Page « Coopérative d'habitat » du site : terrains, réalisations et demandes (API `cooperative/admin/*`). */

export type TypeDocumentCoop = 'titre_foncier' | 'bail';
export type StatutTerrainCoop = 'disponible' | 'option' | 'reserve' | 'indisponible';
export type StatutRealisationCoop = 'realise' | 'livre' | 'en_cours';
export type StatutDemandeCoop = 'nouvelle' | 'en_cours' | 'traitee' | 'sans_suite';

export interface PhotoCoop {
  id: string;
  url: string;
  legende: string | null;
}

interface FicheAdmin {
  id: string;
  slug: string;
  nom: string;
  coverUrl: string | null;
  photos: PhotoCoop[];
  ordre: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TerrainCoopAdmin extends FicheAdmin {
  region: string;
  localisation: string | null;
  superficieParcelle: number;
  superficieTotale: number | null;
  typeDocument: TypeDocumentCoop;
  prixIndicatif: number | null;
  nombreParcelles: number | null;
  modalitesPaiement: string | null;
  description: string | null;
  statut: StatutTerrainCoop;
  nombreDemandes: number;
  nombreClicsWhatsapp: number;
}

export interface RealisationCoopAdmin extends FicheAdmin {
  annee: number | null;
  localisation: string | null;
  nombreParcelles: number | null;
  surfaceParcelle: string | null;
  description: string | null;
  statut: StatutRealisationCoop;
  logoUrl: string | null;
}

export interface DemandeCoop {
  id: string;
  nomCooperative: string;
  nomRepresentant: string;
  fonction: string;
  telephone: string;
  email: string;
  region: string | null;
  nombreMembres: number | null;
  nombreParcelles: number | null;
  superficieSouhaitee: string | null;
  budgetParMembre: string | number | null;
  typeTitre: TypeDocumentCoop | 'indifferent' | null;
  delai: string | null;
  informations: string | null;
  consentementLe: string;
  statut: StatutDemandeCoop;
  noteInterne: string | null;
  offerId: string | null;
  offer: { id: string; nom: string; slug: string } | null;
  createdAt: string;
}

export interface SyntheseCoop {
  demandesNouvelles: number;
  demandes30Jours: number;
  demandesTotal: number;
  clicsWhatsapp30Jours: number;
  clicsWhatsappTotal: number;
}

export interface TerrainCoopPayload {
  nom: string;
  region: string;
  localisation?: string | null;
  superficieParcelle: number;
  superficieTotale?: number | null;
  typeDocument: TypeDocumentCoop;
  prixIndicatif?: number | null;
  nombreParcelles?: number | null;
  modalitesPaiement?: string | null;
  description?: string | null;
  statut?: StatutTerrainCoop;
  ordre?: number;
  isActive?: boolean;
}

export interface RealisationCoopPayload {
  nom: string;
  annee?: number | null;
  localisation?: string | null;
  nombreParcelles?: number | null;
  surfaceParcelle?: string | null;
  description?: string | null;
  statut?: StatutRealisationCoop;
  ordre?: number;
  isActive?: boolean;
}

export type CibleCoop = 'terrains' | 'realisations';

@Injectable({ providedIn: 'root' })
export class CooperativeApiService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/cooperative/admin`;

  synthese(): Observable<SyntheseCoop> {
    return this.http.get<SyntheseCoop>(`${this.baseUrl}/synthese`);
  }

  // --- Terrains ---
  terrains(): Observable<TerrainCoopAdmin[]> {
    return this.http.get<TerrainCoopAdmin[]>(`${this.baseUrl}/terrains`);
  }

  creerTerrain(payload: TerrainCoopPayload): Observable<TerrainCoopAdmin> {
    return this.http.post<TerrainCoopAdmin>(`${this.baseUrl}/terrains`, payload);
  }

  modifierTerrain(id: string, payload: Partial<TerrainCoopPayload>): Observable<TerrainCoopAdmin> {
    return this.http.patch<TerrainCoopAdmin>(`${this.baseUrl}/terrains/${id}`, payload);
  }

  statutTerrain(id: string, statut: StatutTerrainCoop): Observable<TerrainCoopAdmin> {
    return this.http.patch<TerrainCoopAdmin>(`${this.baseUrl}/terrains/${id}/statut`, { statut });
  }

  // --- Réalisations ---
  realisations(): Observable<RealisationCoopAdmin[]> {
    return this.http.get<RealisationCoopAdmin[]>(`${this.baseUrl}/realisations`);
  }

  creerRealisation(payload: RealisationCoopPayload): Observable<RealisationCoopAdmin> {
    return this.http.post<RealisationCoopAdmin>(`${this.baseUrl}/realisations`, payload);
  }

  modifierRealisation(id: string, payload: Partial<RealisationCoopPayload>): Observable<RealisationCoopAdmin> {
    return this.http.patch<RealisationCoopAdmin>(`${this.baseUrl}/realisations/${id}`, payload);
  }

  envoyerLogo(id: string, fichier: File): Observable<unknown> {
    const form = new FormData();
    form.append('file', fichier);
    return this.http.post(`${this.baseUrl}/realisations/${id}/logo`, form);
  }

  retirerLogo(id: string): Observable<unknown> {
    return this.http.delete(`${this.baseUrl}/realisations/${id}/logo`);
  }

  // --- Commun aux deux fiches ---
  publier(cible: CibleCoop, id: string, isActive: boolean): Observable<unknown> {
    return this.http.patch(`${this.baseUrl}/${cible}/${id}/publication`, { isActive });
  }

  supprimer(cible: CibleCoop, id: string): Observable<{ success: boolean }> {
    return this.http.delete<{ success: boolean }>(`${this.baseUrl}/${cible}/${id}`);
  }

  ajouterPhotos(cible: CibleCoop, id: string, fichiers: File[]): Observable<{ ajoutees: number }> {
    const form = new FormData();
    for (const fichier of fichiers) form.append('files', fichier);
    return this.http.post<{ ajoutees: number }>(`${this.baseUrl}/${cible}/${id}/photos`, form);
  }

  legendePhoto(photoId: string, legende: string): Observable<unknown> {
    return this.http.patch(`${this.baseUrl}/photos/${photoId}`, { legende });
  }

  photoEnCouverture(photoId: string): Observable<unknown> {
    return this.http.post(`${this.baseUrl}/photos/${photoId}/couverture`, {});
  }

  supprimerPhoto(photoId: string): Observable<unknown> {
    return this.http.delete(`${this.baseUrl}/photos/${photoId}`);
  }

  // --- Demandes ---
  demandes(filtres: { statut?: StatutDemandeCoop; offerId?: string } = {}): Observable<DemandeCoop[]> {
    const params: Record<string, string> = {};
    if (filtres.statut) params['statut'] = filtres.statut;
    if (filtres.offerId) params['offerId'] = filtres.offerId;
    return this.http.get<DemandeCoop[]>(`${this.baseUrl}/demandes`, { params });
  }

  modifierDemande(id: string, payload: { statut?: StatutDemandeCoop; noteInterne?: string }): Observable<DemandeCoop> {
    return this.http.patch<DemandeCoop>(`${this.baseUrl}/demandes/${id}`, payload);
  }

  exporterDemandes(filtres: { statut?: StatutDemandeCoop; offerId?: string } = {}): Observable<Blob> {
    const params: Record<string, string> = {};
    if (filtres.statut) params['statut'] = filtres.statut;
    if (filtres.offerId) params['offerId'] = filtres.offerId;
    return this.http.get(`${this.baseUrl}/demandes/export.csv`, { params, responseType: 'blob' });
  }
}

export const LIBELLES_DOCUMENT: Record<string, string> = {
  titre_foncier: 'Titre Foncier',
  bail: 'Bail',
  indifferent: 'Titre Foncier ou Bail',
};

export const STATUTS_TERRAIN: { value: StatutTerrainCoop; label: string }[] = [
  { value: 'disponible', label: 'Disponible' },
  { value: 'option', label: 'Sous option' },
  { value: 'reserve', label: 'Réservé' },
  { value: 'indisponible', label: 'Indisponible' },
];

export const STATUTS_REALISATION: { value: StatutRealisationCoop; label: string }[] = [
  { value: 'livre', label: 'Livré' },
  { value: 'realise', label: 'Réalisé' },
  { value: 'en_cours', label: 'En cours' },
];

export const STATUTS_DEMANDE: { value: StatutDemandeCoop; label: string }[] = [
  { value: 'nouvelle', label: 'Nouvelle' },
  { value: 'en_cours', label: 'En cours' },
  { value: 'traitee', label: 'Traitée' },
  { value: 'sans_suite', label: 'Sans suite' },
];

export function libelle<T extends string>(liste: { value: T; label: string }[], valeur: T): string {
  return liste.find((item) => item.value === valeur)?.label ?? valeur;
}
