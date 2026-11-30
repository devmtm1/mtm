import { HttpClient, HttpEvent, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Observable } from 'rxjs';
import { environment } from '../../../../environments/environment';

export type MotifVisite = 'premiere' | 'suivi' | 'contre_visite' | 'autre';
export type ConclusionVisite = 'rien_a_signaler' | 'a_surveiller' | 'a_traiter';
export type RoleFichierVisite = 'photo' | 'video' | 'document';

export interface VisiteResume {
  id: string;
  reference: string;
  dateVisite: string;
  heure: string | null;
  motif: MotifVisite;
  libelleMotif: string;
  terrain: { id: string; nom: string; referenceInterne: string; commune: string | null } | null;
  lieu: string | null;
  commune: string | null;
  /** Le terrain du catalogue, ou le lieu décrit librement. */
  libelleLieu: string;
  equipe: string | null;
  auteur: string | null;
  conclusion: ConclusionVisite;
  libelleConclusion: string;
  nombreFichiers: number;
  creeLe: string;
}

export interface FichierVisite {
  id: string;
  role: RoleFichierVisite;
  titre: string | null;
  taille: number | null;
  ajouteLe: string;
  par: string | null;
  url: string;
}

export interface VisiteDetail extends VisiteResume {
  latitude: number | null;
  longitude: number | null;
  acces: string | null;
  environnement: string | null;
  occupation: string | null;
  constructions: string | null;
  risques: string | null;
  observations: string | null;
  suite: string | null;
  majLe: string;
  peutModifier: boolean;
  fichiers: FichierVisite[];
}

export interface PageVisites {
  total: number;
  page: number;
  pageSize: number;
  items: VisiteResume[];
}

export interface OptionsVisites {
  motifs: { valeur: MotifVisite; libelle: string }[];
  conclusions: { valeur: ConclusionVisite; libelle: string }[];
  tailleMaxVideoMo: number;
  tailleMaxFichierMo: number;
  maxFichiers: number;
}

export interface TableauVisites {
  total: number;
  aTraiter: number;
  aSurveiller: number;
  recentes: number;
}

export interface RechercheVisites {
  q?: string;
  terrainId?: string;
  conclusion?: ConclusionVisite | '';
  motif?: MotifVisite | '';
  page?: number;
  pageSize?: number;
}

export interface ContenuVisite {
  terrainId?: string;
  lieu?: string;
  commune?: string;
  dateVisite?: string;
  heure?: string;
  motif?: MotifVisite;
  equipe?: string;
  latitude?: number;
  longitude?: number;
  acces?: string;
  environnement?: string;
  occupation?: string;
  constructions?: string;
  risques?: string;
  observations?: string;
  conclusion?: ConclusionVisite;
  suite?: string;
}

/** Visites de terrain : ce que l'équipe a constaté sur place, enregistré à son retour. */
@Injectable({ providedIn: 'root' })
export class VisitesTerrainApiService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/visites-terrain`;

  options(): Observable<OptionsVisites> {
    return this.http.get<OptionsVisites>(`${this.baseUrl}/options`);
  }

  tableau(): Observable<TableauVisites> {
    return this.http.get<TableauVisites>(`${this.baseUrl}/tableau`);
  }

  lister(recherche: RechercheVisites): Observable<PageVisites> {
    let params = new HttpParams();
    for (const [cle, valeur] of Object.entries(recherche)) {
      if (valeur !== undefined && valeur !== '' && valeur !== null) params = params.set(cle, String(valeur));
    }
    return this.http.get<PageVisites>(this.baseUrl, { params });
  }

  detail(id: string): Observable<VisiteDetail> {
    return this.http.get<VisiteDetail>(`${this.baseUrl}/${id}`);
  }

  creer(contenu: ContenuVisite & { dateVisite: string }): Observable<VisiteDetail> {
    return this.http.post<VisiteDetail>(this.baseUrl, contenu);
  }

  modifier(id: string, contenu: ContenuVisite): Observable<VisiteDetail> {
    return this.http.patch<VisiteDetail>(`${this.baseUrl}/${id}`, contenu);
  }

  /** Envoie un fichier en suivant sa progression (les vidéos, même courtes, prennent un moment en 4G). */
  envoyerFichier(id: string, fichier: File, titre?: string): Observable<HttpEvent<{ id: string; role: RoleFichierVisite }>> {
    const corps = new FormData();
    if (titre) corps.append('titre', titre);
    corps.append('file', fichier, fichier.name);
    return this.http.post<{ id: string; role: RoleFichierVisite }>(`${this.baseUrl}/${id}/fichiers`, corps, {
      reportProgress: true,
      observe: 'events',
    });
  }

  retirerFichier(id: string, fichierId: string): Observable<{ retire: boolean }> {
    return this.http.delete<{ retire: boolean }>(`${this.baseUrl}/${id}/fichiers/${fichierId}`);
  }

  /** Compte rendu PDF, généré à la demande. */
  rapport(id: string): Observable<Blob> {
    return this.http.get(`${this.baseUrl}/${id}/rapport`, { responseType: 'blob' });
  }
}
