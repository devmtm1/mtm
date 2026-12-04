/**
 * La TVA et les retenues à la source, depuis la comptabilité. Montants en centimes.
 *
 * Le plan SYSCOHADA range la TVA facturée (collectée) en 443, la TVA récupérable (déductible) en 445, la TVA due ou le
 * crédit de TVA en 444, et les impôts retenus à la source en 447. L'état du mois se lit sur les mouvements de ces
 * comptes : rien n'est recalculé à partir des taux, pour que l'état dise exactement ce que la comptabilité contient.
 */

export type FamilleTaxe = 'collectee' | 'deductible' | 'retenue';

/** La famille d'un compte de taxe, d'après son numéro ; null pour un autre compte. */
export function familleCompte(numero: string): FamilleTaxe | null {
  if (numero.startsWith('443')) return 'collectee';
  if (numero.startsWith('445')) return 'deductible';
  if (numero.startsWith('447')) return 'retenue';
  return null;
}

/** Le premier et le dernier jour d'un mois « AAAA-MM » ; null si le mois est mal écrit. */
export function bornesMois(mois: string): { du: string; au: string } | null {
  const m = /^(\d{4})-(\d{2})$/.exec(mois);
  if (!m) return null;
  const annee = Number(m[1]);
  const numero = Number(m[2]);
  if (numero < 1 || numero > 12) return null;
  const dernier = new Date(Date.UTC(annee, numero, 0)).getUTCDate();
  return {
    du: `${mois}-01`,
    au: `${mois}-${String(dernier).padStart(2, '0')}`,
  };
}

