import type { Page } from './page';
import type { PieceIdentite } from './piece-identite';
/** Modèles de la gestion locative (J2.1, section 15 du cahier des charges). */

export interface LocatifPersonne {
  id: string;
  firstName: string | null;
  lastName: string | null;
}

export interface BienProprietaire {
  id: string;
  firstName: string;
  lastName: string;
}

export interface BailLocataireResume {
  id: string;
  firstName: string | null;
  lastName: string | null;
  phone?: string | null;
}

/** Bail actif résumé, tel qu'affiché dans la liste des biens. */
export interface BailResume {
  id: string;
  referenceInterne: string | null;
  statut: string;
  /** a_jour | retard | impaye_prolonge : la colonne « Paiement » de la liste. */
  situationPaiement: string;
  dateDebut: string;
  loyerMensuel: number | string;
  locataire: BailLocataireResume;
}

export interface BienListItem {
  id: string;
  referenceInterne: string;
  type: string;
  adresse: string;
  commune: string | null;
  region: string | null;
  superficie: number | string | null;
  /** Commission de gestion de MTM en % (vide : taux par défaut). */
  tauxGestion: number | string | null;
  statut: string;
  notes: string | null;
  proprietaire: BienProprietaire;
  /** Propriété (villa, immeuble, résidence) dont le bien est un logement, avec son repère (A1, 2e étage…). */
  immeuble?: { id: string; nom: string; referenceInterne: string } | null;
  numeroLot?: string | null;
  responsable: LocatifPersonne | null;
  baux: BailResume[];
  /** Annonce visible sur le site public (tant que le bien est disponible). */
  publie: boolean;
  misEnAvant: boolean;
  /** longue_duree (bail au mois) ou courte_duree (séjours). */
  modeLocation: string;
  /** Nombre de photos et vidéos d'annonce. */
  _count?: { medias: number };
  createdAt: string;
  updatedAt: string;
}

/** Photo ou vidéo d'annonce d'un bien en location. */
export interface BienMedia {
  id: string;
  type: 'photo' | 'video';
  title: string | null;
  sortOrder: number;
  secureUrl: string;
}

/** Champs d'annonce d'un bien : ce qui le décrit pour un visiteur du site. */
export interface BienAnnonce {
  titre: string | null;
  description: string | null;
  loyerMensuel: number | string | null;
  charges: number | string | null;
  moisCaution: number | null;
  nombrePieces: number | null;
  nombreChambres: number | null;
  nombreSallesEau: number | null;
  meuble: boolean;
  equipements: string[];
  latitude: number | string | null;
  longitude: number | string | null;
  disponibleLe: string | null;
  publieLe: string | null;
  // --- Courte durée ---
  prixNuit: number | string | null;
  cautionSejour: number | string | null;
  fraisMenage: number | string | null;
  nuitsMinimum: number;
  capaciteVoyageurs: number | null;
  heureArrivee: string | null;
  heureDepart: string | null;
}

export interface BienDetail extends BienListItem, BienAnnonce {
  createdBy: LocatifPersonne | null;
  medias: BienMedia[];
}

/** Ce que le formulaire d'annonce peut modifier (la publication passe par ses propres boutons). */
export interface AnnoncePayload {
  titre?: string;
  description?: string;
  loyerMensuel?: number;
  charges?: number;
  moisCaution?: number;
  nombrePieces?: number;
  nombreChambres?: number;
  nombreSallesEau?: number;
  meuble?: boolean;
  equipements?: string[];
  latitude?: number;
  longitude?: number;
  disponibleLe?: string;
  modeLocation?: string;
  prixNuit?: number;
  cautionSejour?: number;
  fraisMenage?: number;
  nuitsMinimum?: number;
  capaciteVoyageurs?: number;
  heureArrivee?: string;
  heureDepart?: string;
  publie?: boolean;
  misEnAvant?: boolean;
}

