/**
 * Clôture de l'exercice (étape 16), sans base de données : les régularisations de fin d'année, le résultat, les
 * à-nouveaux de l'exercice suivant et l'affectation du résultat. Tous les montants sont en centimes.
 *
 * Les comptes proposés sont ceux du plan SYSCOHADA révisé ; leur choix reste à confirmer par l'expert-comptable.
 */

export type TypeRegularisation =
  | 'charge_a_payer'
  | 'produit_a_recevoir'
  | 'charge_constatee_avance'
  | 'produit_constate_avance'
  | 'provision_creance';

export interface ModeleRegularisation {
  libelle: string;
  /** Ce que la régularisation corrige, en une phrase. */
  aide: string;
  /** Le compte de bilan, en face du compte de charge ou de produit. */
  contrepartie: string;
  /** La classe du compte de charge (6) ou de produit (7) régularisé. */
  classeGestion: 6 | 7;
  /** Le compte de charge ou de produit proposé, quand il est toujours le même. */
  compteGestionPropose: string | null;
  /** Le compte de charge ou de produit va au débit (sinon au crédit). */
  gestionAuDebit: boolean;
  /** Elle s'annule au premier jour de l'exercice suivant. */
  extourne: boolean;
}

export const TYPES_REGULARISATION: Record<
  TypeRegularisation,
  ModeleRegularisation
> = {
  charge_a_payer: {
    libelle: 'Charge à payer',
    aide: 'Une charge de l’année dont la facture n’est pas encore arrivée.',
    contrepartie: '4081',
    classeGestion: 6,
    compteGestionPropose: null,
    gestionAuDebit: true,
    extourne: true,
  },
  produit_a_recevoir: {
    libelle: 'Produit à recevoir',
    aide: 'Un produit de l’année qui n’est pas encore facturé.',
    contrepartie: '4181',
    classeGestion: 7,
    compteGestionPropose: null,
    gestionAuDebit: false,
    extourne: true,
  },
  charge_constatee_avance: {
    libelle: 'Charge constatée d’avance',
    aide: 'Une charge passée cette année qui concerne l’année suivante.',
    contrepartie: '476',
    classeGestion: 6,
    compteGestionPropose: null,
    gestionAuDebit: false,
    extourne: true,
  },
  produit_constate_avance: {
    libelle: 'Produit constaté d’avance',
    aide: 'Un produit passé cette année qui concerne l’année suivante.',
    contrepartie: '477',
    classeGestion: 7,
    compteGestionPropose: null,
    gestionAuDebit: true,
    extourne: true,
  },
  provision_creance: {
    libelle: 'Provision pour créance douteuse',
    aide: 'Une créance qui risque de ne pas être payée : on constate la perte probable.',
    contrepartie: '4912',
    classeGestion: 6,
    compteGestionPropose: '6594',
    gestionAuDebit: true,
    extourne: false,
  },
};

export const TYPES_REGULARISATION_LISTE = Object.keys(
  TYPES_REGULARISATION,
) as TypeRegularisation[];

export interface LigneProposee {
  compteNumero: string;
  tiersCode: string | null;
  sectionCode: string | null;
  libelle: string;
  debit: number;
  credit: number;
}

/** Ce qui ne va pas dans une régularisation saisie (null : elle est bonne). */
export function erreurRegularisation(r: {
  type: TypeRegularisation;
  compteGestion: string;
  montant: number;
}): string | null {
  const m = TYPES_REGULARISATION[r.type];
  if (!m) return 'Ce type de régularisation n’existe pas.';
  if (!Number.isInteger(r.montant) || r.montant <= 0)
    return 'Le montant doit être positif.';
  if (!r.compteGestion.startsWith(String(m.classeGestion)))
    return m.classeGestion === 6
      ? `Une ${m.libelle.toLowerCase()} porte sur un compte de charge (classe 6).`
      : `Un ${m.libelle.toLowerCase()} porte sur un compte de produit (classe 7).`;
  return null;
}

