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

// ------------------------------------------------------------------ journaux, taxes, analytique, articles

export type TypeJournal = 'achats' | 'ventes' | 'tresorerie' | 'operations_diverses' | 'a_nouveaux';
export type TypeTaxe = 'tva_collectee' | 'tva_deductible' | 'retenue';
export type Activite = 'vente' | 'locatif' | 'demarches' | 'construction' | 'general';
export type StatutReferentiel = 'actif' | 'sommeil';
export type EtatRattachement = 'ok' | 'a_rattacher' | 'compte_en_sommeil';

export const TYPES_JOURNAL: { valeur: TypeJournal; libelle: string; aide: string }[] = [
  { valeur: 'tresorerie', libelle: 'Trésorerie', aide: 'Une banque, un portefeuille ou une caisse' },
  { valeur: 'ventes', libelle: 'Ventes', aide: 'Les factures émises' },
  { valeur: 'achats', libelle: 'Achats', aide: 'Les factures reçues' },
  {
    valeur: 'operations_diverses',
    libelle: 'Opérations diverses',
    aide: 'Ce qui ne passe ni par la banque, ni par une facture',
  },
  { valeur: 'a_nouveaux', libelle: 'À-nouveaux', aide: 'Les soldes repris au début de l’année' },
];

export const TYPES_TAXE: { valeur: TypeTaxe; libelle: string; racine: string }[] = [
  { valeur: 'tva_collectee', libelle: 'TVA collectée', racine: '443' },
  { valeur: 'tva_deductible', libelle: 'TVA déductible', racine: '445' },
  { valeur: 'retenue', libelle: 'Retenue à la source', racine: '447' },
];

export const ACTIVITES: { valeur: Activite; libelle: string }[] = [
  { valeur: 'vente', libelle: 'Ventes' },
  { valeur: 'locatif', libelle: 'Gestion locative' },
  { valeur: 'demarches', libelle: 'Démarches' },
  { valeur: 'construction', libelle: 'Construction' },
  { valeur: 'general', libelle: 'Général' },
];

export interface CompteLie {
  numero: string;
  intitule: string;
  statut: StatutCompte;
}

export interface JournalComptable {
  id: string;
  code: string;
  intitule: string;
  type: TypeJournal;
  libelleType: string;
  compte: CompteLie | null;
  compteTresorerie: { id: string; code: string; nom: string } | null;
  statut: StatutReferentiel;
}

export interface CodeTaxe {
  id: string;
  code: string;
  intitule: string;
  type: TypeTaxe;
  libelleType: string;
  taux: number;
  compte: CompteLie;
  /** Nombre d'articles qui s'en servent. */
  articles: number;
  statut: StatutReferentiel;
}

export interface SectionAnalytique {
  id: string;
  code: string;
  intitule: string;
  activite: Activite | null;
  libelleActivite: string | null;
  statut: StatutReferentiel;
}

export interface ArticleComptable {
  id: string;
  code: string;
  intitule: string;
  compte: CompteLie;
  taxe: { id: string; code: string; taux: number } | null;
  section: { id: string; code: string; intitule: string } | null;
  statut: StatutReferentiel;
}

export interface RattachementTresorerie {
  id: string;
  code: string;
  nom: string;
  type: string;
  modes: string[];
  actif: boolean;
  compte: CompteLie | null;
  journal: { id: string; code: string; statut: StatutReferentiel } | null;
  etat: EtatRattachement;
  /** Compte proposé (existant, de détail, libre), à valider d'un clic. */
  proposition: CompteLie | null;
}

export interface RattachementCategorie {
  sens: 'depense' | 'recette';
  categorie: string;
  libelle: string;
  compte: CompteLie | null;
  section: { id: string; code: string; intitule: string } | null;
  etat: EtatRattachement;
  proposition: CompteLie | null;
}

export interface Rattachements {
  tresorerie: RattachementTresorerie[];
  categories: RattachementCategorie[];
  /** Ce qui reste à rattacher (ou à revoir : compte endormi depuis). */
  aRattacher: number;
}