export interface EcheanceLoyer {
  id: string;
  periode: string;
  dateEcheance: string;
  montantPrevu: number | string;
  montantPaye: number | string;
  statut: string;
}

export interface PaiementLoyer {
  id: string;
  type: string;
  montant: number | string;
  datePaiement: string;
  modePaiement: string;
  reference: string | null;
  notes: string | null;
  /** en_attente | valide | rejete : le contrôle des encaissements (section 24). */
  statut: string;
  recordedBy: LocatifPersonne | null;
  validatedBy: LocatifPersonne | null;
  validatedAt: string | null;
  echeance: { id: string; periode: string } | null;
}

/** Solde d'un bail, recalculé côté API (section 15). */
export interface SoldeBail {
  loyersDus: number;
  loyersEncaisses: number;
  solde: number;
  echeancesImpayees: number;
  joursRetardMax: number;
  encaissementsEnAttente: number;
}

/** Une ligne de l'historique de caution (section 15). */
export interface MouvementCaution {
  id: string;
  type: string;
  montant: number | string;
  date: string;
  justification: string | null;
  recordedBy?: LocatifPersonne | null;
}

export interface EtatCaution {
  montantInitial: number;
  verse: number;
  retenu: number;
  rembourse: number;
  disponible: number;
  statut: string;
}

export interface CautionBail {
  etat: EtatCaution;
  mouvements: MouvementCaution[];
}

/** Calcul de régularisation de sortie proposé par l'API (section 15). */
export interface Regularisation extends SoldeBail {
  avanceReportee: number;
  caution: EtatCaution;
  resteDu: number;
  retenueCautionProposee: number;
  cautionARembourserProposee: number;
  montantPropose: number;
}

/** Relance de loyer issue du calendrier paramétré (section 15). */
export interface RelanceLoyer {
  id: string;
  modeleCode: string;
  joursRetard: number;
  canal: string;
  destinataire: string | null;
  objet: string;
  message: string;
  statut: string;
  envoyeeLe: string | null;
  createdAt: string;
  envoyeeBy?: LocatifPersonne | null;
  echeance: {
    id: string;
    periode: string;
    dateEcheance?: string;
    montantPrevu?: number | string;
    montantPaye?: number | string;
    statut?: string;
  } | null;
  bailLocatif?: {
    id: string;
    referenceInterne: string | null;
    situationPaiement: string;
    locataire: { id: string; firstName: string | null; lastName: string | null; email: string | null };
    bienLocatif: { id: string; referenceInterne: string; adresse: string };
  };
}

export interface IncidentLocatif {
  id: string;
  /** incident | demande (sections 4 et 15). */
  nature: string;
  type: string;
  description: string;
  statut: string;
  resolutionNotes: string | null;
  reportedBy: LocatifPersonne | null;
  createdAt: string;
  resolvedAt: string | null;
}

export interface DocumentLocatif {
  id: string;
  type: string;
  title: string | null;
  isGenerated: boolean;
  /** Deux visibilités distinctes : le locataire et le propriétaire n'ont pas les mêmes pièces. */
  visibleLocataire: boolean;
  visibleProprietaire: boolean;
  version: number;
  createdAt: string;
  createdBy: LocatifPersonne | null;
  secureUrl: string;
  /** Pièce déposée par le locataire depuis son espace (attestation d'assurance) : MTM la contrôle. */
  deposeParLocataire?: boolean;
  /** en_attente | valide | rejete ; absent pour un document qui n'est pas soumis à contrôle. */
  controleStatut?: 'en_attente' | 'valide' | 'rejete' | null;
  dateExpiration?: string | null;
  motifRejet?: string | null;
}

export interface ControleDocumentPayload {
  decision: 'valide' | 'rejete';
  motif?: string;
}