/** Les deux lignes d'une régularisation : le compte de charge ou de produit, et sa contrepartie au bilan. */
export function lignesRegularisation(r: {
  type: TypeRegularisation;
  compteGestion: string;
  montant: number;
  libelle: string;
  tiersCode: string | null;
  sectionCode: string | null;
}): LigneProposee[] {
  const m = TYPES_REGULARISATION[r.type];
  const gestion: LigneProposee = {
    compteNumero: r.compteGestion,
    tiersCode: null,
    sectionCode: r.sectionCode,
    libelle: r.libelle,
    debit: m.gestionAuDebit ? r.montant : 0,
    credit: m.gestionAuDebit ? 0 : r.montant,
  };
  const bilan: LigneProposee = {
    compteNumero: m.contrepartie,
    tiersCode: r.tiersCode,
    sectionCode: null,
    libelle: r.libelle,
    debit: m.gestionAuDebit ? 0 : r.montant,
    credit: m.gestionAuDebit ? r.montant : 0,
  };
  return m.gestionAuDebit ? [gestion, bilan] : [bilan, gestion];
}

// ------------------------------------------------------------------ résultat et à-nouveaux

/** Les comptes du résultat net, au bilan d'ouverture et à l'affectation (à confirmer par l'expert-comptable). */
export const COMPTE_BENEFICE = '131';
export const COMPTE_PERTE = '139';

/** Le solde d'un compte (et d'un tiers) sur l'exercice, écritures validées seulement. */
export interface SoldeExercice {
  compteNumero: string;
  classe: number;
  /** aucun | solde | detail : ce que le compte reporte à l'exercice suivant. */
  report: string;
  tiersCode: string | null;
  debit: number;
  credit: number;
}

/** Une écriture non lettrée d'un compte reporté en détail (clients, fournisseurs, mandants…). */
export interface EcritureNonLettree {
  compteNumero: string;
  tiersCode: string | null;
  libelle: string;
  debit: number;
  credit: number;
  echeance: Date | null;
}

export interface LigneANouveau extends LigneProposee {
  echeance: Date | null;
}

/** Le résultat de l'exercice : produits moins charges (classes 6 à 8). Positif, un bénéfice ; négatif, une perte. */
export function resultatExercice(soldes: readonly SoldeExercice[]): number {
  return soldes
    .filter((s) => s.classe >= 6 && s.classe <= 8)
    .reduce((t, s) => t + s.credit - s.debit, 0);
}

/** Les comptes de bilan qui ont un solde mais ne reportent rien : la pièce des à-nouveaux ne tomberait pas juste. */
export function comptesSansReport(soldes: readonly SoldeExercice[]): string[] {
  const comptes = new Set<string>();
  for (const s of soldes)
    if (s.classe <= 5 && s.report === 'aucun' && s.debit !== s.credit)
      comptes.add(s.compteNumero);
  return [...comptes].sort();
}

/**
 * Les lignes de la pièce des à-nouveaux, comme Sage : les comptes de bilan (classes 1 à 5) par leur solde, tiers par
 * tiers ; les comptes reportés en détail par leurs écritures non lettrées, une à une, pour les lettrer l'an prochain ;
 * le résultat sur 131 (bénéfice) ou 139 (perte). La pièce tombe juste dès que la balance de l'exercice l'est.
 */
export function lignesANouveaux(p: {
  soldes: readonly SoldeExercice[];
  nonLettrees: readonly EcritureNonLettree[];
  libelle: string;
}): LigneANouveau[] {
  const lignes: LigneANouveau[] = [];
  for (const s of p.soldes) {
    if (s.classe > 5 || s.report !== 'solde' || s.debit === s.credit) continue;
    const solde = s.debit - s.credit;
    lignes.push({
      compteNumero: s.compteNumero,
      tiersCode: s.tiersCode,
      sectionCode: null,
      libelle: p.libelle,
      debit: solde > 0 ? solde : 0,
      credit: solde < 0 ? -solde : 0,
      echeance: null,
    });
  }
  for (const e of p.nonLettrees) {
    if (e.debit === e.credit) continue;
    const solde = e.debit - e.credit;
    lignes.push({
      compteNumero: e.compteNumero,
      tiersCode: e.tiersCode,
      sectionCode: null,
      libelle: e.libelle,
      debit: solde > 0 ? solde : 0,
      credit: solde < 0 ? -solde : 0,
      echeance: e.echeance,
    });
  }
  const resultat = resultatExercice(p.soldes);
  if (resultat !== 0)
    lignes.push({
      compteNumero: resultat > 0 ? COMPTE_BENEFICE : COMPTE_PERTE,
      tiersCode: null,
      sectionCode: null,
      libelle: `${p.libelle} — résultat`,
      debit: resultat < 0 ? -resultat : 0,
      credit: resultat > 0 ? resultat : 0,
      echeance: null,
    });
  return lignes;
}

