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
  'paiement_sejour',
  'caution_bail',
  'caution_sejour',
  'reversement_loyer',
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
];

export const CODES_REGLES = REGLES.map((r) => r.code);

/** La règle d'une opération financière : par son sens, et par sa nature si ce n'est pas une dépense définitive. */
export function codeRegleOperation(
  sens: string,
  nature: string | null | undefined,
): string {
  const s = sens === 'recette' ? 'recette' : 'depense';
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
}): LigneProposee[] {
  const lignes: LigneProposee[] = [
    ligne(e.tresorerie, e.libelle, e.montant, 0),
  ];
  if (e.locataire) {
    lignes.push(ligne(e.locataire, e.libelle, 0, e.montant));
    lignes.push(ligne(e.locataire, e.libelle, e.montant, 0));
  }
  lignes.push(ligne(e.proprietaire, e.libelle, 0, e.montant));
  const h = e.honoraires;
  if (h && h.montants.ttc > 0) {
    const libelle = `Honoraires de gestion — ${e.libelle}`.slice(0, 200);
    lignes.push(ligne(e.proprietaire, libelle, h.montants.ttc, 0));
    lignes.push(ligne(h.produit, libelle, 0, h.montants.ht));
    if (h.montants.tva > 0) {
      if (!h.taxe) throw new Error('La TVA des honoraires n’a pas de compte.');
      lignes.push(ligne(h.taxe, libelle, 0, h.montants.tva));
    }
  }
  return lignes;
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
