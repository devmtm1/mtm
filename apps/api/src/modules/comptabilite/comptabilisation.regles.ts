/**
 * Règles du moteur de comptabilisation (étape 7), sans base de données : quelle règle s'applique à une opération de
 * l'ERP, et quelles lignes elle donne. Montants en centimes entiers.
 *
 * Une opération de Finances est payée comptant : une dépense passe sa charge au débit et la caisse (ou la banque) au
 * crédit ; une recette l'inverse. Un mouvement de fonds déplace l'argent d'un compte de trésorerie à un autre, ou vers
 * une personne (avance, remise) dont le compte se règle dans la règle.
 */

export const SOURCES_EVENEMENT = [
  'operation_financiere',
  'mouvement_fonds',
  'paiement_loyer',
  'appel_loyer',
  'paiement_sejour',
  'caution_bail',
  'caution_sejour',
  'reversement_loyer',
  'paiement_vente',
  'reversement_vente',
  'facture_mission',
  'paiement_mission',
  'depense_chantier',
  'paiement_chantier',
] as const;
export type SourceEvenement = (typeof SOURCES_EVENEMENT)[number];

export const STATUTS_EVENEMENT = [
  'a_traiter',
  'comptabilise',
  'erreur',
  'ignore',
] as const;
export type StatutEvenement = (typeof STATUTS_EVENEMENT)[number];

/** La clé qui interdit la double comptabilisation : une opération, une nature d'événement, une seule fois. */
export function cleEvenement(
  source: SourceEvenement,
  sourceId: string,
  type: string,
): string {
  return `${source}:${type}:${sourceId}`;
}

export interface DefinitionRegle {
  code: string;
  intitule: string;
  /** Ce que la règle doit fournir : un compte de contrepartie (l'opération ne le donne pas). */
  contrepartie: boolean;
  /** La règle porte une taxe (la TVA sur les honoraires de gestion). */
  taxe?: boolean;
  /** La règle porte une date de départ (l'appel des loyers). */
  depuis?: boolean;
  aide: string;
}

