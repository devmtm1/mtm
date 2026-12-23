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
  /** La rubrique des états financiers imposée par la fiche (« BJ/DK »), ou null. */
  rubrique: string | null;
  /** Celle du référentiel SYSCOHADA, déduite du numéro. */
  rubriqueReferentiel: string | null;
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
  /** Vide : revenir à la rubrique du référentiel. */
  rubrique?: string;
  statut?: StatutCompte;
}

/** Une ligne de la balance d'ouverture, en francs. */
export interface LigneBalanceOuverture {
  compteNumero: string;
  tiersCode: string | null;
  sectionCode: string | null;
  debit: number;
  credit: number;
}

/** Ce que donne la balance d'ouverture lue (aperçu), ou chargée. */
export interface RapportBalance {
  applique: boolean;
  lignesLues: number;
  longueurFixe: number | null;
  rejets: { ligne: number; valeur: string; raison: string }[];
  lignes: LigneBalanceOuverture[];
  totaux: { debit: number; credit: number; ecart: number };
  /** Ce qui empêche de charger la balance, ou null. */
  erreur: string | null;
  pieceId?: string;
  remplacee?: boolean;
}

export type EtatMoisReprise = 'a_reprendre' | 'a_controler' | 'complet';

export interface MoisReprise {
  mois: string;
  libelle: string;
  manquants: number;
  aTraiter: number;
  erreurs: number;
  brouillard: number;
  etat: EtatMoisReprise;
}

export interface EtatReprise {
  journal: { code: string; intitule: string } | null;
  bascule: string | null;
  piece: {
    id: string;
    statut: 'brouillard' | 'validee';
    exerciceId: string;
    journal: string;
    numero: string | null;
    lignes: number;
    totalDebit: number;
    totalCredit: number;
    creeeLe: string;
  } | null;
  /** Pièces datées d'avant la bascule (hors soldes d'ouverture) : elles s'ajouteraient aux soldes de Sage. */
  piecesAnterieures: number;
  mois: MoisReprise[];
}

