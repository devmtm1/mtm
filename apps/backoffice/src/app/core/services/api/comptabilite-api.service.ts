import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Observable } from 'rxjs';
import { environment } from '../../../../environments/environment';

export type StatutExercice = 'ouvert' | 'cloture';
export type StatutPeriode = 'ouverte' | 'cloturee';

export interface PersonneCompta {
  id: string;
  nom: string;
}

/** Un exercice dans la liste : ses dates et l'avancement des clôtures. */
export interface ExerciceResume {
  id: string;
  code: string;
  libelle: string;
  /** AAAA-MM-JJ */
  debut: string;
  fin: string;
  statut: StatutExercice;
  nombreMois: number;
  moisClotures: number;
}

export interface PeriodeComptable {
  id: string;
  numero: number;
  /** « Janvier 2026 » */
  libelle: string;
  debut: string;
  fin: string;
  statut: StatutPeriode;
  clotureeLe: string | null;
  clotureePar: PersonneCompta | null;
  motifReouverture: string | null;
  /** Le serveur dit si le bouton a un sens : mois terminé, mois précédents clôturés. */
  peutEtreCloturee: boolean;
  /** Seul le dernier mois clôturé peut être rouvert. */
  peutEtreRouverte: boolean;
}

export interface ExerciceComptable {
  id: string;
  code: string;
  libelle: string;
  debut: string;
  fin: string;
  statut: StatutExercice;
  creePar: PersonneCompta | null;
  creeLe: string;
  periodes: PeriodeComptable[];
}

export interface PropositionExercice {
  debut: string;
  fin: string;
  code: string;
}

// ------------------------------------------------------------------ plan comptable

export type NatureCompte =
  | 'capitaux'
  | 'immobilisation'
  | 'amortissement'
  | 'stock'
  | 'fournisseur'
  | 'client'
  | 'salarie'
  | 'tiers'
  | 'banque'
  | 'caisse'
  | 'tresorerie'
  | 'charge'
  | 'produit'
  | 'hors_bilan'
  | 'aucune';
export type ReportANouveau = 'aucun' | 'solde' | 'detail';
export type StatutCompte = 'actif' | 'sommeil';

/** Les natures proposées dans la fiche d'un compte, dans l'ordre du plan. */
export const NATURES_COMPTE: { valeur: NatureCompte; libelle: string }[] = [
  { valeur: 'capitaux', libelle: 'Capitaux et dettes financières' },
  { valeur: 'immobilisation', libelle: 'Immobilisation' },
  { valeur: 'amortissement', libelle: 'Amortissement ou dépréciation' },
  { valeur: 'stock', libelle: 'Stock' },
  { valeur: 'fournisseur', libelle: 'Fournisseur' },
  { valeur: 'client', libelle: 'Client' },
  { valeur: 'salarie', libelle: 'Personnel' },
  { valeur: 'tiers', libelle: 'Autre tiers' },
  { valeur: 'banque', libelle: 'Banque' },
  { valeur: 'caisse', libelle: 'Caisse' },
  { valeur: 'tresorerie', libelle: 'Autre trésorerie' },
  { valeur: 'charge', libelle: 'Charge' },
  { valeur: 'produit', libelle: 'Produit' },
  { valeur: 'hors_bilan', libelle: 'Hors bilan' },
  { valeur: 'aucune', libelle: 'Aucune' },
];

export const REPORTS_A_NOUVEAU: { valeur: ReportANouveau; libelle: string; aide: string }[] = [
  {
    valeur: 'aucun',
    libelle: 'Aucun',
    aide: 'Charges et produits : le compte repart de zéro chaque année.',
  },
  {
    valeur: 'solde',
    libelle: 'Le solde',
    aide: 'Le solde de fin d’année passe sur l’année suivante.',
  },
  {
    valeur: 'detail',
    libelle: 'Le détail',
    aide: 'Les lignes non rapprochées passent une à une (tiers).',
  },
];

export interface ClassePlan {
  numero: number;
  intitule: string;
  bilan: boolean;
  comptes: number;
  enSommeil: number;
  /** Dernière modification d’un compte de la classe (ISO), ou null pour une classe vide. */
  modifieeLe: string | null;
}

export interface CompteGeneral {
  numero: string;
  intitule: string;
  classe: number;
  niveau: number;
  /** total : il a des sous-comptes ; detail : il reçoit les écritures. */
  type: 'total' | 'detail';
  nature: NatureCompte;
  libelleNature: string;
  collectif: boolean;
  lettrable: boolean;
  reportANouveau: ReportANouveau;
  analytiqueObligatoire: boolean;
  rubrique: string | null;
  statut: StatutCompte;
  origine: 'syscohada' | 'import' | 'saisie';
}

export interface CompteDetail extends CompteGeneral {
  chemin: { numero: string; intitule: string }[];
  sousComptes: CompteGeneral[];
  mouvemente: boolean;
  peutEtreSupprime: boolean;
  creeLe: string;
  modifieLe: string;
}