/** Les règles, dans l'ordre de l'écran. Elles naissent vides : la comptabilité y met ses comptes. */
export const REGLES: readonly DefinitionRegle[] = [
  {
    code: 'depense',
    intitule: 'Dépense',
    contrepartie: false,
    aide: 'Compte de la catégorie (rattachements) au débit, caisse ou banque au crédit. Un compte ici sert aux catégories non rattachées.',
  },
  {
    code: 'recette',
    intitule: 'Recette',
    contrepartie: false,
    aide: 'Caisse ou banque au débit, compte de la catégorie (rattachements) au crédit. Un compte ici sert aux catégories non rattachées.',
  },
  {
    code: 'depense_avance',
    intitule: 'Dépense versée en avance',
    contrepartie: true,
    aide: 'Une avance n’est pas une charge : le compte de l’avance au débit, caisse ou banque au crédit.',
  },
  {
    code: 'depense_remboursement',
    intitule: 'Dépense de remboursement',
    contrepartie: true,
    aide: 'Le compte de la personne remboursée au débit, caisse ou banque au crédit.',
  },
  {
    code: 'depense_frais_proprietaire',
    intitule: 'Frais avancés pour un propriétaire',
    contrepartie: false,
    aide: 'MTM paie une dépense pour le compte d’un propriétaire : le propriétaire (compte collectif des propriétaires) au débit, caisse ou banque au crédit. Ce n’est pas une charge de MTM : la somme est déduite de son prochain reversement.',
  },
  {
    code: 'recette_frais_proprietaire',
    intitule: 'Remboursement de frais par un propriétaire',
    contrepartie: false,
    aide: 'Le propriétaire rembourse par virement ou en espèces les frais que MTM a avancés pour lui : caisse ou banque au débit, le propriétaire (compte collectif des propriétaires) au crédit. Les frais avancés ne sont alors plus déduits de son reversement.',
  },
  {
    code: 'recette_avance',
    intitule: 'Recette reçue en avance',
    contrepartie: true,
    aide: 'Caisse ou banque au débit, le compte de l’avance reçue au crédit.',
  },
  {
    code: 'recette_remboursement',
    intitule: 'Recette de remboursement',
    contrepartie: true,
    aide: 'Caisse ou banque au débit, le compte de la personne qui rembourse au crédit.',
  },
  {
    code: 'transfert',
    intitule: 'Transfert entre comptes',
    contrepartie: false,
    aide: 'Le compte d’arrivée au débit, le compte de départ au crédit, dans le journal du compte de départ.',
  },
  {
    code: 'remise_fonds',
    intitule: 'Remise de fonds',
    contrepartie: true,
    aide: 'Quand un seul compte de trésorerie est concerné : le compte de la personne qui remet ou reçoit les fonds.',
  },
  {
    code: 'avance',
    intitule: 'Avance (mouvement de fonds)',
    contrepartie: true,
    aide: 'Le compte de l’avance au débit, le compte de trésorerie de départ au crédit.',
  },
  {
    code: 'remboursement',
    intitule: 'Remboursement (mouvement de fonds)',
    contrepartie: true,
    aide: 'Le compte d’arrivée au débit, le compte de la personne qui rembourse au crédit.',
  },
  {
    code: 'encaissement_loyer',
    intitule: 'Loyer encaissé',
    contrepartie: false,
    aide: 'Caisse ou banque au débit ; le locataire est mouvementé puis soldé ; le propriétaire (compte collectif des propriétaires) est crédité du loyer, puis débité des honoraires.',
  },
  {
    code: 'appel_loyer',
    intitule: 'Appel de loyer',
    contrepartie: false,
    depuis: true,
    aide: 'Facultatif. À chaque échéance, le locataire est débité du loyer et ce compte d’attente (loyers appelés pour les mandants) crédité ; à l’encaissement, le compte d’attente est soldé au profit du propriétaire. Les loyers impayés apparaissent alors dans la balance âgée. Un journal est obligatoire (opérations diverses ou ventes). Vide : les loyers ne sont écrits qu’à l’encaissement.',
  },
  {
    code: 'encaissement_sejour',
    intitule: 'Séjour encaissé',
    contrepartie: false,
    aide: 'Caisse ou banque au débit, le propriétaire du bien crédité du règlement, puis débité des honoraires.',
  },
  {
    code: 'honoraires_gestion',
    intitule: 'Honoraires de gestion',
    contrepartie: true,
    taxe: true,
    aide: 'Retenus sur chaque loyer ou séjour encaissé, au taux de gestion du bien : le propriétaire au débit, ce compte de produit au crédit (hors taxe), et la TVA sur le compte de la taxe choisie.',
  },
  {
    code: 'caution',
    intitule: 'Caution reçue',
    contrepartie: true,
    aide: 'Le compte des dépôts et cautionnements reçus : crédité au versement, débité à la restitution ou à la retenue.',
  },
  {
    code: 'caution_retenue',
    intitule: 'Retenue sur caution',
    contrepartie: true,
    aide: 'Le compte crédité de la somme retenue (dégradations…). Sur un compte collectif sans tiers choisi, c’est le propriétaire du bien.',
  },
  {
    code: 'reversement_loyer',
    intitule: 'Reversement de loyers',
    contrepartie: false,
    aide: 'Le propriétaire au débit, caisse ou banque au crédit : son compte revient à zéro.',
  },
  {
    code: 'encaissement_vente_mandat',
    intitule: 'Paiement d’un terrain confié',
    contrepartie: false,
    aide: 'Caisse ou banque au débit ; l’acheteur est mouvementé puis soldé ; le propriétaire du terrain (compte collectif des propriétaires) est crédité du paiement, puis débité de la commission.',
  },
  {
    code: 'commission_vente',
    intitule: 'Commission sur vente',
    contrepartie: true,
    taxe: true,
    aide: 'La commission du contrat, acquise au fil des paiements : le propriétaire au débit, ce compte de produit au crédit (hors taxe), et la TVA comprise dans la commission sur le compte de la taxe choisie.',
  },
  {
    code: 'vente_terrain',
    intitule: 'Paiement d’un terrain de MTM',
    contrepartie: true,
    taxe: true,
    aide: 'Terrain détenu par MTM : caisse ou banque au débit ; l’acheteur mouvementé puis soldé ; ce compte au crédit (produit, ou avances reçues jusqu’à la vente), hors taxe si une taxe est choisie.',
  },
  {
    code: 'reversement_vente',
    intitule: 'Reversement de vente',
    contrepartie: false,
    aide: 'Le propriétaire du terrain au débit, caisse ou banque au crédit.',
  },
  {
    code: 'facture_mission',
    intitule: 'Facture de mission',
    contrepartie: true,
    taxe: true,
    aide: 'À l’émission de la facture d’une démarche : le client au débit du prix convenu, ce compte de produit au crédit (hors taxe), et la TVA comprise dans le prix sur le compte de la taxe choisie.',
  },
  {
    code: 'encaissement_mission',
    intitule: 'Règlement de mission',
    contrepartie: false,
    aide: 'Caisse ou banque au débit du net encaissé, le client crédité de ce qu’il a envoyé ; les frais de transfert vont au compte de la règle « Frais de transfert ».',
  },
  {
    code: 'frais_transfert',
    intitule: 'Frais de transfert',
    contrepartie: true,
    aide: 'Le compte de charge des frais retenus par Wave, Orange Money ou la banque sur un règlement de mission.',
  },
  {
    code: 'depense_chantier',
    intitule: 'Dépense de chantier',
    contrepartie: true,
    aide: 'Le compte de charge des dépenses de chantier (section CON par défaut). Avec un prestataire rattaché à sa fiche fournisseur, le fournisseur est mouvementé puis soldé. Les achats payés par le client ne sont pas comptabilisés.',
  },
  {
    code: 'paiement_chantier',
    intitule: 'Paiement d’un client de chantier',
    contrepartie: true,
    taxe: true,
    aide: 'Caisse ou banque au débit ; le client mouvementé puis soldé ; ce compte au crédit (produit, ou avances reçues), hors taxe si une taxe est choisie.',
  },
];