export interface ResultatMoisReprise extends MoisReprise {
  deposes: number;
  comptabilises: number;
  echecs: number;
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

/** Une étape du paramétrage par défaut de MTM (choix du 13 décembre 2026). */
export interface ActionParametrageMtm {
  domaine:
    | 'compte'
    | 'journal'
    | 'section'
    | 'taxe'
    | 'article'
    | 'collectif'
    | 'tresorerie'
    | 'regle'
    | 'fournisseur';
  cle: string;
  libelle: string;
  /** a_faire et bloque à l'aperçu ; fait et echec après l'application ; deja_fait dans les deux cas. */
  etat: 'a_faire' | 'deja_fait' | 'bloque' | 'fait' | 'echec';
  raison?: string;
  compteNumero?: string;
  creerCompte?: boolean;
  aConfirmer?: boolean;
}

export interface ParametrageMtm {
  date: string;
  resume: Partial<Record<ActionParametrageMtm['etat'], number>>;
  actions: ActionParametrageMtm[];
  restes: { regles: string[]; autres: string[] };
}

/** Une note annexe du bilan (créances, trésorerie, capitaux propres, dettes), compte par compte. */
export interface NoteAnnexe {
  numero: string;
  titre: string;
  lignes: {
    poste: string;
    numero: string;
    intitule: string;
    montant: number;
    precedent: number | null;
  }[];
  total: number;
  precedent: number | null;
}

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

export interface RattachementCollectif {
  type: TypeTiers;
  libelle: string;
  compte: CompteLie | null;
  etat: EtatRattachement;
  proposition: CompteLie | null;
}

export interface Rattachements {
  tresorerie: RattachementTresorerie[];
  categories: RattachementCategorie[];
  collectifs: RattachementCollectif[];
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

// ------------------------------------------------------------------ plan tiers

export type TypeTiers = 'client' | 'locataire' | 'proprietaire' | 'fournisseur' | 'salarie';
export type ModeReglement =
  | 'especes'
  | 'virement'
  | 'cheque'
  | 'wave'
  | 'orange_money'
  | 'prelevement';

export const TYPES_TIERS: { valeur: TypeTiers; libelle: string; pluriel: string; prefixe: string }[] = [
  { valeur: 'client', libelle: 'Client', pluriel: 'Clients', prefixe: 'CLI' },
  { valeur: 'locataire', libelle: 'Locataire', pluriel: 'Locataires', prefixe: 'LOC' },
  { valeur: 'proprietaire', libelle: 'Propriétaire', pluriel: 'Propriétaires', prefixe: 'PRO' },
  { valeur: 'fournisseur', libelle: 'Fournisseur', pluriel: 'Fournisseurs', prefixe: 'FRS' },
  { valeur: 'salarie', libelle: 'Salarié', pluriel: 'Salariés', prefixe: 'SAL' },
];

export const MODES_REGLEMENT: { valeur: ModeReglement; libelle: string }[] = [
  { valeur: 'especes', libelle: 'Espèces' },
  { valeur: 'virement', libelle: 'Virement' },
  { valeur: 'cheque', libelle: 'Chèque' },
  { valeur: 'wave', libelle: 'Wave' },
  { valeur: 'orange_money', libelle: 'Orange Money' },
  { valeur: 'prelevement', libelle: 'Prélèvement' },
];

export interface CompteTiers {
  id: string;
  code: string;
  type: TypeTiers;
  libelleType: string;
  intitule: string;
  /** Le compte où passeront ses écritures : le sien, sinon celui de son type (null si rien n'est réglé). */
  collectif: CompteLie | null;
  collectifPropre: boolean;
  delaiReglementJours: number | null;
  modeReglement: ModeReglement | null;
  libelleModeReglement: string | null;
  /** La fiche dans l'ERP (disparue : null). */
  fiche: { type: TypeTiers; id: string; reference: string | null } | null;
  statut: StatutReferentiel;
}

export interface Fournisseur {
  id: string;
  nom: string;
  ninea: string | null;
  rccm: string | null;
  telephone: string | null;
  email: string | null;
  adresse: string | null;
  notes: string | null;
  statut: StatutReferentiel;
}

export interface CompteTiersDetail extends CompteTiers {
  /** Le compte collectif de son type, même s'il a le sien. */
  collectifDuType: CompteLie | null;
  fournisseur: Fournisseur | null;
  creeLe: string;
  modifieLe: string;
}

export interface PageTiers {
  total: number;
  page: number;
  taille: number;
  parType: Record<TypeTiers, number>;
  elements: CompteTiers[];
}

export interface FournisseurSaisi {
  nom?: string;
  ninea?: string | null;
  rccm?: string | null;
  telephone?: string | null;
  email?: string | null;
  adresse?: string | null;
  notes?: string | null;
  delaiReglementJours?: number | null;
  modeReglement?: ModeReglement | null;
}

export interface ReglagesTiers {
  compteCollectifNumero?: string | null;
  delaiReglementJours?: number | null;
  modeReglement?: ModeReglement | null;
  statut?: StatutReferentiel;
}

// ---------------------------------------------------------------- pièces comptables

export type StatutPiece = 'brouillard' | 'validee';

export interface RefPiece {
  id: string;
  /** « HA-2026-00012 » */
  numero: string | null;
}

export interface PieceResume {
  id: string;
  /** « HA-2026-00012 » une fois validée ; null au brouillard. */
  numero: string | null;
  statut: StatutPiece;
  libelleStatut: string;
  journal: { id: string; code: string; intitule: string };
  exercice: string;
  date: string;
  libelle: string;
  reference: string | null;
  totalDebit: number;
  totalCredit: number;
  origine: string;
  justificatif: boolean;
  contrePasseDe: RefPiece | null;
  contrePassePar: RefPiece | null;
}

export interface LigneEcriture {
  id: string;
  ordre: number;
  compteNumero: string;
  compteIntitule: string;
  tiers: { id: string; code: string; intitule: string } | null;
  section: { id: string; code: string; intitule: string } | null;
  libelle: string;
  debit: number;
  credit: number;
  echeance: string | null;
}

export interface PieceComptable extends PieceResume {
  periode: { id: string; libelle: string; statut: string };
  ecart: number;
  justificatifUrl: string | null;
  justificatifNom: string | null;
  motifContrePassation: string | null;
  creePar: { id: string; nom: string } | null;
  creeLe: string;
  valideePar: { id: string; nom: string } | null;
  valideeLe: string | null;
  lignes: LigneEcriture[];
}

export interface PagePieces {
  total: number;
  page: number;
  taille: number;
  compteurs: Record<StatutPiece, number>;
  pieces: PieceResume[];
}

/** Une ligne saisie : les montants voyagent en texte (« 150000,50 »), jamais en nombre à virgule. */
export interface LigneSaisie {
  compteNumero: string;
  tiersCode?: string | null;
  sectionCode?: string | null;
  libelle?: string;
  debit?: string;
  credit?: string;
  echeance?: string | null;
}

export interface PieceSaisie {
  journalId: string;
  date: string;
  libelle: string;
  reference?: string | null;
  lignes: LigneSaisie[];
}

export interface LigneModele {
  compteNumero: string;
  tiersCode: string | null;
  sectionCode: string | null;
  libelle: string | null;
  sens: 'debit' | 'credit';
  montant: string | null;
}

export interface ModeleSaisie {
  id: string;
  intitule: string;
  journal: { id: string; code: string; intitule: string } | null;
  libelle: string | null;
  lignes: LigneModele[];
}

// ---------------------------------------------------------------- états

export type EtatComptable = 'journaux' | 'grand-livre' | 'balance';
export type TypeEtat = 'general' | 'tiers';

export interface Sens {
  debit: number;
  credit: number;
}

export interface PeriodeEtat {
  exercice: { id: string; code: string; libelle: string; debut: string; fin: string };
  du: string;
  au: string;
  brouillard: boolean;
  /** L'exercice précédent, encore ouvert, dont les soldes servent d'à-nouveaux provisoires. */
  aNouveauxProvisoires?: { exerciceId: string; code: string } | null;
}

/** Les filtres d'un état : tout est facultatif, l'API prend l'exercice en cours par défaut. */
export interface FiltreEtat {
  exerciceId?: string | null;
  du?: string | null;
  au?: string | null;
  brouillard?: boolean;
  journalId?: string | null;
  type?: TypeEtat;
  compteDe?: string | null;
  compteA?: string | null;
  classe?: number | null;
  tiersCode?: string | null;
}

export interface TotauxBalance {
  ouverture: Sens;
  mouvements: Sens;
  solde: Sens;
}

export interface BalanceEtat {
  periode: PeriodeEtat;
  type: TypeEtat;
  lignes: (TotauxBalance & { cle: string; intitule: string })[];
  classes: (TotauxBalance & { classe: number })[];
  totaux: TotauxBalance;
  /** Vide quand la balance est juste. */
  ecarts: string[];
  /** Restreinte à quelques comptes : elle n'a pas à s'équilibrer. */
  filtre: boolean;
}

export interface LigneGrandLivre {
  pieceId: string;
  piece: string | null;
  journal: string;
  date: string;
  libelle: string;
  contrepartie: string | null;
  echeance: string | null;
  brouillard: boolean;
  debit: number;
  credit: number;
  /** Signé : positif débiteur, négatif créditeur. */
  solde: number;
}

export interface CompteGrandLivre {
  cle: string;
  intitule: string;
  report: number;
  lignes: LigneGrandLivre[];
  mouvements: Sens;
  solde: number;
}

export interface GrandLivreEtat {
  periode: PeriodeEtat;
  type: TypeEtat;
  comptes: CompteGrandLivre[];
  totaux: TotauxBalance;
  filtre: boolean;
}

export interface JournauxEtat {
  periode: PeriodeEtat;
  journaux: {
    journal: { id: string; code: string; intitule: string };
    pieces: {
      id: string;
      numero: string | null;
      brouillard: boolean;
      date: string;
      libelle: string;
      reference: string | null;
      lignes: {
        compte: string;
        intituleCompte: string;
        tiers: string | null;
        section: string | null;
        libelle: string;
        debit: number;
        credit: number;
      }[];
    }[];
    totaux: Sens;
  }[];
  centralisateur: (Sens & { journal: string; mois: string })[];
  totaux: Sens;
}

// ---------------------------------------------------------------- comptabilisation

export type StatutEvenement = 'a_traiter' | 'comptabilise' | 'erreur' | 'ignore';

/** L'opération de l'ERP d'où vient un événement : OP-2026-000123, MF-2026-000004. */
export interface SourceEvenement {
  type:
    | 'operation_financiere'
    | 'mouvement_fonds'
    | 'paiement_loyer'
    | 'paiement_sejour'
    | 'caution_bail'
    | 'caution_sejour'
    | 'reversement_loyer'
    | 'paiement_vente'
    | 'reversement_vente'
    | 'facture_mission'
    | 'paiement_mission'
    | 'depense_chantier'
    | 'paiement_chantier';
  libelle: string;
  numero: string | null;
  lien: string | null;
}

export interface EvenementComptable {
  id: string;
  statut: StatutEvenement;
  date: string;
  libelle: string;
  montant: number;
  /** Ce qu'il faut régler (erreur), ou pourquoi l'événement est écarté (ignoré). */
  erreur: string | null;
  tentatives: number;
  pieceId: string | null;
  traiteLe: string | null;
  source: SourceEvenement;
}

export interface PieceProposee {
  id: string;
  date: string;
  journal: { code: string; intitule: string };
  libelle: string;
  reference: string | null;
  montant: number;
  contrePassation: boolean;
  source: SourceEvenement | null;
}

export interface TableauComptabilisation {
  compteurs: Record<StatutEvenement, number> & { proposees: number };
  pieces: PieceProposee[];
  evenements: EvenementComptable[];
}

export interface RegleComptabilisation {
  code: string;
  intitule: string;
  aide: string;
  /** La règle doit fournir un compte de contrepartie. */
  contrepartie: boolean;
  journal: { id: string; code: string; intitule: string } | null;
  compte: { numero: string; intitule: string } | null;
  tiers: { code: string; intitule: string } | null;
  section: { code: string; intitule: string } | null;
  /** La règle porte une taxe (la TVA sur les honoraires de gestion). */
  avecTaxe: boolean;
  taxe: { code: string; intitule: string; taux: number } | null;
  /** La règle porte une date de départ (l'appel des loyers). */
  avecDepuis: boolean;
  depuis: string | null;
  incomplete: boolean;
}

// ---------------------------------------------------------------- rapprochement bancaire

export interface CompteRapprochement {
  id: string;
  code: string;
  nom: string;
  type: string;
  actif: boolean;
  compte: { numero: string; intitule: string } | null;
  journal: { id: string; code: string } | null;
  lignesNonPointees: number;
}

export interface LigneReleveCompta {
  id: string;
  date: string;
  libelle: string;
  reference: string | null;
  /** Positif : entrée sur le compte ; négatif : sortie. */
  montant: number;
  statutFinances: string;
  motifFinances: string | null;
  pointage: { ligneId: string; mode: string; date: string } | null;
}

export interface EcritureBanque {
  id: string;
  date: string;
  pieceId: string;
  piece: string | null;
  journal: string;
  libelle: string;
  reference: string | null;
  /** Débit moins crédit. */
  montant: number;
  pointage: { releveLigneId: string; mode: string; date: string } | null;
}

export interface EtatRapprochementConserve {
  id: string;
  au: string;
  compteNumero: string;
  soldeReleve: number;
  soldeComptable: number;
  ecrituresEnAttente: number;
  releveNonComptabilise: number;
  ecart: number;
  enregistreLe: string;
}

export interface EtatRapprochement {
  compte: {
    id: string;
    code: string;
    nom: string;
    type: string;
    numero: string | null;
    journal: { id: string; code: string } | null;
  };
  au: string;
  debut: string | null;
  releve: LigneReleveCompta[];
  ecritures: EcritureBanque[];
  pointees: { mode: string; releve: LigneReleveCompta; ecriture: EcritureBanque }[];
  calcul: {
    soldeComptable: number;
    ecrituresEnAttente: number;
    releveNonComptabilise: number;
    soldeReleveAttendu: number;
  } | null;
  enregistre: EtatRapprochementConserve | null;
  historique: EtatRapprochementConserve[];
}

// ---------------------------------------------------------------- TVA et retenues à la source

export interface TiersTaxe {
  code: string;
  intitule: string;
}

export interface CompteTva {
  numero: string;
  intitule: string;
  famille: 'collectee' | 'deductible';
  tva: number;
  base: number;
  pieces: number;
  codes: { code: string; taux: number; actif: boolean }[];
}

export interface LigneTva {
  pieceId: string;
  piece: string;
  date: string;
  libelle: string;
  reference: string | null;
  tiers: TiersTaxe | null;
  compteNumero: string;
  famille: 'collectee' | 'deductible';
  base: number;
  tva: number;
}

export interface NatureRetenue {
  compteNumero: string;
  intitule: string;
  retenu: number;
  verse: number;
  beneficiaires: { tiers: TiersTaxe | null; retenu: number; verse: number; lignes: number }[];
}

export interface LiquidationTva {
  id: string;
  pieceId: string;
  piece: string;
  date: string;
  tvaCollectee: number;
  tvaDeductible: number;
  creditAnterieur: number;
  tvaDue: number;
  creditAReporter: number;
  liquideeLe: string;
  /** Sa pièce a été contre-passée : le mois peut être liquidé de nouveau. */
  annulee: boolean;
  contrePassation: { id: string; piece: string } | null;
  /** Faux quand des pièces ont été passées depuis : les montants du mois ne sont plus ceux liquidés. */
  aJour: boolean;
}

export interface EtatTva {
  mois: string;
  libelleMois: string;
  du: string;
  au: string;
  comptes: CompteTva[];
  detail: LigneTva[];
  synthese: {
    tvaCollectee: number;
    tvaDeductible: number;
    creditAnterieur: number;
    tvaDue: number;
    creditAReporter: number;
  };
  declaration: {
    baseCollectee: number;
    tvaCollectee: number;
    baseDeductible: number;
    deductibleImmobilisations: number;
    deductibleAutres: number;
    creditAnterieur: number;
    tvaDue: number;
    creditAReporter: number;
  };
  retenues: {
    totalRetenu: number;
    totalVerse: number;
    natures: NatureRetenue[];
    detail: {
      piece: string;
      date: string;
      libelle: string;
      compteNumero: string;
      tiers: TiersTaxe | null;
      retenu: number;
      verse: number;
    }[];
  };
  /** Pièces au brouillard du mois qui touchent la TVA ou les retenues : elles ne comptent pas. */
  brouillard: number;
  precedentLiquide: boolean;
  liquidation: LiquidationTva | null;
  parametres: {
    journaux: { id: string; code: string; intitule: string }[];
    journalId: string | null;
    compteDue: string | null;
    compteCredit: string | null;
    /** Les comptes proposés, avec leur intitulé. */
    comptes: CompteLie[];
  };
}

// ---------------------------------------------------------------- clôture du mois

export type EtatControleCloture = 'ok' | 'bloquant' | 'info';

export interface ControleCloture {
  code: 'brouillard' | 'evenements' | 'caisses' | 'banques' | 'mandants' | 'dotations' | 'tva';
  libelle: string;
  etat: EtatControleCloture;
  resume: string;
  details: { libelle: string; valeur?: string | null; lien?: string | null }[];
  lien: string | null;
}

export interface SituationClotureMois {
  periode: {
    id: string;
    libelle: string;
    /** « AAAA-MM ». */
    mois: string;
    du: string;
    au: string;
    statut: StatutPeriode;
    clotureeLe: string | null;
    clotureePar: string | null;
    motifReouverture: string | null;
  };
  exercice: { id: string; code: string; statut: string };
  controles: ControleCloture[];
  /** Ce qui empêche la fermeture hors contrôles : mois pas fini, mois précédents ouverts. */
  refusOrdre: string | null;
  peutFermer: boolean;
  peutRouvrir: boolean;
  choix: { exercice: string; periodes: { id: string; libelle: string; statut: StatutPeriode }[] }[];
}

// ---------------------------------------------------------------- clôture de l'exercice

export type TypeRegularisation =
  | 'charge_a_payer'
  | 'produit_a_recevoir'
  | 'charge_constatee_avance'
  | 'produit_constate_avance'
  | 'provision_creance';

export interface ModeleRegularisation {
  type: TypeRegularisation;
  libelle: string;
  aide: string;
  contrepartie: string;
  classeGestion: 6 | 7;
  compteGestionPropose: string | null;
  gestionAuDebit: boolean;
  extourne: boolean;
}

export interface ControleExercice {
  code: 'precedent' | 'mois' | 'brouillard' | 'suivant' | 'reports';
  libelle: string;
  etat: EtatControleCloture;
  resume: string;
  lien: string | null;
}

export interface RefPieceCloture {
  id: string;
  numero: string | null;
}

export interface RegularisationExercice {
  id: string;
  date: string;
  libelle: string;
  statut: 'brouillard' | 'validee';
  numero: string | null;
  montant: number;
  aExtourner: boolean;
  extourne: RefPieceCloture | null;
}

export interface SituationClotureExercice {
  exercice: {
    id: string;
    code: string;
    libelle: string;
    debut: string;
    fin: string;
    statut: 'ouvert' | 'cloture';
    clotureLe: string | null;
    cloturePar: string | null;
  };
  resultat: {
    charges: number;
    produits: number;
    horsActivitesOrdinaires: number;
    /** Positif : un bénéfice ; négatif : une perte. */
    resultat: number;
    definitif: boolean;
  };
  controles: ControleExercice[];
  refus: string | null;
  peutCloturer: boolean;
  regularisations: RegularisationExercice[];
  types: ModeleRegularisation[];
  suivant: { id: string; code: string; debut: string; fin: string } | null;
  aNouveaux: (RefPieceCloture & { date: string }) | null;
  affectation: (RefPieceCloture & { date: string }) | null;
  peutAffecter: boolean;
  choix: { id: string; code: string; statut: string }[];
}

export interface SaisieRegularisation {
  exerciceId: string;
  type: TypeRegularisation;
  journalId: string;
  compteGestion: string;
  montant: string;
  libelle: string;
  tiersCode?: string | null;
  sectionCode?: string | null;
}

export interface SaisieAffectation {
  journalId: string;
  date: string;
  lignes: { compteNumero: string; tiersCode?: string | null; montant: string }[];
}

// ---------------------------------------------------------------- états financiers

/** Une ligne d'état : un poste (AJ, RA…) ou un total (AZ, XA…), et sa valeur pour l'exercice précédent. */
export interface LigneEtatFinancier {
  code: string;
  libelle: string;
  total: boolean;
  majeur: boolean;
  montant: number;
  precedent: number | null;
}

export interface LigneActifFinancier {
  code: string;
  libelle: string;
  total: boolean;
  majeur: boolean;
  brut: number;
  amortissements: number;
  net: number;
  precedent: number | null;
}

export interface LigneNoteImmobilisations {
  code: string;
  libelle: string;
  ouverture: number;
  augmentations: number;
  diminutions: number;
  cloture: number;
}

export interface EtatsFinanciers {
  periode: PeriodeEtat;
  definitif: boolean;
  precedent: { code: string; au: string } | null;
  bilan: { actif: LigneActifFinancier[]; passif: LigneEtatFinancier[] };
  resultat: LigneEtatFinancier[];
  flux: LigneEtatFinancier[];
  notes: {
    immobilisations: LigneNoteImmobilisations[];
    amortissements: LigneNoteImmobilisations[];
    postes: {
      code: string;
      libelle: string;
      comptes: { numero: string; intitule: string; montant: number }[];
    }[];
    /** Notes 7 à 20 (absentes des états archivés avant leur ajout). */
    annexes?: NoteAnnexe[];
  };
  controles: {
    equilibre: { actif: number; passif: number; juste: boolean };
    resultat: { compteDeResultat: number; bilan: number; comptes: number; juste: boolean };
    tresorerie: { flux: number; bilan: number; nonVentile: number; juste: boolean };
    sansRubrique: { numero: string; intitule: string; solde: number }[];
  };
  archive: {
    archiveLe: string;
    archivePar: string | null;
    empreinte: string;
    intacte: boolean;
  } | null;
}

// ---------------------------------------------------------------- analytique et tableau de bord

export interface ResultatAnalytique {
  produits: number;
  charges: number;
  resultat: number;
}

export interface Analytique {
  periode: PeriodeEtat;
  total: ResultatAnalytique;
  parSection: {
    lignes: ({ code: string; intitule: string } & ResultatAnalytique)[];
    sansActivite: ResultatAnalytique | null;
  };
  parDossier: {
    groupes: {
      type: 'chantier' | 'programme' | 'vente' | 'mission';
      libelle: string;
      dossiers: ({ reference: string; lien: string } & ResultatAnalytique)[];
    }[];
    horsDossier: ResultatAnalytique;
  };
  soldes: {
    mois: string[];
    lignes: { code: string; libelle: string; valeurs: number[]; total: number }[];
  };
  mensuel: ({ periode: string } & ResultatAnalytique)[];
}

export interface SoldesTiersTableau {
  total: number;
  nombre: number;
  premiers: { code: string; intitule: string; montant: number }[];
}

export interface TableauDeBordComptable {
  periode: PeriodeEtat;
  accueil: {
    resultat: number;
    chiffreAffaires: number;
    tresorerie: number;
    precedent: { code: string; resultat: number; chiffreAffaires: number } | null;
    mensuel: ({ periode: string } & ResultatAnalytique)[];
    /** Les charges de l'exercice par famille de comptes (deux chiffres), de la plus lourde à la plus légère. */
    chargesParCategorie: { code: string; intitule: string; montant: number }[];
    /** L'argent disponible à la fin de chaque mois de l'exercice. */
    tresorerieMensuelle: { periode: string; solde: number }[];
    /** Les cinq dernières pièces validées. */
    dernieresPieces: { id: string; date: string; journal: string; numero: number | null; libelle: string; montant: number }[];
    parActivite: { code: string; intitule: string; resultat: number }[];
  };
  aVerifier: {
    brouillard: { nombre: number; montant: number };
    evenementsEnErreur: number;
    evenementsATraiter: number;
    comptesSansRubrique: number;
    etatsJustes: boolean;
  };
  tiers: {
    proprietaires: SoldesTiersTableau;
    clients: SoldesTiersTableau;
    fournisseurs: SoldesTiersTableau;
  };
  finDeMois: {
    libelle: string;
    /** Code de l'exercice du mois : le plus ancien mois ouvert, même s'il n'est pas celui du sélecteur. */
    exercice: string;
    statut: StatutPeriode;
    verts: number;
    total: number;
    peutFermer: boolean;
    attente: string | null;
    aRegler: { libelle: string; resume: string }[];
  } | null;
  bilan: {
    statut: StatutExercice;
    definitif: boolean;
    moisClotures: number;
    moisTotal: number;
    resultat: number;
    chiffreAffaires: number;
    totalBilan: number;
    capitauxPropres: number;
    dettes: number;
    tresorerie: number;
    precedent: { code: string; resultat: number; chiffreAffaires: number } | null;
  };
}

// ---------------------------------------------------------------- échanges avec Sage

export type ChampSage =
  | 'journal'
  | 'date'
  | 'piece'
  | 'reference'
  | 'compte'
  | 'tiers'
  | 'libelle'
  | 'debit'
  | 'credit'
  | 'sens'
  | 'montant'
  | 'echeance'
  | 'section';

export interface FormatSage {
  colonnes: ChampSage[];
  separateur: ';' | ',' | 'tab';
  formatDate: 'JJMMAA' | 'JJMMAAAA' | 'JJ/MM/AAAA' | 'AAAA-MM-JJ';
  separateurDecimal: ',' | '.';
  entete: boolean;
  longueurCompte: number | null;
  encodage: 'windows-1252' | 'utf-8';
  tronquerTextes: boolean;
}

export interface FormatSageLu {
  format: FormatSage;
  parDefaut: boolean;
  modifieLe: string | null;
  champs: { code: ChampSage; libelle: string }[];
  choix: {
    separateurs: FormatSage['separateur'][];
    formatsDate: FormatSage['formatDate'][];
    encodages: FormatSage['encodage'][];
  };
  longueurs: { libelle: number; reference: number };
}

export interface ExportSageResume {
  id: string;
  du: string;
  au: string;
  journaux: string[] | null;
  aNouveaux: boolean;
  nombrePieces: number;
  nombreLignes: number;
  totalDebit: number;
  totalCredit: number;
  nomFichier: string;
  empreinte: string;
  par: string | null;
  le: string;
}

export interface MoisComparaisonSage {
  mois: string;
  au: string;
  essais: number;
  derniere: {
    id: string;
    nomFichier: string;
    comptesCompares: number;
    ecarts: number;
    totalEcart: number;
    par: string | null;
    le: string;
  } | null;
}

export interface TableauSage {
  exercice: PeriodeEtat['exercice'];
  format: FormatSage;
  journaux: { code: string; intitule: string; type: string }[];
  exports: ExportSageResume[];
  mois: MoisComparaisonSage[];
  concordantsDeSuite: number;
}

export interface ComparaisonSage {
  id: string;
  exercice: { id: string; code: string };
  mois: string;
  au: string;
  nomFichier: string;
  comptesCompares: number;
  concordante: boolean;
  totalEcart: number;
  ecarts: { compte: string; intitule: string | null; erp: number; sage: number; ecart: number }[];
  rejets: { ligne: number; valeur: string; raison: string }[];
  totaux: { erp: number; sage: number };
  longueurFixe: number | null;
  lignesLues: number;
  par: string | null;
  le: string;
}

// ---------------------------------------------------------------- immobilisations et amortissements

export type StatutImmobilisation = 'en_service' | 'cedee' | 'rebut';

export interface ImmobilisationResume {
  id: string;
  numero: number;
  /** « IMM-0001 ». */
  code: string;
  designation: string;
  compteNumero: string;
  compteAmortissementNumero: string | null;
  compteDotationNumero: string | null;
  section: { id: string; code: string; intitule: string } | null;
  materiel: { id: string; numero: number; designation: string; statut: string } | null;
  parent: { id: string; numero: number; designation: string; code: string } | null;
  dateAcquisition: string;
  dateMiseEnService: string;
  /** « AAAA-MM » : le premier mois dont la dotation se passe ici. */
  comptabiliseDepuis: string;
  valeurOrigine: number;
  valeurResiduelle: number;
  dureeMois: number | null;
  dotationMensuelle: number;
  finPlan: string | null;
  fournisseur: string | null;
  reference: string | null;
  notes: string | null;
  statut: StatutImmobilisation;
  /** Les amortissements dans les comptes : la reprise et les dotations passées. */
  amortissements: number;
  amortissementsPlan: number;
  vnc: number;
  moisEnRetard: number;
  /** Des dotations passées (ou sortie) : comptes, valeur, durée et dates ne se modifient plus. */
  verrouillee: boolean;
  composants: number;
  sortie: {
    date: string;
    prix: number | null;
    motif: string | null;
    piece: { id: string; numero: string };
  } | null;
}

export interface JournalOd {
  id: string;
  code: string;
  intitule: string;
}

export interface ListeImmobilisations {
  au: string;
  immobilisations: ImmobilisationResume[];
  totaux: { valeurOrigine: number; amortissements: number; vnc: number };
  journaux: JournalOd[];
}

export interface CompteSimple {
  numero: string;
  intitule: string;
  statut: StatutCompte;
}

export interface PropositionsImmobilisation {
  amortissement: CompteSimple | null;
  dotation: CompteSimple | null;
  valeurSortie: CompteSimple | null;
  produitCession: CompteSimple | null;
  creanceCession: CompteSimple | null;
}

export type DetailImmobilisation = Omit<ImmobilisationResume, 'composants'> & {
  plan: {
    mois: string;
    dotation: number;
    cumul: number;
    vnc: number;
    /** avant : dans les comptes depuis la reprise ; passee : avec sa pièce ; a_passer. */
    etat: 'avant' | 'passee' | 'a_passer';
    piece: { id: string; numero: string } | null;
  }[];
  parAnnee: { annee: string; mois: number; dotation: number; cumul: number; vnc: number }[];
  composants: ImmobilisationResume[];
  journaux: JournalOd[];
  propositions: PropositionsImmobilisation;
};

export interface SaisieImmobilisation {
  designation: string;
  compteNumero: string;
  compteAmortissementNumero: string | null;
  compteDotationNumero: string | null;
  sectionCode: string | null;
  materielId: string | null;
  parentId: string | null;
  dateAcquisition: string;
  dateMiseEnService: string;
  valeurOrigine: number;
  valeurResiduelle: number;
  dureeMois: number | null;
  comptabiliseDepuis: string;
  fournisseur: string | null;
  reference: string | null;
  notes: string | null;
}

export interface MaterielImmobilisable {
  id: string;
  numero: number;
  designation: string;
  categorie: string;
  dateAchat: string | null;
  prixAchat: number | null;
  fournisseur: string | null;
}

export interface PrevisionDotations {
  jusqua: string;
  libelleMois: string;
  exercice: string | null;
  lignes: {
    id: string;
    numero: string;
    designation: string;
    mois: string[];
    montant: number;
    /** Des mois d'un exercice antérieur à passer d'abord. */
    avantExercice: string[];
  }[];
  total: number;
  bloquees: number;
}

// ---------------------------------------------------------------- lettrage et suivi des tiers

export interface CompteLettrable {
  numero: string;
  intitule: string;
  collectif: boolean;
}

export interface TiersALettrer {
  code: string;
  intitule: string;
  type: TypeTiers;
  lignesOuvertes: number;
  /** Débit moins crédit des lignes non lettrées (ou d'un lettrage partiel), en francs. */
  nonLettre: number;
}

export interface LettrageLigne {
  id: string;
  /** « A », « B »… ; en minuscules pour un lettrage partiel. */
  code: string;
  complet: boolean;
}

export interface LigneALettrer {
  id: string;
  date: string;
  echeance: string | null;
  pieceId: string;
  piece: string | null;
  reference: string | null;
  libelle: string;
  debit: number;
  credit: number;
  lettrage: LettrageLigne | null;
}

export interface ListeLettrage {
  compte: CompteLettrable & { lettrable: boolean };
  tiers: { code: string; intitule: string } | null;
  lignes: LigneALettrer[];
  totaux: { debit: number; credit: number; solde: number; nonLettre: number };
}

export type TrancheAge = 'a_echoir' | 'j0_30' | 'j31_60' | 'j61_90' | 'plus_90';

export interface RelancesTiers {
  envoyees: number;
  aEnvoyer: number;
  derniere: string | null;
}

export interface LigneBalanceAgee {
  tiers: { code: string; intitule: string; type: TypeTiers };
  compteNumero: string;
  solde: number;
  tranches: Record<TrancheAge, number>;
  relances: RelancesTiers | null;
}

export interface BalanceAgee {
  au: string;
  tranches: { cle: TrancheAge; libelle: string }[];
  lignes: LigneBalanceAgee[];
  totaux: Record<TrancheAge | 'solde', number>;
}

export interface ResultatLot {
  validees: { id: string; numero: string }[];
  refusees: { id: string; message: string }[];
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