export interface ReglagesCompte {
  intitule?: string;
  nature?: NatureCompte;
  collectif?: boolean;
  lettrable?: boolean;
  reportANouveau?: ReportANouveau;
  analytiqueObligatoire?: boolean;
  statut?: StatutCompte;
}

export interface RapportImportPlan {
  appliquer: boolean;
  lignesLues: number;
  /** Plan Sage à numéros de longueur fixe (8 chiffres : 40110000 pour 4011), ou null. */
  longueurFixe: number | null;
  /** `ecrit` : le numéro tel qu'il figure dans le fichier, quand il a été lu sans ses zéros de remplissage. */
  aCreer: { numero: string; intitule: string; ecrit?: string }[];
  identiques: number;
  intitulesDifferents: { numero: string; actuel: string; fichier: string; ecrit?: string }[];
  rejets: { ligne: number; valeur: string; raison: string }[];
  crees: number;
  intitulesRemplaces: number;
}

/** Comptabilité générale SYSCOHADA : exercices et périodes, plan comptable. */
@Injectable({ providedIn: 'root' })
export class ComptabiliteApiService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/comptabilite`;

  exercices(): Observable<ExerciceResume[]> {
    return this.http.get<ExerciceResume[]>(`${this.baseUrl}/exercices`);
  }

  exercice(id: string): Observable<ExerciceComptable> {
    return this.http.get<ExerciceComptable>(`${this.baseUrl}/exercices/${id}`);
  }

  proposition(): Observable<PropositionExercice> {
    return this.http.get<PropositionExercice>(`${this.baseUrl}/exercices/proposition`);
  }

  creerExercice(debut: string, fin: string): Observable<ExerciceComptable> {
    return this.http.post<ExerciceComptable>(`${this.baseUrl}/exercices`, { debut, fin });
  }

  cloturerPeriode(id: string): Observable<ExerciceComptable> {
    return this.http.post<ExerciceComptable>(`${this.baseUrl}/periodes/${id}/cloturer`, {});
  }

  rouvrirPeriode(id: string, motif: string): Observable<ExerciceComptable> {
    return this.http.post<ExerciceComptable>(`${this.baseUrl}/periodes/${id}/rouvrir`, { motif });
  }

  // ---------------------------------------------------------------- plan comptable

  classes(): Observable<ClassePlan[]> {
    return this.http.get<ClassePlan[]>(`${this.baseUrl}/comptes/classes`);
  }

  comptes(filtre: { classe?: number; q?: string; sommeil?: boolean }): Observable<CompteGeneral[]> {
    let params = new HttpParams();
    if (filtre.classe) params = params.set('classe', filtre.classe);
    if (filtre.q) params = params.set('q', filtre.q);
    if (filtre.sommeil) params = params.set('sommeil', 'true');
    return this.http.get<CompteGeneral[]>(`${this.baseUrl}/comptes`, { params });
  }

  compte(numero: string): Observable<CompteDetail> {
    return this.http.get<CompteDetail>(`${this.baseUrl}/comptes/${encodeURIComponent(numero)}`);
  }

  creerCompte(
    compte: ReglagesCompte & { numero: string; intitule: string },
  ): Observable<CompteDetail> {
    return this.http.post<CompteDetail>(`${this.baseUrl}/comptes`, compte);
  }

  modifierCompte(numero: string, reglages: ReglagesCompte): Observable<CompteDetail> {
    return this.http.patch<CompteDetail>(
      `${this.baseUrl}/comptes/${encodeURIComponent(numero)}`,
      reglages,
    );
  }

  supprimerCompte(numero: string): Observable<{ supprime: string }> {
    return this.http.delete<{ supprime: string }>(
      `${this.baseUrl}/comptes/${encodeURIComponent(numero)}`,
    );
  }

  importerPlan(
    fichier: File,
    options: { appliquer: boolean; remplacerIntitules: boolean },
  ): Observable<RapportImportPlan> {
    const corps = new FormData();
    corps.append('file', fichier);
    corps.append('appliquer', String(options.appliquer));
    corps.append('remplacerIntitules', String(options.remplacerIntitules));
    return this.http.post<RapportImportPlan>(`${this.baseUrl}/comptes/import`, corps);
  }

  /**
   * Met en sommeil un compte et tous ses sous-comptes, ou réactive un compte avec ses sous-comptes et les comptes
   * au-dessus de lui.
   */
  changerStatutBranche(
    numero: string,
    statut: StatutCompte,
  ): Observable<{ numero: string; statut: StatutCompte; modifies: number }> {
    return this.http.post<{ numero: string; statut: StatutCompte; modifies: number }>(
      `${this.baseUrl}/comptes/${encodeURIComponent(numero)}/statut`,
      { statut },
    );
  }

  completerPlan(): Observable<{ ajoutes: number }> {
    return this.http.post<{ ajoutes: number }>(`${this.baseUrl}/comptes/completer`, {});
  }
}