export const CODES_REGLES = REGLES.map((r) => r.code);

/** Nature d'une dépense que MTM avance pour un propriétaire, qui la lui rembourse (déduite de son prochain reversement). */
export const NATURE_FRAIS_PROPRIETAIRE = 'frais_proprietaire';

/** La règle d'une opération financière : par son sens, et par sa nature si ce n'est pas une dépense définitive. */
export function codeRegleOperation(
  sens: string,
  nature: string | null | undefined,
): string {
  const s = sens === 'recette' ? 'recette' : 'depense';
  if (nature === NATURE_FRAIS_PROPRIETAIRE) return `${s}_frais_proprietaire`;
  return nature === 'avance' || nature === 'remboursement'
    ? `${s}_${nature}`
    : s;
}

/** La règle d'un mouvement de fonds : un mouvement entre deux comptes de trésorerie est un transfert, quel que soit son type. */
export function codeRegleMouvement(
  type: string,
  aSource: boolean,
  aDestination: boolean,
): string {
  if (aSource && aDestination) return 'transfert';
  return type === 'transfert' ? 'transfert' : type;
}

/** La section d'une activité de Finances, quand la catégorie n'en a pas : vente → VEN, locatif → LOC… */
export const SECTION_PAR_ACTIVITE: Readonly<Record<string, string>> = {
  vente: 'VEN',
  locatif: 'LOC',
  demarches: 'DEM',
  construction: 'CON',
  general: 'STR',
};

/** Une section analytique ne va que sur une charge ou un produit. */
export function sectionPour(
  compteNumero: string,
  sectionCode: string | null,
): string | null {
  return /^[67]/.test(compteNumero) ? sectionCode : null;
}

export interface CompteLigne {
  compteNumero: string;
  tiersCode?: string | null;
  sectionCode?: string | null;
}

export interface LigneProposee {
  compteNumero: string;
  tiersCode: string | null;
  sectionCode: string | null;
  libelle: string;
  debit: number;
  credit: number;
}

/** Deux lignes : ce qui reçoit au débit, ce qui donne au crédit. */
export function lignesSimples(
  montant: number,
  libelle: string,
  debit: CompteLigne,
  credit: CompteLigne,
): LigneProposee[] {
  const ligne = (c: CompteLigne, d: number, cr: number): LigneProposee => ({
    compteNumero: c.compteNumero,
    tiersCode: c.tiersCode ?? null,
    sectionCode: sectionPour(c.compteNumero, c.sectionCode ?? null),
    libelle,
    debit: d,
    credit: cr,
  });
  return [ligne(debit, montant, 0), ligne(credit, 0, montant)];
}

/** Une opération financière : la dépense passe sa contrepartie au débit et la trésorerie au crédit ; la recette l'inverse. */
export function lignesOperation(o: {
  sens: string;
  montant: number;
  libelle: string;
  tresorerie: CompteLigne;
  contrepartie: CompteLigne;
}): LigneProposee[] {
  return o.sens === 'recette'
    ? lignesSimples(o.montant, o.libelle, o.tresorerie, o.contrepartie)
    : lignesSimples(o.montant, o.libelle, o.contrepartie, o.tresorerie);
}