  /** La clôture d'un mois : ses contrôles et la liste des mois ; sans mois, le prochain à clôturer. */
  clotureMois(periodeId?: string | null): Observable<SituationClotureMois> {
    return this.http.get<SituationClotureMois>(`${this.baseUrl}/cloture-mois`, {
      params: periodeId ? { periodeId } : {},
    });
  }

  /** La clôture d'un exercice : contrôles, résultat, régularisations ; sans exercice, le plus ancien encore ouvert. */
  clotureExercice(exerciceId?: string | null): Observable<SituationClotureExercice> {
    return this.http.get<SituationClotureExercice>(`${this.baseUrl}/cloture-exercice`, {
      params: exerciceId ? { exerciceId } : {},
    });
  }

  creerRegularisation(dto: SaisieRegularisation): Observable<{ id: string }> {
    return this.http.post<{ id: string }>(`${this.baseUrl}/cloture-exercice/regularisations`, dto);
  }

  cloturerExercice(
    id: string,
  ): Observable<{ resultat: number; aNouveaux: RefPieceCloture | null; extournes: number; message: string }> {
    return this.http.post<{
      resultat: number;
      aNouveaux: RefPieceCloture | null;
      extournes: number;
      message: string;
    }>(`${this.baseUrl}/exercices/${id}/cloturer`, {});
  }