export interface Locataire extends PieceIdentite {
  /** Compte d'espace client (« Ma location »), s'il est ouvert. */
  clientUser?: { id: string; createdAt: string; lastLoginAt: string | null } | null;
  id: string;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  notes?: string | null;
  createdAt?: string;
  updatedAt?: string;
  _count?: { baux: number };
  /** Bail en cours, s'il y en a un : le bien occupé et l'état de ses loyers. */
  baux?: {
    id: string;
    referenceInterne: string | null;
    statut: string;
    situationPaiement: string;
    bienLocatif: {
      id: string;
      referenceInterne: string;
      adresse: string;
      commune: string | null;
    };
  }[];
}

/** Bail vu depuis la fiche locataire : le bien loué, tous baux confondus. */
export interface LocataireBail {
  id: string;
  referenceInterne: string | null;
  statut: string;
  dateDebut: string;
  dateFin: string | null;
  dateSortieReelle: string | null;
  loyerMensuel: number | string;
  bienLocatif: {
    id: string;
    referenceInterne: string;
    adresse: string;
    commune: string | null;
  };
}

export interface BailDetail {
  id: string;
  referenceInterne: string | null;
  bienLocatifId: string;
  locataire: Locataire;
  loyerMensuel: number | string;
  charges: number | string | null;
  jourEcheance: number;
  /** a_jour | retard | impaye_prolonge, recalculé (cas « impayé prolongé »). */
  situationPaiement: string;
  dateDebut: string;
  dateFin: string | null;
  cautionMontant: number | string | null;
  cautionDate: string | null;
  cautionStatut: string;
  cautionRetenue: number | string | null;
  cautionJustification: string | null;
  cautionRembourseeLe: string | null;
  cautionRembourseeMontant: number | string | null;
  statut: string;
  preavisDonneLe: string | null;
  preavisDepartPrevu: string | null;
  etatLieuxEntree: string | null;
  etatLieuxSortie: string | null;
  dateSortieReelle: string | null;
  regularisationMontant: number | string | null;
  regularisationNotes: string | null;
  motifCloture: string | null;
  createdBy: LocatifPersonne | null;
  echeances: EcheanceLoyer[];
  incidents: IncidentLocatif[];
  mouvementsCaution?: MouvementCaution[];
}

export interface BienPage {
  items: BienListItem[];
  total: number;
  page: number;
  pageSize: number;
}

export interface BienQuery {
  search?: string;
  statut?: string;
  type?: string;
  /** « courte_duree » : seuls les biens en courte durée. */
  modeLocation?: string;
  proprietaireId?: string;
  responsableId?: string;
  immeubleId?: string;
  vue?: string;
  page?: number;
  pageSize?: number;
}

export interface ModeleRelance {
  code: string;
  libelle: string;
  joursRetard: number;
  canal: string;
  objet: string;
  message: string;
}

export interface LocatifOptions {
  typesBien: string[];
  statutsBien: string[];
  statutsBail: string[];
  situationsPaiement: string[];
  statutsCaution: string[];
  typesPaiement: string[];
  statutsPaiement: string[];
  modesPaiement: string[];
  statutsEcheance: string[];
  typesMouvementCaution: string[];
  typesIncident: string[];
  typesDemande: string[];
  statutsIncident: string[];
  typesDocument: string[];
  relanceSeuilJours: number;
  impayeProlongeJours: number;
  horizonEcheancesMois: number;
  relanceModeles: ModeleRelance[];
  modesLocation: string[];
  statutsSejour: string[];
  sourcesSejour: string[];
  typesPaiementSejour: string[];
  statutsCautionSejour: string[];
  motifsResiliation: string[];
  canauxResiliation: string[];
  statutsResiliation: string[];
  /** Préavis minimal d'un locataire qui part, en jours. */
  preavisJours: number;
}

export interface LocatifStats {
  total: number;
  loues: number;
  disponibles: number;
  sansResponsable: number;
  /** Biens concernés par au moins un loyer en retard. */
  biensEnRetard: number;
  /** Échéances effectivement en retard, tous biens confondus. */
  echeancesEnRetard: number;
  impayesProlonges: number;
  loyersEncaissesMois: number;
  encaissementsEnAttente: number;
  impayesTotal: number;
}