/** Le mois d'avant : « 2026-01 » → « 2025-12 ». */
export function moisAvant(mois: string): string {
  const [a, m] = mois.split('-').map(Number);
  return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, '0')}`;
}

const NOMS_MOIS = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
];

/** « 2026-11 » → « novembre 2026 ». */
export function moisEnLettres(mois: string): string {
  const [a, m] = mois.split('-').map(Number);
  return `${NOMS_MOIS[m - 1]} ${a}`;
}

/**
 * La taxe que porte une ligne, dans le sens de sa famille : la TVA collectée et la retenue se lisent au crédit, la TVA
 * déductible au débit. Un avoir donne un montant négatif.
 */
export function montantTaxe(
  famille: FamilleTaxe,
  debit: number,
  credit: number,
): number {
  return famille === 'deductible' ? debit - credit : credit - debit;
}

/**
 * La base hors taxe d'une pièce qui porte de la TVA : ses produits (classe 7) pour la TVA collectée, ses charges et
 * immobilisations (classes 6 et 2) pour la TVA déductible. 0 quand la pièce n'en a pas (une TVA passée seule).
 */
export function baseHorsTaxe(
  famille: 'collectee' | 'deductible',
  lignes: ReadonlyArray<{
    compteNumero: string;
    debit: number;
    credit: number;
  }>,
): number {
  let base = 0;
  for (const l of lignes) {
    const classe = l.compteNumero[0];
    if (famille === 'collectee' && classe === '7') base += l.credit - l.debit;
    if (famille === 'deductible' && (classe === '6' || classe === '2'))
      base += l.debit - l.credit;
  }
  return base;
}

export interface SyntheseTva {
  tvaCollectee: number;
  tvaDeductible: number;
  /** Le crédit de TVA du mois précédent, imputé sur ce mois. */
  creditAnterieur: number;
  /** À payer : collectée − déductible − crédit antérieur, quand c'est positif. */
  tvaDue: number;
  /** À reporter sur le mois suivant, quand c'est négatif. */
  creditAReporter: number;
}

export function syntheseTva(p: {
  tvaCollectee: number;
  tvaDeductible: number;
  creditAnterieur: number;
}): SyntheseTva {
  const credit = Math.max(p.creditAnterieur, 0);
  const net = p.tvaCollectee - p.tvaDeductible - credit;
  return {
    tvaCollectee: p.tvaCollectee,
    tvaDeductible: p.tvaDeductible,
    creditAnterieur: credit,
    tvaDue: Math.max(net, 0),
    creditAReporter: Math.max(-net, 0),
  };
}

export interface LigneLiquidation {
  compteNumero: string;
  libelle: string;
  debit: number;
  credit: number;
}

/**
 * L'écriture de liquidation de la TVA d'un mois : chaque compte de TVA collectée débité de la TVA du mois, chaque compte
 * de TVA déductible crédité ; le solde va à la TVA due (crédit) ou au crédit de TVA à reporter (débit), le crédit du
 * mois précédent étant imputé. Une ligne à zéro n'est pas écrite.
 */
export function lignesLiquidation(p: {
  collectee: ReadonlyArray<{ compteNumero: string; montant: number }>;
  deductible: ReadonlyArray<{ compteNumero: string; montant: number }>;
  creditAnterieur: number;
  compteDue: string;
  compteCredit: string;
  libelle: string;
}): LigneLiquidation[] {
  const lignes: LigneLiquidation[] = [];
  const ajouter = (compteNumero: string, solde: number) => {
    // solde > 0 : au débit ; < 0 : au crédit.
    if (solde === 0) return;
    lignes.push({
      compteNumero,
      libelle: p.libelle,
      debit: Math.max(solde, 0),
      credit: Math.max(-solde, 0),
    });
  };
  for (const c of p.collectee) ajouter(c.compteNumero, c.montant);
  for (const d of p.deductible) ajouter(d.compteNumero, -d.montant);
  const s = syntheseTva({
    tvaCollectee: p.collectee.reduce((t, c) => t + c.montant, 0),
    tvaDeductible: p.deductible.reduce((t, d) => t + d.montant, 0),
    creditAnterieur: p.creditAnterieur,
  });
  if (s.tvaDue > 0) ajouter(p.compteDue, -s.tvaDue);
  // Le compte de crédit : le nouveau crédit au débit, l'ancien (imputé) au crédit, en une seule ligne.
  ajouter(p.compteCredit, s.creditAReporter - s.creditAnterieur);
  if (lignes.length === 0)
    throw new Error('Aucune TVA ce mois-ci : il n’y a rien à liquider.');
  return lignes;
}

export interface LigneRetenue {
  compteNumero: string;
  tiers: { code: string; intitule: string } | null;
  /** Au crédit du 447 : retenu sur le bénéficiaire. */
  retenu: number;
  /** Au débit du 447 : versé à l'État (ou annulé). */
  verse: number;
}

/** Les retenues à la source regroupées par nature (le compte 447x) et, dans chaque nature, par bénéficiaire. */
export function regrouperRetenues(lignes: readonly LigneRetenue[]) {
  const natures = new Map<
    string,
    {
      compteNumero: string;
      retenu: number;
      verse: number;
      beneficiaires: Map<
        string,
        {
          tiers: { code: string; intitule: string } | null;
          retenu: number;
          verse: number;
          lignes: number;
        }
      >;
    }
  >();
  for (const l of lignes) {
    let n = natures.get(l.compteNumero);
    if (!n) {
      n = {
        compteNumero: l.compteNumero,
        retenu: 0,
        verse: 0,
        beneficiaires: new Map(),
      };
      natures.set(l.compteNumero, n);
    }
    n.retenu += l.retenu;
    n.verse += l.verse;
    const cle = l.tiers?.code ?? '';
    let b = n.beneficiaires.get(cle);
    if (!b) {
      b = { tiers: l.tiers, retenu: 0, verse: 0, lignes: 0 };
      n.beneficiaires.set(cle, b);
    }
    b.retenu += l.retenu;
    b.verse += l.verse;
    b.lignes += 1;
  }
  return [...natures.values()]
    .sort((a, b) => a.compteNumero.localeCompare(b.compteNumero))
    .map((n) => ({
      compteNumero: n.compteNumero,
      retenu: n.retenu,
      verse: n.verse,
      beneficiaires: [...n.beneficiaires.values()].sort((a, b) =>
        // Les retenues sans bénéficiaire en dernier : elles sont à compléter.
        a.tiers && b.tiers
          ? a.tiers.code.localeCompare(b.tiers.code)
          : a.tiers
            ? -1
            : b.tiers
              ? 1
              : 0,
      ),
    }));
}