  affecterResultat(id: string, dto: SaisieAffectation): Observable<RefPieceCloture> {
    return this.http.post<RefPieceCloture>(`${this.baseUrl}/exercices/${id}/affectation`, dto);
  }

  // ---------------------------------------------------------------- analytique et tableau de bord

  analytique(exerciceId: string, du?: string | null, au?: string | null): Observable<Analytique> {
    const params: Record<string, string> = { exerciceId };
    if (du) params['du'] = du;
    if (au) params['au'] = au;
    return this.http.get<Analytique>(`${this.baseUrl}/analytique`, { params });
  }

  tableauDeBord(exerciceId?: string | null): Observable<TableauDeBordComptable> {
    return this.http.get<TableauDeBordComptable>(`${this.baseUrl}/tableau-de-bord`, {
      params: exerciceId ? { exerciceId } : {},
    });
  }

  // ---------------------------------------------------------------- états financiers

  etatsFinanciers(exerciceId: string, au?: string | null): Observable<EtatsFinanciers> {
    return this.http.get<EtatsFinanciers>(`${this.baseUrl}/etats-financiers`, {
      params: au ? { exerciceId, au } : { exerciceId },
    });
  }

  exporterEtatsFinanciers(exerciceId: string, au?: string | null): Observable<Blob> {
    return this.http.get(`${this.baseUrl}/etats-financiers/export`, {
      params: au ? { exerciceId, au } : { exerciceId },
      responseType: 'blob',
    });
  }