export interface JournalSaisi {
  code?: string;
  intitule?: string;
  type?: TypeJournal;
  compteNumero?: string | null;
  statut?: StatutReferentiel;
}

export interface TaxeSaisie {
  code?: string;
  intitule?: string;
  type?: TypeTaxe;
  taux?: number;
  compteNumero?: string;
  statut?: StatutReferentiel;
}

export interface SectionSaisie {
  code?: string;
  intitule?: string;
  activite?: Activite | null;
  statut?: StatutReferentiel;
}

export interface ArticleSaisi {
  code?: string;
  intitule?: string;
  compteNumero?: string;
  taxeId?: string | null;
  sectionId?: string | null;
  statut?: StatutReferentiel;
}

/** Comptabilité générale SYSCOHADA : exercices et périodes, plan comptable, journaux, taxes, analytique, articles. */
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

  // ---------------------------------------------------------------- journaux, taxes, analytique, articles

  journaux(): Observable<JournalComptable[]> {
    return this.http.get<JournalComptable[]>(`${this.baseUrl}/journaux`);
  }

  creerJournal(journal: JournalSaisi): Observable<JournalComptable> {
    return this.http.post<JournalComptable>(`${this.baseUrl}/journaux`, journal);
  }

  modifierJournal(id: string, journal: JournalSaisi): Observable<JournalComptable> {
    return this.http.patch<JournalComptable>(`${this.baseUrl}/journaux/${id}`, journal);
  }

  creerJournauxUsuels(): Observable<{ crees: number }> {
    return this.http.post<{ crees: number }>(`${this.baseUrl}/journaux/usuels`, {});
  }

  taxes(): Observable<CodeTaxe[]> {
    return this.http.get<CodeTaxe[]>(`${this.baseUrl}/taxes`);
  }

  creerTaxe(taxe: TaxeSaisie): Observable<CodeTaxe> {
    return this.http.post<CodeTaxe>(`${this.baseUrl}/taxes`, taxe);
  }

  modifierTaxe(id: string, taxe: TaxeSaisie): Observable<CodeTaxe> {
    return this.http.patch<CodeTaxe>(`${this.baseUrl}/taxes/${id}`, taxe);
  }

  sections(): Observable<SectionAnalytique[]> {
    return this.http.get<SectionAnalytique[]>(`${this.baseUrl}/sections`);
  }

  creerSection(section: SectionSaisie): Observable<SectionAnalytique> {
    return this.http.post<SectionAnalytique>(`${this.baseUrl}/sections`, section);
  }

  modifierSection(id: string, section: SectionSaisie): Observable<SectionAnalytique> {
    return this.http.patch<SectionAnalytique>(`${this.baseUrl}/sections/${id}`, section);
  }

  creerSectionsUsuelles(): Observable<{ crees: number }> {
    return this.http.post<{ crees: number }>(`${this.baseUrl}/sections/usuelles`, {});
  }

  articles(): Observable<ArticleComptable[]> {
    return this.http.get<ArticleComptable[]>(`${this.baseUrl}/articles`);
  }

  creerArticle(article: ArticleSaisi): Observable<ArticleComptable> {
    return this.http.post<ArticleComptable>(`${this.baseUrl}/articles`, article);
  }

  modifierArticle(id: string, article: ArticleSaisi): Observable<ArticleComptable> {
    return this.http.patch<ArticleComptable>(`${this.baseUrl}/articles/${id}`, article);
  }

  rattachements(): Observable<Rattachements> {
    return this.http.get<Rattachements>(`${this.baseUrl}/rattachements`);
  }

  rattacherTresorerie(id: string, compteNumero: string): Observable<Rattachements> {
    return this.http.post<Rattachements>(`${this.baseUrl}/rattachements/tresorerie/${id}`, {
      compteNumero,
    });
  }

  rattacherCategorie(rattachement: {
    sens: 'depense' | 'recette';
    categorie: string;
    compteNumero: string;
    sectionId?: string | null;
  }): Observable<Rattachements> {
    return this.http.post<Rattachements>(`${this.baseUrl}/rattachements/categories`, rattachement);
  }
}