/**
 * Une correction de Finances est une annulation quand elle reprend le montant de l'opération d'origine en sens inverse :
 * elle donne alors la contre-passation de la pièce d'origine, plutôt qu'une pièce de plus.
 */
export function estAnnulation(
  correction: { sens: string; montant: number; corrigeId: string | null },
  origine: { sens: string; montant: number } | null,
): boolean {
  return (
    !!correction.corrigeId &&
    !!origine &&
    correction.sens !== origine.sens &&
    correction.montant === origine.montant
  );
}

/** Les lignes d'une pièce, débit et crédit inversés (la contre-passation). */
export function lignesInversees<T extends { debit: number; credit: number }>(
  lignes: readonly T[],
): T[] {
  return lignes.map((l) => ({ ...l, debit: l.credit, credit: l.debit }));
}

/** Le libellé d'une pièce proposée : celui de l'opération, avec son numéro pour la retrouver. */
export function libelleProposee(
  libelle: string,
  reference: string | null,
): string {
  return (reference ? `${libelle} (${reference})` : libelle).slice(0, 200);
}

/** Un message d'erreur lisible, quelle que soit l'exception. */
export function messageErreur(erreur: unknown): string {
  if (erreur && typeof erreur === 'object' && 'message' in erreur) {
    const m = erreur.message;
    if (typeof m === 'string' && m.trim()) return m.trim().slice(0, 500);
  }
  return 'Erreur inattendue : voir le journal du serveur.';
}

// ---------------------------------------------------------------- gestion locative (étape 8)

export interface Honoraires {
  /** Hors taxe, en centimes. */
  ht: number;
  tva: number;
  ttc: number;
}

/**
 * Les honoraires de gestion d'un encaissement : `taux` pour cent du montant, hors taxe, plus la TVA de la règle.
 * Pour 200 000 F à 10 % et une TVA à 18 % : 20 000 F hors taxe, 3 600 F de TVA, 23 600 F retenus.
 */
export function honorairesGestion(
  montant: number,
  taux: number,
  tauxTva: number,
): Honoraires {
  const ht = Math.round((montant * taux) / 100);
  const tva = Math.round((ht * tauxTva) / 100);
  return { ht, tva, ttc: ht + tva };
}

/** Ce qui revient au propriétaire sur un encaissement, une fois ses honoraires retenus. */
export function netProprietaire(montant: number, h: Honoraires | null): number {
  return montant - (h?.ttc ?? 0);
}

const ligne = (
  c: CompteLigne,
  libelle: string,
  debit: number,
  credit: number,
): LigneProposee => ({
  compteNumero: c.compteNumero,
  tiersCode: c.tiersCode ?? null,
  sectionCode: sectionPour(c.compteNumero, c.sectionCode ?? null),
  libelle,
  debit,
  credit,
});

/**
 * Un loyer ou un séjour encaissé pour le compte d'un propriétaire : la trésorerie au débit, le propriétaire crédité du
 * montant (l'argent est à lui), puis débité de ses honoraires, qui vont au produit de MTM et à la TVA. Pour un loyer,
 * le locataire est mouvementé puis soldé dans la même pièce : son grand livre montre chaque règlement.
 */
export function lignesEncaissementLocatif(e: {
  montant: number;
  libelle: string;
  tresorerie: CompteLigne;
  proprietaire: CompteLigne;
  locataire?: CompteLigne | null;
  honoraires?: {
    montants: Honoraires;
    produit: CompteLigne;
    taxe: CompteLigne | null;
  } | null;
  /** « Honoraires de gestion » pour un loyer, « Commission » pour une vente. */
  intituleHonoraires?: string;
  /** Le compte d'attente des loyers appelés, quand l'échéance a été appelée. */
  appel?: CompteLigne | null;
}): LigneProposee[] {
  const lignes: LigneProposee[] = [
    ligne(e.tresorerie, e.libelle, e.montant, 0),
  ];
  if (e.locataire) {
    lignes.push(ligne(e.locataire, e.libelle, 0, e.montant));
    // Loyer appelé : le compte d'attente, crédité à l'échéance, est soldé ; sinon le locataire l'est dans la pièce.
    lignes.push(ligne(e.appel ?? e.locataire, e.libelle, e.montant, 0));
  }
  lignes.push(ligne(e.proprietaire, e.libelle, 0, e.montant));
  const h = e.honoraires;
  if (h && h.montants.ttc > 0) {
    const libelle =
      `${e.intituleHonoraires ?? 'Honoraires de gestion'} — ${e.libelle}`.slice(
        0,
        200,
      );
    lignes.push(ligne(e.proprietaire, libelle, h.montants.ttc, 0));
    lignes.push(ligne(h.produit, libelle, 0, h.montants.ht));
    if (h.montants.tva > 0) {
      if (!h.taxe) throw new Error('La TVA des honoraires n’a pas de compte.');
      lignes.push(ligne(h.taxe, libelle, 0, h.montants.tva));
    }
  }
  return lignes;
}