  // ---------------------------------------------------------------- échanges avec Sage

  tableauSage(exerciceId?: string | null): Observable<TableauSage> {
    return this.http.get<TableauSage>(`${this.baseUrl}/sage`, {
      params: exerciceId ? { exerciceId } : {},
    });
  }

  formatSage(): Observable<FormatSageLu> {
    return this.http.get<FormatSageLu>(`${this.baseUrl}/sage/format`);
  }

  enregistrerFormatSage(format: FormatSage): Observable<FormatSageLu> {
    return this.http.put<FormatSageLu>(`${this.baseUrl}/sage/format`, format);
  }

  exporterEcrituresSage(f: {
    exerciceId: string;
    du: string;
    au: string;
    journaux: string[];
    aNouveaux: boolean;
  }): Observable<Blob> {
    const params: Record<string, string> = { exerciceId: f.exerciceId, du: f.du, au: f.au };
    if (f.journaux.length) params['journaux'] = f.journaux.join(',');
    if (f.aNouveaux) params['aNouveaux'] = 'true';
    return this.http.get(`${this.baseUrl}/sage/ecritures/export`, {
      params,
      responseType: 'blob',
    });
  }

  exporterBalanceSage(exerciceId: string, au: string): Observable<Blob> {
    return this.http.get(`${this.baseUrl}/sage/balance/export`, {
      params: { exerciceId, au },
      responseType: 'blob',
    });
  }