/**
 * Création d'un bien : la fiche (propriétaire, adresse, type) et ce qui le
 * décrit pour la location (loyer, charges, caution, pièces). La publication,
 * les photos et le texte de l'annonce se préparent ensuite sur la fiche.
 */
export interface CreateBienPayload extends Omit<AnnoncePayload, 'publie' | 'misEnAvant'> {
  proprietaireId: string;
  immeubleId?: string | null;
  numeroLot?: string | null;
  type: string;
  adresse: string;
  commune?: string;
  region?: string;
  superficie?: number;
  notes?: string;
  responsableId?: string;
  /** Commission de gestion en % ; `null` à la modification revient au taux par défaut. */
  tauxGestion?: number | null;
}

export type UpdateBienPayload = Partial<Omit<CreateBienPayload, 'proprietaireId'>> &
  AnnoncePayload & {
    proprietaireId?: string;
    statut?: string;
  };

export interface CreateBailPayload {
  locataireId: string;
  loyerMensuel: number;
  charges?: number;
  jourEcheance?: number;
  dateDebut: string;
  dateFin?: string;
  cautionMontant?: number;
  cautionDate?: string;
  /** Mode de paiement de la caution encaissée (caisse ou banque en comptabilité). */
  cautionModePaiement?: string;
  etatLieuxEntree?: string;
}

/**
 * Correction d'un bail. La caution passe par ses mouvements (section 15) :
 * seul le montant prévu au contrat se modifie ici.
 */
export interface UpdateBailPayload {
  loyerMensuel?: number;
  loyerApplicableLe?: string;
  charges?: number;
  dateFin?: string | null;
  etatLieuxEntree?: string;
  cautionMontant?: number;
}

export interface CreateMouvementCautionPayload {
  type: string;
  montant: number;
  date?: string;
  justification?: string;
  /** Versement ou remboursement : désigne la caisse ou la banque en comptabilité. */
  modePaiement?: string;
}

export interface RejetPaiementPayload {
  motif: string;
}

export interface EnvoyerRelancePayload {
  canal?: string;
  note?: string;
}

export interface GenererRelevePayload {
  periodeDebut?: string;
  periodeFin?: string;
}

export interface VisibiliteDocumentPayload {
  visibleLocataire?: boolean;
  visibleProprietaire?: boolean;
}

export interface PreavisPayload {
  preavisDonneLe: string;
  preavisDepartPrevu: string;
}

export interface SortiePayload {
  dateSortieReelle: string;
  motifCloture?: string;
  etatLieuxSortie?: string;
  regularisationMontant?: number;
  regularisationNotes?: string;
  cautionRetenue?: number;
  cautionJustification?: string;
  cautionRembourseeMontant?: number;
  /** Mode de paiement de la caution rendue (caisse ou banque en comptabilité). */
  cautionModePaiement?: string;
}

export interface ResiliationSansPreavisPayload {
  motifCloture: string;
  dateSortieReelle?: string;
}

export interface ChangerLocatairePayload {
  dateSortieReelle: string;
  motifCloture?: string;
  etatLieuxSortie?: string;
  nouveauBail: CreateBailPayload;
}

export interface CreatePaiementPayload {
  type: string;
  montant: number;
  datePaiement?: string;
  modePaiement: string;
  reference?: string;
  notes?: string;
  echeanceId?: string;
}

export interface CreateIncidentPayload {
  nature?: string;
  type: string;
  description: string;
}

export interface UpdateIncidentPayload {
  statut?: string;
  resolutionNotes?: string;
}

export interface CreateLocatairePayload {
  firstName: string;
  lastName: string;
  email?: string;
  phone?: string;
  notes?: string;
  /** Pièce d'identité facultative ; `null` à la modification pour l'effacer. */
  typePiece?: string | null;
  numeroPiece?: string | null;
  adresse?: string | null;
  dateNaissance?: string | null;
  lieuNaissance?: string | null;
  nationalite?: string | null;
  profession?: string | null;
  pieceValiditeLe?: string | null;
  urgenceNom?: string | null;
  urgenceLien?: string | null;
  urgenceTelephone?: string | null;
}