/** L'appel d'un loyer à son échéance : le locataire au débit, le compte d'attente des loyers appelés au crédit. */
export function lignesAppelLoyer(a: {
  montant: number;
  libelle: string;
  locataire: CompteLigne;
  attente: CompteLigne;
}): LigneProposee[] {
  return [
    ligne(a.locataire, a.libelle, a.montant, 0),
    ligne(a.attente, a.libelle, 0, a.montant),
  ];
}

/**
 * La restitution d'une caution : le compte des cautions débité de tout ce qui était détenu ; la trésorerie créditée de
 * ce qui est rendu, le compte de la retenue de ce qui est gardé. Une ligne à zéro n'est pas écrite.
 */
export function lignesRestitutionCaution(r: {
  caution: number;
  retenue: number;
  libelle: string;
  compteCaution: CompteLigne;
  tresorerie: CompteLigne | null;
  retenueCompte: CompteLigne | null;
}): LigneProposee[] {
  const rendu = r.caution - r.retenue;
  const lignes = [ligne(r.compteCaution, r.libelle, r.caution, 0)];
  if (rendu > 0) {
    if (!r.tresorerie) throw new Error('Il manque la caisse ou la banque.');
    lignes.push(ligne(r.tresorerie, r.libelle, 0, rendu));
  }
  if (r.retenue > 0) {
    if (!r.retenueCompte) throw new Error('Il manque le compte de la retenue.');
    lignes.push(
      ligne(
        r.retenueCompte,
        `Retenue — ${r.libelle}`.slice(0, 200),
        0,
        r.retenue,
      ),
    );
  }
  return lignes;
}

// ---------------------------------------------------------------- ventes, démarches, construction (étape 9)

/**
 * Une opération qui peut se corriger ou se revalider (règlement de mission modifié, dépense de chantier rejetée puis
 * revalidée, prix d'une mission changé) a un événement par version : « validation », « validation-2 »… et
 * « annulation-1 » pour défaire la première. Chaque version ne se comptabilise qu'une fois, comme tout événement.
 */
export function typeVersion(base: string, version: number): string {
  return version <= 1 ? base : `${base}-${version}`;
}

/** Le numéro de version d'un type d'événement (« validation-2 » → 2), ou null s'il n'est pas de cette base. */
export function versionDe(type: string, base: string): number | null {
  if (type === base) return 1;
  const m = new RegExp(`^${base}-(\\d+)$`).exec(type);
  return m ? Number(m[1]) : null;
}

/** La dernière version déposée, 0 s'il n'y en a pas. */
export function derniereVersion(
  types: readonly string[],
  base: string,
): number {
  return Math.max(0, ...types.map((t) => versionDe(t, base) ?? 0));
}

/** La version annulée par un événement « annulation-k », ou null. */
export function versionAnnulee(type: string): number | null {
  const m = /^annulation-(\d+)$/.exec(type);
  return m ? Number(m[1]) : null;
}

/**
 * Ce qu'il faut déposer pour une nouvelle version : l'annulation de la précédente si elle n'est pas déjà annulée, puis
 * la nouvelle.
 */
export function typesNouvelleVersion(
  types: readonly string[],
  base: string,
): string[] {
  const n = derniereVersion(types, base);
  const annuler = n > 0 && !types.includes(`annulation-${n}`);
  return [...(annuler ? [`annulation-${n}`] : []), typeVersion(base, n + 1)];
}

/** Une version ne se comptabilise pas si elle a été remplacée par une plus récente, ou annulée. */
export function versionCaduque(
  types: readonly string[],
  base: string,
  version: number,
): boolean {
  return (
    derniereVersion(types, base) > version ||
    types.includes(`annulation-${version}`)
  );
}

/**
 * Un montant taxe comprise (commission du contrat, prix d'une mission) séparé en hors taxe et TVA. Sans taxe, tout est
 * hors taxe, arrondi au franc. Pour 118 000 F à 18 % : 100 000 F hors taxe, 18 000 F de TVA.
 */
