import {
  bilan,
  compteCorrige,
  compteDeResultat,
  erreurRubrique,
  fluxDeTresorerie,
  noteImmobilisations,
  rubriqueDuCompte,
  rubriqueParDefaut,
  ventiler,
  type MouvementCompte,
  type SoldeCompte,
} from './etats-financiers.regles';

const M = 100; // un franc, en centimes

/** Des écritures (compte, débit, crédit, en francs), additionnées en soldes et en mouvements. */
function soldes(
  ecritures: ReadonlyArray<readonly [string, number, number]>,
  base: SoldeCompte[] = [],
) {
  const parCompte = new Map(base.map((s) => [s.numero, s.solde]));
  for (const [numero, d, c] of ecritures)
    parCompte.set(numero, (parCompte.get(numero) ?? 0) + (d - c) * M);
  return [...parCompte].map(([numero, solde]) => ({
    numero,
    intitule: numero,
    classe: Number(numero[0]),
    solde,
    rubrique: rubriqueParDefaut(numero),
  }));
}

function mouvements(
  ecritures: ReadonlyArray<readonly [string, number, number]>,
): MouvementCompte[] {
  const m = new Map<string, MouvementCompte>();
  for (const [numero, d, c] of ecritures) {
    const x = m.get(numero) ?? { numero, debit: 0, credit: 0 };
    x.debit += d * M;
    x.credit += c * M;
    m.set(numero, x);
  }
  return [...m.values()];
}

describe('rubriques des comptes', () => {
  it('range chaque compte dans son poste du SYSCOHADA révisé', () => {
    expect(rubriqueParDefaut('2451')).toMatchObject({
      debit: 'AN',
      correction: false,
    });
    expect(rubriqueParDefaut('2845')).toMatchObject({
      debit: 'AN',
      correction: true,
    });
    expect(rubriqueParDefaut('4111')).toMatchObject({
      debit: 'BI',
      credit: 'BI',
    });
    expect(rubriqueParDefaut('4191')).toMatchObject({ debit: 'DI' });
    expect(rubriqueParDefaut('4431')).toMatchObject({
      debit: 'BJ',
      credit: 'DK',
    });
    expect(rubriqueParDefaut('4081')).toMatchObject({ debit: 'DJ' });
    expect(rubriqueParDefaut('4912')).toMatchObject({
      debit: 'BI',
      correction: true,
    });
    expect(rubriqueParDefaut('499')).toMatchObject({
      debit: 'DN',
      correction: false,
    });
    expect(rubriqueParDefaut('5211')).toMatchObject({
      debit: 'BS',
      credit: 'DR',
    });
    expect(rubriqueParDefaut('131')).toMatchObject({ debit: 'CJ' });
    expect(rubriqueParDefaut('6052')).toMatchObject({ debit: 'RE' });
    expect(rubriqueParDefaut('6813')).toMatchObject({ debit: 'RL' });
    expect(rubriqueParDefaut('7061')).toMatchObject({ debit: 'TC' });
    expect(rubriqueParDefaut('9')).toBeNull();
  });

  it('retrouve le compte qu’un amortissement corrige', () => {
    expect(compteCorrige('2845')).toBe('245');
    expect(compteCorrige('2913')).toBe('213');
    expect(compteCorrige('391')).toBe('31');
    expect(compteCorrige('590')).toBe('50');
    expect(compteCorrige('599')).toBeNull();
    expect(compteCorrige('2451')).toBeNull();
  });

  it('accepte la rubrique de la fiche si elle va dans le bon état', () => {
    expect(erreurRubrique('4471', 'BJ/DK')).toBeNull();
    expect(erreurRubrique('6052', 'RH')).toBeNull();
    expect(erreurRubrique('6052', 'BJ')).toMatch(/compte de résultat/);
    expect(erreurRubrique('4471', 'RH')).toMatch(/bilan/);
    expect(erreurRubrique('4471', 'ZZ')).toMatch(/pas une rubrique/);
    expect(erreurRubrique('4471', 'AD')).toMatch(/pas une rubrique/);
    expect(erreurRubrique('4471', 'B')).toMatch(/deux lettres/);
    expect(rubriqueDuCompte('4471', 'bj/dk')).toMatchObject({
      debit: 'BJ',
      credit: 'DK',
    });
  });
});