export type UpdateLocatairePayload = Partial<CreateLocatairePayload>;

// --- Propriétés (villa divisée, immeuble, résidence) et leurs logements ---

export interface SyntheseImmeuble {
  logements: number;
  loues: number;
  disponibles: number;
  horsMarche: number;
  tauxOccupation: number;
  loyerMensuelAttendu: number;
  loyerMensuelPotentiel: number;
  logementsEnRetard: number;
  impayes: number;
}

export interface ImmeubleResume {
  id: string;
  referenceInterne: string;
  nom: string;
  type: string;
  adresse: string;
  commune: string | null;
  region: string | null;
  tauxGestion: number | string | null;
  notes: string | null;
  proprietaire: { id: string; firstName: string; lastName: string; matricule: string | null };
  responsable: LocatifPersonne | null;
  synthese: SyntheseImmeuble;
}

export interface LogementImmeuble {
  id: string;
  referenceInterne: string;
  numeroLot: string | null;
  titre: string | null;
  type: string;
  statut: string;
  superficie: number | string | null;
  nombrePieces: number | null;
  nombreChambres: number | null;
  loyerMensuel: number | string | null;
  modeLocation: string;
  prixNuit: number | string | null;
  publie: boolean;
  responsable: LocatifPersonne | null;
  bail: {
    id: string;
    statut: string;
    loyerMensuel: number;
    impaye: number;
    locataire: BailLocataireResume;
  } | null;
}

/** Charge commune d'une propriété (gardien, eau des parties communes…) : à la charge du propriétaire. */
export type RepartitionCharge = 'egale' | 'surface' | 'loyer' | 'globale';

export interface ChargeImmeuble {
  id: string;
  libelle: string;
  montant: number;
  dateCharge: string;
  repartition: RepartitionCharge;
  notes: string | null;
}

export interface CreateChargeImmeublePayload {
  libelle: string;
  montant: number;
  dateCharge: string;
  repartition: RepartitionCharge;
  notes?: string;
}

/** Relevé de gestion unique d'une propriété : un document pour toute la villa, publié au propriétaire. */
export interface ReleveImmeuble {
  id: string;
  reference: string;
  periodeDebut: string;
  periodeFin: string;
  totalDu: number;
  totalEncaisse: number;
  totalCharges: number;
  net: number;
  createdAt: string;
  secureUrl: string;
}

export interface ImmeubleDetail extends Omit<ImmeubleResume, 'synthese'> {
  latitude: number | string | null;
  longitude: number | string | null;
  logements: LogementImmeuble[];
  synthese: SyntheseImmeuble;
}

export interface ImmeublePage {
  items: ImmeubleResume[];
  total: number;
  page: number;
  pageSize: number;
}

export interface LogementInitial {
  numeroLot?: string;
  titre?: string;
  type: string;
  superficie?: number;
  nombrePieces?: number;
  nombreChambres?: number;
  nombreSallesEau?: number;
  loyerMensuel?: number;
  charges?: number;
  meuble?: boolean;
}

export interface CreateImmeublePayload {
  nom: string;
  type?: string;
  proprietaireId: string;
  responsableId?: string;
  adresse: string;
  commune?: string;
  region?: string;
  tauxGestion?: number;
  notes?: string;
  logements?: LogementInitial[];
}

export type UpdateImmeublePayload = Partial<Omit<CreateImmeublePayload, 'logements'>>;

/** Une page de la file de relances, avec ce que vaut toute la file. */
export interface RelancesPage extends Page<RelanceLoyer> {
  /** Total encore dû sur les échéances relancées, toutes pages confondues. */
  montantEnJeu: number;
}