  comparerBalanceSage(exerciceId: string, mois: string, fichier: File): Observable<ComparaisonSage> {
    const corps = new FormData();
    corps.append('file', fichier);
    corps.append('exerciceId', exerciceId);
    corps.append('mois', mois);
    return this.http.post<ComparaisonSage>(`${this.baseUrl}/sage/comparaisons`, corps);
  }

  comparaisonSage(id: string): Observable<ComparaisonSage> {
    return this.http.get<ComparaisonSage>(`${this.baseUrl}/sage/comparaisons/${id}`);
  }

  archiverEtatsFinanciers(exerciceId: string): Observable<EtatsFinanciers> {
    return this.http.post<EtatsFinanciers>(
      `${this.baseUrl}/exercices/${exerciceId}/etats-financiers/archiver`,
      {},
    );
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

  /** Ce que le paramétrage par défaut de MTM ferait, sans rien changer. */
  parametrageMtm(): Observable<ParametrageMtm> {
    return this.http.get<ParametrageMtm>(`${this.baseUrl}/parametrage-mtm`);
  }

  /** Applique le paramétrage par défaut de MTM : ne remplit que ce qui est vide. */
  appliquerParametrageMtm(): Observable<ParametrageMtm> {
    return this.http.post<ParametrageMtm>(`${this.baseUrl}/parametrage-mtm`, {});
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

  rattacherCollectif(type: TypeTiers, compteNumero: string): Observable<Rattachements> {
    return this.http.post<Rattachements>(`${this.baseUrl}/rattachements/collectifs/${type}`, {
      compteNumero,
    });
  }

  // ---------------------------------------------------------------- plan tiers

  tiers(filtre: {
    type?: TypeTiers | null;
    q?: string;
    sommeil?: boolean;
    page?: number;
    taille?: number;
  }): Observable<PageTiers> {
    let params = new HttpParams();
    if (filtre.type) params = params.set('type', filtre.type);
    if (filtre.q) params = params.set('q', filtre.q);
    if (filtre.sommeil) params = params.set('sommeil', 'true');
    if (filtre.page) params = params.set('page', filtre.page);
    if (filtre.taille) params = params.set('taille', filtre.taille);
    return this.http.get<PageTiers>(`${this.baseUrl}/tiers`, { params });
  }

  compteTiers(code: string): Observable<CompteTiersDetail> {
    return this.http.get<CompteTiersDetail>(`${this.baseUrl}/tiers/${encodeURIComponent(code)}`);
  }

  modifierTiers(code: string, reglages: ReglagesTiers): Observable<CompteTiersDetail> {
    return this.http.patch<CompteTiersDetail>(
      `${this.baseUrl}/tiers/${encodeURIComponent(code)}`,
      reglages,
    );
  }

  synchroniserTiers(): Observable<{
    crees: Record<TypeTiers, number>;
    total: number;
    renommes: number;
  }> {
    return this.http.post<{ crees: Record<TypeTiers, number>; total: number; renommes: number }>(
      `${this.baseUrl}/tiers/synchroniser`,
      {},
    );
  }

  creerFournisseur(fournisseur: FournisseurSaisi & { nom: string }): Observable<CompteTiersDetail> {
    return this.http.post<CompteTiersDetail>(`${this.baseUrl}/tiers/fournisseurs`, fournisseur);
  }

  modifierFournisseur(code: string, fournisseur: FournisseurSaisi): Observable<CompteTiersDetail> {
    return this.http.patch<CompteTiersDetail>(
      `${this.baseUrl}/tiers/${encodeURIComponent(code)}/fournisseur`,
      fournisseur,
    );
  }

  // ---------------------------------------------------------------- pièces

  pieces(filtre: {
    statut?: StatutPiece | null;
    journalId?: string | null;
    q?: string;
    page?: number;
    taille?: number;
  }): Observable<PagePieces> {
    let params = new HttpParams();
    if (filtre.statut) params = params.set('statut', filtre.statut);
    if (filtre.journalId) params = params.set('journalId', filtre.journalId);
    if (filtre.q) params = params.set('q', filtre.q);
    if (filtre.page) params = params.set('page', filtre.page);
    if (filtre.taille) params = params.set('taille', filtre.taille);
    return this.http.get<PagePieces>(`${this.baseUrl}/pieces`, { params });
  }

  piece(id: string): Observable<PieceComptable> {
    return this.http.get<PieceComptable>(`${this.baseUrl}/pieces/${id}`);
  }

  creerPiece(piece: PieceSaisie): Observable<PieceComptable> {
    return this.http.post<PieceComptable>(`${this.baseUrl}/pieces`, piece);
  }

  modifierPiece(id: string, piece: PieceSaisie): Observable<PieceComptable> {
    return this.http.put<PieceComptable>(`${this.baseUrl}/pieces/${id}`, piece);
  }

  supprimerPiece(id: string): Observable<{ supprimee: boolean }> {
    return this.http.delete<{ supprimee: boolean }>(`${this.baseUrl}/pieces/${id}`);
  }

  validerPiece(id: string): Observable<PieceComptable> {
    return this.http.post<PieceComptable>(`${this.baseUrl}/pieces/${id}/valider`, {});
  }

  contrePasser(id: string, date: string, motif: string): Observable<PieceComptable> {
    return this.http.post<PieceComptable>(`${this.baseUrl}/pieces/${id}/contre-passer`, {
      date,
      motif,
    });
  }

  joindreJustificatif(id: string, fichier: File): Observable<PieceComptable> {
    const corps = new FormData();
    corps.append('file', fichier);
    return this.http.post<PieceComptable>(`${this.baseUrl}/pieces/${id}/justificatif`, corps);
  }

  modelesSaisie(): Observable<ModeleSaisie[]> {
    return this.http.get<ModeleSaisie[]>(`${this.baseUrl}/modeles-saisie`);
  }

  creerModele(modele: {
    intitule: string;
    journalId: string | null;
    libelle: string | null;
    lignes: Omit<LigneModele, 'montant'>[];
  }): Observable<ModeleSaisie> {
    return this.http.post<ModeleSaisie>(`${this.baseUrl}/modeles-saisie`, modele);
  }

  supprimerModele(id: string): Observable<{ supprime: boolean }> {
    return this.http.delete<{ supprime: boolean }>(`${this.baseUrl}/modeles-saisie/${id}`);
  }
  // ---------------------------------------------------------------- états

  balance(filtre: FiltreEtat): Observable<BalanceEtat> {
    return this.http.get<BalanceEtat>(`${this.baseUrl}/etats/balance`, { params: paramsEtat(filtre) });
  }

  grandLivre(filtre: FiltreEtat): Observable<GrandLivreEtat> {
    return this.http.get<GrandLivreEtat>(`${this.baseUrl}/etats/grand-livre`, {
      params: paramsEtat(filtre),
    });
  }

  etatJournaux(filtre: FiltreEtat): Observable<JournauxEtat> {
    return this.http.get<JournauxEtat>(`${this.baseUrl}/etats/journaux`, { params: paramsEtat(filtre) });
  }

  exporterEtat(etat: EtatComptable, filtre: FiltreEtat, format: 'pdf' | 'xlsx'): Observable<Blob> {
    return this.http.get(`${this.baseUrl}/etats/${etat}/export`, {
      params: paramsEtat(filtre).set('format', format),
      responseType: 'blob',
    });
  }

  // ---------------------------------------------------------------- comptabilisation

  aComptabiliser(): Observable<TableauComptabilisation> {
    return this.http.get<TableauComptabilisation>(`${this.baseUrl}/a-comptabiliser`);
  }

  traiterEvenements(): Observable<{ comptabilises: number; erreurs: number }> {
    return this.http.post<{ comptabilises: number; erreurs: number }>(
      `${this.baseUrl}/a-comptabiliser/traiter`,
      {},
    );
  }

  retraiterEvenement(id: string): Observable<EvenementComptable> {
    return this.http.post<EvenementComptable>(`${this.baseUrl}/evenements/${id}/retraiter`, {});
  }

  ignorerEvenement(id: string, motif: string): Observable<EvenementComptable> {
    return this.http.post<EvenementComptable>(`${this.baseUrl}/evenements/${id}/ignorer`, { motif });
  }

  validerLot(ids: string[]): Observable<ResultatLot> {
    return this.http.post<ResultatLot>(`${this.baseUrl}/pieces/valider-lot`, { ids });
  }

  reglesComptabilisation(): Observable<RegleComptabilisation[]> {
    return this.http.get<RegleComptabilisation[]>(`${this.baseUrl}/regles-comptabilisation`);
  }

  modifierRegle(
    code: string,
    regle: {
      journalId: string | null;
      compteNumero: string | null;
      tiersCode: string | null;
      sectionCode: string | null;
      taxeCode?: string | null;
      depuis?: string | null;
    },
  ): Observable<RegleComptabilisation> {
    return this.http.put<RegleComptabilisation>(`${this.baseUrl}/regles-comptabilisation/${code}`, regle);
  }

  // ---------------------------------------------------------------- rapprochement bancaire

  comptesRapprochement(): Observable<CompteRapprochement[]> {
    return this.http.get<CompteRapprochement[]>(`${this.baseUrl}/rapprochement/comptes`);
  }

  etatRapprochement(compteId: string, au: string): Observable<EtatRapprochement> {
    return this.http.get<EtatRapprochement>(`${this.baseUrl}/rapprochement/${compteId}`, {
      params: new HttpParams().set('au', au),
    });
  }

  pointageAutomatique(compteId: string, au: string): Observable<{ pointees: number }> {
    return this.http.post<{ pointees: number }>(`${this.baseUrl}/rapprochement/${compteId}/automatique`, { au });
  }

  pointer(releveLigneId: string, ligneId: string): Observable<{ pointee: boolean }> {
    return this.http.post<{ pointee: boolean }>(`${this.baseUrl}/rapprochement/pointages`, {
      releveLigneId,
      ligneId,
    });
  }

  depointer(releveLigneId: string): Observable<{ depointee: boolean }> {
    return this.http.delete<{ depointee: boolean }>(`${this.baseUrl}/rapprochement/pointages/${releveLigneId}`);
  }

  comptabiliserReleve(
    releveLigneId: string,
    corps: { compteNumero: string; sectionCode?: string | null; tiersCode?: string | null; libelle?: string | null },
  ): Observable<{ pieceId: string; numero: string }> {
    return this.http.post<{ pieceId: string; numero: string }>(
      `${this.baseUrl}/rapprochement/releve/${releveLigneId}/comptabiliser`,
      corps,
    );
  }

  enregistrerEtatRapprochement(
    compteId: string,
    au: string,
    soldeReleve: number,
  ): Observable<EtatRapprochementConserve> {
    return this.http.post<EtatRapprochementConserve>(`${this.baseUrl}/rapprochement/${compteId}/etats`, {
      au,
      soldeReleve,
    });
  }

  pdfEtatRapprochement(id: string): Observable<Blob> {
    return this.http.get(`${this.baseUrl}/rapprochement/etats/${id}/pdf`, { responseType: 'blob' });
  }

  // ---------------------------------------------------------------- TVA et retenues à la source

  etatTva(mois: string): Observable<EtatTva> {
    return this.http.get<EtatTva>(`${this.baseUrl}/tva`, { params: { mois } });
  }

  liquiderTva(dto: {
    mois: string;
    journalId: string;
    compteDue: string;
    compteCredit: string;
    date?: string;
  }): Observable<{ pieceId: string; numero: string; tvaDue: number; creditAReporter: number }> {
    return this.http.post<{
      pieceId: string;
      numero: string;
      tvaDue: number;
      creditAReporter: number;
    }>(`${this.baseUrl}/tva/liquidation`, dto);
  }

  exportTva(mois: string, format: 'pdf' | 'excel'): Observable<Blob> {
    return this.http.get(`${this.baseUrl}/tva/${format}`, { params: { mois }, responseType: 'blob' });
  }

  // ---------------------------------------------------------------- immobilisations et amortissements

  immobilisations(au?: string): Observable<ListeImmobilisations> {
    return this.http.get<ListeImmobilisations>(`${this.baseUrl}/immobilisations`, {
      params: au ? { au } : {},
    });
  }

  immobilisation(id: string): Observable<DetailImmobilisation> {
    return this.http.get<DetailImmobilisation>(`${this.baseUrl}/immobilisations/${id}`);
  }

  propositionsImmobilisation(compte: string): Observable<PropositionsImmobilisation> {
    return this.http.get<PropositionsImmobilisation>(`${this.baseUrl}/immobilisations/propositions`, {
      params: { compte },
    });
  }

  materielsImmobilisables(q = ''): Observable<MaterielImmobilisable[]> {
    return this.http.get<MaterielImmobilisable[]>(`${this.baseUrl}/immobilisations/materiels`, {
      params: q ? { q } : {},
    });
  }

  creerImmobilisation(dto: SaisieImmobilisation): Observable<DetailImmobilisation> {
    return this.http.post<DetailImmobilisation>(`${this.baseUrl}/immobilisations`, dto);
  }

  modifierImmobilisation(id: string, dto: SaisieImmobilisation): Observable<DetailImmobilisation> {
    return this.http.put<DetailImmobilisation>(`${this.baseUrl}/immobilisations/${id}`, dto);
  }

  supprimerImmobilisation(id: string): Observable<{ supprimee: boolean }> {
    return this.http.delete<{ supprimee: boolean }>(`${this.baseUrl}/immobilisations/${id}`);
  }

  previsionDotations(jusqua: string): Observable<PrevisionDotations> {
    return this.http.get<PrevisionDotations>(`${this.baseUrl}/immobilisations/dotations`, {
      params: { jusqua },
    });
  }

  passerDotations(
    jusqua: string,
    journalId: string,
  ): Observable<{ pieceId: string; numero: string; fiches: number; total: number }> {
    return this.http.post<{ pieceId: string; numero: string; fiches: number; total: number }>(
      `${this.baseUrl}/immobilisations/dotations`,
      { jusqua, journalId },
    );
  }

  sortirImmobilisation(
    id: string,
    dto: {
      type: 'cession' | 'rebut';
      date: string;
      prix?: number;
      compteContrepartie?: string | null;
      journalId: string;
      motif: string;
    },
  ): Observable<{ pieceId: string; numero: string; vnc: number; materielASortir: number | null }> {
    return this.http.post<{
      pieceId: string;
      numero: string;
      vnc: number;
      materielASortir: number | null;
    }>(`${this.baseUrl}/immobilisations/${id}/sortie`, dto);
  }

  pdfTableauAmortissement(id: string): Observable<Blob> {
    return this.http.get(`${this.baseUrl}/immobilisations/${id}/pdf`, { responseType: 'blob' });
  }

  pdfEtatImmobilisations(au: string): Observable<Blob> {
    return this.http.get(`${this.baseUrl}/immobilisations/etat/pdf`, {
      params: { au },
      responseType: 'blob',
    });
  }

  // ---------------------------------------------------------------- lettrage et suivi des tiers

  comptesLettrables(): Observable<CompteLettrable[]> {
    return this.http.get<CompteLettrable[]>(`${this.baseUrl}/lettrage/comptes`);
  }

  tiersALettrer(compte: string): Observable<TiersALettrer[]> {
    return this.http.get<TiersALettrer[]>(
      `${this.baseUrl}/lettrage/comptes/${encodeURIComponent(compte)}/tiers`,
    );
  }

  lignesALettrer(filtre: { compte: string; tiers?: string | null; nonLettrees?: boolean }): Observable<ListeLettrage> {
    let params = new HttpParams().set('compte', filtre.compte);
    if (filtre.tiers) params = params.set('tiers', filtre.tiers);
    if (filtre.nonLettrees) params = params.set('nonLettrees', 'true');
    return this.http.get<ListeLettrage>(`${this.baseUrl}/lettrage`, { params });
  }

  lettrer(ligneIds: string[]): Observable<LettrageLigne & { compteNumero: string }> {
    return this.http.post<LettrageLigne & { compteNumero: string }>(`${this.baseUrl}/lettrage`, { ligneIds });
  }

  lettrageAutomatique(cible: {
    compteNumero?: string | null;
    tiersCode?: string | null;
  }): Observable<{ lettrages: number; lignes: number }> {
    return this.http.post<{ lettrages: number; lignes: number }>(`${this.baseUrl}/lettrage/automatique`, {
      ...(cible.compteNumero ? { compteNumero: cible.compteNumero } : {}),
      ...(cible.tiersCode ? { tiersCode: cible.tiersCode } : {}),
    });
  }

  delettrer(id: string): Observable<{ delettre: boolean; lignes: number }> {
    return this.http.delete<{ delettre: boolean; lignes: number }>(`${this.baseUrl}/lettrage/${id}`);
  }

  balanceAgee(filtre: { au?: string | null; type?: TypeTiers | null; compte?: string | null }): Observable<BalanceAgee> {
    let params = new HttpParams();
    for (const [cle, valeur] of Object.entries(filtre)) if (valeur) params = params.set(cle, valeur);
    return this.http.get<BalanceAgee>(`${this.baseUrl}/balance-agee`, { params });
  }

  /** Le relevé du compte d'un tiers en PDF ; pour un propriétaire, son compte rendu de gestion. */
  releveTiers(code: string, filtre: FiltreEtat = {}): Observable<Blob> {
    return this.http.get(`${this.baseUrl}/tiers/${encodeURIComponent(code)}/releve`, {
      params: paramsEtat(filtre),
      responseType: 'blob',
    });
  }

  // ---------------------------------------------------------------- reprise à la date de bascule

  etatReprise(): Observable<EtatReprise> {
    return this.http.get<EtatReprise>(`${this.baseUrl}/reprise`);
  }

  chargerBalance(fichier: File, options: { date: string; appliquer: boolean }): Observable<RapportBalance> {
    const corps = new FormData();
    corps.append('file', fichier);
    corps.append('date', options.date);
    corps.append('appliquer', String(options.appliquer));
    return this.http.post<RapportBalance>(`${this.baseUrl}/reprise/balance`, corps);
  }

  reprendreMois(mois: string): Observable<ResultatMoisReprise> {
    return this.http.post<ResultatMoisReprise>(`${this.baseUrl}/reprise/mois/${mois}`, {});
  }
}

/** Les filtres d'un état en paramètres d'URL : les vides ne partent pas. */
function paramsEtat(filtre: FiltreEtat): HttpParams {
  let params = new HttpParams();
  for (const [cle, valeur] of Object.entries(filtre)) {
    if (valeur === null || valeur === undefined || valeur === '' || valeur === false) continue;
    params = params.set(cle, String(valeur));
  }
  return params;
}