describe('états financiers', () => {
  // Ouverture : capital 10 000 000, résultat de l'an passé 1 000 000, tout en banque.
  const AN = [
    ['101', 0, 10_000_000],
    ['131', 0, 1_000_000],
    ['5211', 11_000_000, 0],
  ] as const;
  const EXERCICE = [
    ['2451', 6_000_000, 0], // un véhicule, payé par la banque
    ['5211', 0, 6_000_000],
    ['6813', 1_200_000, 0], // sa dotation
    ['2845', 0, 1_200_000],
    ['4111', 5_900_000, 0], // des honoraires facturés, TVA comprise
    ['7061', 0, 5_000_000],
    ['4431', 0, 900_000],
    ['5211', 4_000_000, 0], // encaissés en partie
    ['4111', 0, 4_000_000],
    ['6222', 1_000_000, 0], // un loyer de bureau, payé en partie
    ['4011', 0, 1_000_000],
    ['4011', 600_000, 0],
    ['5211', 0, 600_000],
    ['5211', 2_000_000, 0], // un emprunt
    ['1621', 0, 2_000_000],
    ['131', 1_000_000, 0], // l'affectation du résultat de l'an passé
    ['111', 0, 200_000],
    ['465', 0, 800_000],
    ['465', 500_000, 0], // une partie des dividendes payée
    ['5211', 0, 500_000],
  ] as const;
  const ouverture = soldes(AN);
  const cloture = soldes(EXERCICE, ouverture);
  const vo = ventiler(ouverture);
  const vc = ventiler(cloture);

  it('équilibre le bilan, et y porte le résultat du compte de résultat', () => {
    const b = bilan(vc);
    expect(b.totalActif).toBe(b.totalPassif);
    expect(b.resultat).toBe(2_800_000 * M);
    const cr = new Map(compteDeResultat(vc).map((l) => [l.code, l.montant]));
    expect(cr.get('XI')).toBe(2_800_000 * M);
    expect(cr.get('XB')).toBe(5_000_000 * M);
    expect(cr.get('RL')).toBe(-1_200_000 * M);
    const passif = new Map(b.passif.map((l) => [l.code, l.montant]));
    expect(passif.get('CJ')).toBe(2_800_000 * M);
    expect(passif.get('DK')).toBe(900_000 * M);
    expect(passif.get('DM')).toBe(300_000 * M);
    const an = b.actif.find((l) => l.code === 'AN')!;
    expect(an).toMatchObject({
      brut: 6_000_000 * M,
      amortissements: 1_200_000 * M,
      net: 4_800_000 * M,
    });
    expect(b.tresorerie).toBe(9_900_000 * M);
  });

  it('retombe sur la trésorerie du bilan par les flux, sans rien laisser de côté', () => {
    const f = fluxDeTresorerie({
      ouverture: vo,
      cloture: vc,
      mouvements: mouvements(EXERCICE),
    });
    expect(f.get('ZA')).toBe(11_000_000 * M);
    expect(f.get('FA')).toBe(4_000_000 * M);
    expect(f.get('FD')).toBe(-1_900_000 * M);
    expect(f.get('FE')).toBe(1_300_000 * M);
    expect(f.get('FG')).toBe(-6_000_000 * M);
    expect(f.get('FO')).toBe(2_000_000 * M);
    expect(f.get('FN')).toBe(-500_000 * M);
    expect(f.get('FZ')).toBe(0);
    expect(f.get('ZH')).toBe(bilan(vc).tresorerie);
  });

  it('signale les comptes mouvementés sans rubrique', () => {
    const v = ventiler([
      {
        numero: '4711',
        intitule: 'Attente',
        classe: 4,
        solde: 100,
        rubrique: null,
      },
    ]);
    expect(v.sansRubrique).toEqual([
      { numero: '4711', intitule: 'Attente', solde: 100 },
    ]);
  });

  it('suit les immobilisations et leurs amortissements (notes 3A et 3C)', () => {
    const m = mouvements(EXERCICE).map((x) => ({
      ...x,
      rubrique: rubriqueParDefaut(x.numero),
    }));
    const brutes = noteImmobilisations(ouverture, m, false).find(
      (l) => l.code === 'AN',
    );
    const amort = noteImmobilisations(ouverture, m, true).find(
      (l) => l.code === 'AN',
    );
    expect(brutes).toMatchObject({
      ouverture: 0,
      augmentations: 6_000_000 * M,
      cloture: 6_000_000 * M,
    });
    expect(amort).toMatchObject({
      augmentations: 1_200_000 * M,
      cloture: 1_200_000 * M,
    });
  });
});