export function partTaxeComprise(ttc: number, tauxTva: number): Honoraires {
  // Arrondi au franc : le franc CFA n'a pas de centimes.
  const ht = tauxTva > 0 ? Math.round(ttc / (100 + tauxTva)) * 100 : ttc;
  return { ht, tva: ttc - ht, ttc };
}

/**
 * La part de la commission d'une vente acquise par un paiement (en centimes) : la commission au prorata de ce qui est
 * encaissé, arrondie au franc sur le cumul, comme la situation des reversements. La somme des parts égale donc la
 * commission acquise, et le compte du propriétaire égale ce qui lui revient.
 */
export function commissionDuPaiement(c: {
  commission: number;
  prixVente: number;
  encaisseAvant: number;
  montant: number;
}): number {
  if (!(c.prixVente > 0) || !(c.commission > 0)) return 0;
  const commission = Math.min(c.commission, c.prixVente);
  const acquise = (encaisse: number) =>
    Math.round(
      (commission / 100) * Math.min(1, Math.max(0, encaisse) / c.prixVente),
    ) * 100;
  return acquise(c.encaisseAvant + c.montant) - acquise(c.encaisseAvant);
}

export interface Produit {
  montants: Honoraires;
  produit: CompteLigne;
  taxe: CompteLigne | null;
}

function lignesProduit(p: Produit, libelle: string): LigneProposee[] {
  const lignes = [ligne(p.produit, libelle, 0, p.montants.ht)];
  if (p.montants.tva > 0) {
    if (!p.taxe) throw new Error('La TVA n’a pas de compte.');
    lignes.push(ligne(p.taxe, libelle, 0, p.montants.tva));
  }
  return lignes;
}

/**
 * Le paiement d'un client qui achète à MTM (terrain en propre, chantier) : la trésorerie au débit, le client
 * mouvementé puis soldé, le produit (et sa TVA) au crédit.
 */
export function lignesEncaissementDirect(e: {
  montant: number;
  libelle: string;
  tresorerie: CompteLigne;
  client: CompteLigne;
  produit: Produit;
}): LigneProposee[] {
  return [
    ligne(e.tresorerie, e.libelle, e.montant, 0),
    ligne(e.client, e.libelle, 0, e.montant),
    ligne(e.client, e.libelle, e.montant, 0),
    ...lignesProduit(e.produit, e.libelle),
  ];
}

/** Une facture : le client au débit du prix, le produit et la TVA au crédit. */
export function lignesFacture(f: {
  libelle: string;
  client: CompteLigne;
  produit: Produit;
}): LigneProposee[] {
  return [
    ligne(f.client, f.libelle, f.produit.montants.ttc, 0),
    ...lignesProduit(f.produit, f.libelle),
  ];
}

/**
 * Un règlement reçu avec des frais de transfert : la trésorerie au débit du net encaissé, les frais au débit de leur
 * compte, le client crédité de tout ce qu'il a envoyé.
 */
export function lignesReglementAvecFrais(r: {
  envoye: number;
  frais: number;
  libelle: string;
  tresorerie: CompteLigne;
  client: CompteLigne;
  compteFrais: CompteLigne | null;
}): LigneProposee[] {
  const lignes = [ligne(r.tresorerie, r.libelle, r.envoye - r.frais, 0)];
  if (r.frais > 0) {
    if (!r.compteFrais) throw new Error('Les frais n’ont pas de compte.');
    lignes.push(
      ligne(
        r.compteFrais,
        `Frais de transfert — ${r.libelle}`.slice(0, 200),
        r.frais,
        0,
      ),
    );
  }
  lignes.push(ligne(r.client, r.libelle, 0, r.envoye));
  return lignes;
}

/**
 * Une dépense payée comptant : la charge au débit, la trésorerie au crédit ; avec un fournisseur connu, il est
 * mouvementé puis soldé, pour que son grand livre montre chaque achat.
 */
export function lignesDepense(d: {
  montant: number;
  libelle: string;
  charge: CompteLigne;
  tresorerie: CompteLigne;
  fournisseur: CompteLigne | null;
}): LigneProposee[] {
  if (!d.fournisseur)
    return lignesSimples(d.montant, d.libelle, d.charge, d.tresorerie);
  return [
    ligne(d.charge, d.libelle, d.montant, 0),
    ligne(d.fournisseur, d.libelle, 0, d.montant),
    ligne(d.fournisseur, d.libelle, d.montant, 0),
    ligne(d.tresorerie, d.libelle, 0, d.montant),
  ];
}