/** Une extourne : les lignes de la régularisation, débit et crédit inversés. */
export function lignesExtourne<T extends { debit: number; credit: number }>(
  lignes: readonly T[],
): T[] {
  return lignes.map((l) => ({ ...l, debit: l.credit, credit: l.debit }));
}

/** Pourquoi l'exercice ne peut pas encore être clôturé (null : il le peut). */
export function erreurClotureExercice(p: {
  code: string;
  statut: string;
  moisOuverts: string[];
  precedentOuvert: string | null;
  suivant: string | null;
  brouillards: number;
  sansReport: string[];
}): string | null {
  if (p.statut !== 'ouvert') return `L’exercice ${p.code} est déjà clôturé.`;
  if (p.precedentOuvert)
    return `Clôturez d’abord l’exercice ${p.precedentOuvert} : les exercices se clôturent dans l’ordre.`;
  if (p.moisOuverts.length)
    return `Clôturez d’abord ${p.moisOuverts.length > 1 ? 'les mois' : 'le mois'} de ${listeEnClair(p.moisOuverts.map((m) => m.toLowerCase()))}.`;
  if (p.brouillards)
    return `${p.brouillards} pièce${p.brouillards > 1 ? 's sont' : ' est'} encore au brouillard dans l’exercice.`;
  if (!p.suivant)
    return 'Créez d’abord l’exercice suivant : il reçoit les à-nouveaux.';
  if (p.sansReport.length)
    return `${listeEnClair(p.sansReport)} ${p.sansReport.length > 1 ? 'ont' : 'a'} un solde mais ne ${p.sansReport.length > 1 ? 'reportent' : 'reporte'} rien à l’exercice suivant : réglez son report à nouveau dans le plan comptable.`;
  return null;
}

// ------------------------------------------------------------------ affectation

export interface LigneAffectation {
  compteNumero: string;
  tiersCode: string | null;
  montant: number;
}

/** Ce qui ne va pas dans l'affectation saisie (null : elle est bonne). */
export function erreurAffectation(
  resultat: number,
  lignes: readonly LigneAffectation[],
): string | null {
  if (resultat === 0) return 'Le résultat est nul : il n’y a rien à affecter.';
  if (lignes.length === 0) return 'Indiquez au moins une affectation.';
  for (const l of lignes) {
    if (!Number.isInteger(l.montant) || l.montant <= 0)
      return 'Chaque montant doit être positif.';
    if (l.compteNumero === COMPTE_BENEFICE || l.compteNumero === COMPTE_PERTE)
      return `Le résultat ne s’affecte pas à ${l.compteNumero}.`;
  }
  const total = lignes.reduce((t, l) => t + l.montant, 0);
  if (total !== Math.abs(resultat))
    return `L’affectation (${enFrancs(total)}) doit égaler le résultat (${enFrancs(Math.abs(resultat))}).`;
  return null;
}

/** La pièce d'affectation : le résultat (131 ou 139) soldé vers les réserves, le report à nouveau, les dividendes… */
export function lignesAffectation(
  resultat: number,
  lignes: readonly LigneAffectation[],
  libelle: string,
): LigneProposee[] {
  const benefice = resultat > 0;
  const r = Math.abs(resultat);
  return [
    {
      compteNumero: benefice ? COMPTE_BENEFICE : COMPTE_PERTE,
      tiersCode: null,
      sectionCode: null,
      libelle,
      debit: benefice ? r : 0,
      credit: benefice ? 0 : r,
    },
    ...lignes.map((l) => ({
      compteNumero: l.compteNumero,
      tiersCode: l.tiersCode,
      sectionCode: null,
      libelle,
      debit: benefice ? 0 : l.montant,
      credit: benefice ? l.montant : 0,
    })),
  ];
}

// ------------------------------------------------------------------ outils

/** « a », « a et b », « a, b et c ». */
export function listeEnClair(elements: readonly string[]): string {
  if (elements.length <= 1) return elements[0] ?? '';
  return `${elements.slice(0, -1).join(', ')} et ${elements.at(-1)}`;
}

/** « 1 250 000 F » ; « 1 250 000,50 F ». */
export function enFrancs(centimes: number): string {
  const abs = Math.abs(centimes);
  const entier = Math.trunc(abs / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const reste = abs % 100;
  return `${centimes < 0 ? '−' : ''}${entier}${reste ? ',' + String(reste).padStart(2, '0') : ''} F`;
}
