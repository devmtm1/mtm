import {
  comptesSansReport,
  erreurAffectation,
  erreurClotureExercice,
  erreurRegularisation,
  lignesAffectation,
  lignesANouveaux,
  lignesExtourne,
  lignesRegularisation,
  resultatExercice,
  type SoldeExercice,
} from './cloture-exercice.regles';

const solde = (
  compteNumero: string,
  debit: number,
  credit: number,
  report = Number(compteNumero[0]) >= 6 ? 'aucun' : 'solde',
  tiersCode: string | null = null,
): SoldeExercice => ({
  compteNumero,
  classe: Number(compteNumero[0]),
  report,
  tiersCode,
  debit,
  credit,
});

const equilibre = (l: Array<{ debit: number; credit: number }>) =>
  l.reduce((t, x) => t + x.debit - x.credit, 0);

describe('régularisations', () => {
  it('une charge à payer : la charge au débit, 4081 au crédit, avec son tiers', () => {
    const l = lignesRegularisation({
      type: 'charge_a_payer',
      compteGestion: '6052',
      montant: 10_000_000,
      libelle: 'Électricité de décembre',
      tiersCode: 'FRS00001',
      sectionCode: 'STR',
    });
    expect(l.map((x) => [x.compteNumero, x.debit, x.credit])).toEqual([
      ['6052', 10_000_000, 0],
      ['4081', 0, 10_000_000],
    ]);
    expect(l[1].tiersCode).toBe('FRS00001');
    expect(l[0].sectionCode).toBe('STR');
  });

  it('un produit constaté d’avance : le produit au débit, 477 au crédit ; son extourne inverse les sens', () => {
    const l = lignesRegularisation({
      type: 'produit_constate_avance',
      compteGestion: '7061',
      montant: 5_000_000,
      libelle: 'Loyer de janvier perçu en décembre',
      tiersCode: null,
      sectionCode: null,
    });
    expect(l.map((x) => [x.compteNumero, x.debit, x.credit])).toEqual([
      ['7061', 5_000_000, 0],
      ['477', 0, 5_000_000],
    ]);
    expect(
      lignesExtourne(l).map((x) => [x.compteNumero, x.debit, x.credit]),
    ).toEqual([
      ['7061', 0, 5_000_000],
      ['477', 5_000_000, 0],
    ]);
  });

  it('refuse un compte de la mauvaise classe ou un montant nul', () => {
    expect(
      erreurRegularisation({
        type: 'charge_a_payer',
        compteGestion: '7061',
        montant: 100,
      }),
    ).toMatch(/classe 6/);
    expect(
      erreurRegularisation({
        type: 'produit_a_recevoir',
        compteGestion: '6052',
        montant: 100,
      }),
    ).toMatch(/classe 7/);
    expect(
      erreurRegularisation({
        type: 'provision_creance',
        compteGestion: '6594',
        montant: 0,
      }),
    ).toMatch(/positif/);
  });
});

describe('résultat et à-nouveaux', () => {
  const soldes = [
    solde('5711', 50_000_000, 0),
    solde('4011', 0, 15_000_000, 'detail', 'FRS00001'),
    solde('101', 0, 10_000_000),
    solde('7061', 0, 100_000_000),
    solde('6222', 60_000_000, 0),
    solde('6052', 15_000_000, 0),
    solde('4441', 0, 0),
  ];

  it('le résultat : produits moins charges', () => {
    expect(resultatExercice(soldes)).toBe(25_000_000);
  });

  it('reporte les soldes, le détail non lettré et le résultat sur 131 ; la pièce tombe juste', () => {
    const lignes = lignesANouveaux({
      soldes,
      nonLettrees: [
        {
          compteNumero: '4011',
          tiersCode: 'FRS00001',
          libelle: 'Facture électricité',
          debit: 0,
          credit: 15_000_000,
          echeance: new Date('2026-01-15'),
        },
      ],
      libelle: 'À-nouveaux 2025',
    });
    expect(lignes.map((l) => [l.compteNumero, l.debit, l.credit])).toEqual([
      ['5711', 50_000_000, 0],
      ['101', 0, 10_000_000],
      ['4011', 0, 15_000_000],
      ['131', 0, 25_000_000],
    ]);
    expect(lignes[2].echeance).toEqual(new Date('2026-01-15'));
    expect(equilibre(lignes)).toBe(0);
  });

  it('une perte va au débit de 139', () => {
    const lignes = lignesANouveaux({
      soldes: [solde('5711', 0, 3_000_000), solde('6222', 3_000_000, 0)],
      nonLettrees: [],
      libelle: 'AN',
    });
    expect(lignes.at(-1)).toMatchObject({
      compteNumero: '139',
      debit: 3_000_000,
      credit: 0,
    });
    expect(equilibre(lignes)).toBe(0);
  });

  it('signale un compte de bilan avec un solde qui ne reporte rien', () => {
    expect(
      comptesSansReport([
        solde('4711', 100, 0, 'aucun'),
        solde('6222', 100, 0),
        solde('5711', 0, 0, 'aucun'),
      ]),
    ).toEqual(['4711']);
  });
});

describe('clôture de l’exercice', () => {
  const base = {
    code: '2025',
    statut: 'ouvert',
    moisOuverts: [],
    precedentOuvert: null,
    suivant: '2026',
    brouillards: 0,
    sansReport: [],
  };

  it('refuse tant qu’un mois est ouvert, que le précédent est ouvert ou que le suivant manque', () => {
    expect(erreurClotureExercice(base)).toBeNull();
    expect(
      erreurClotureExercice({
        ...base,
        moisOuverts: ['Novembre 2025', 'Décembre 2025'],
      }),
    ).toBe('Clôturez d’abord les mois de novembre 2025 et décembre 2025.');
    expect(erreurClotureExercice({ ...base, precedentOuvert: '2024' })).toMatch(
      /exercice 2024/,
    );
    expect(erreurClotureExercice({ ...base, suivant: null })).toMatch(
      /exercice suivant/,
    );
    expect(erreurClotureExercice({ ...base, statut: 'cloture' })).toMatch(
      /déjà clôturé/,
    );
  });
});

describe('affectation du résultat', () => {
  it('solde 131 vers les réserves et le report à nouveau', () => {
    const affectation = [
      { compteNumero: '111', tiersCode: null, montant: 2_500_000 },
      { compteNumero: '121', tiersCode: null, montant: 22_500_000 },
    ];
    expect(erreurAffectation(25_000_000, affectation)).toBeNull();
    const l = lignesAffectation(25_000_000, affectation, 'Affectation 2025');
    expect(l.map((x) => [x.compteNumero, x.debit, x.credit])).toEqual([
      ['131', 25_000_000, 0],
      ['111', 0, 2_500_000],
      ['121', 0, 22_500_000],
    ]);
  });

  it('une perte : 139 au crédit, report à nouveau débiteur au débit', () => {
    const l = lignesAffectation(
      -3_000_000,
      [{ compteNumero: '129', tiersCode: null, montant: 3_000_000 }],
      'Affectation',
    );
    expect(l.map((x) => [x.compteNumero, x.debit, x.credit])).toEqual([
      ['139', 0, 3_000_000],
      ['129', 3_000_000, 0],
    ]);
  });

  it('refuse une affectation qui n’égale pas le résultat', () => {
    expect(
      erreurAffectation(25_000_000, [
        { compteNumero: '121', tiersCode: null, montant: 20_000_000 },
      ]),
    ).toBe('L’affectation (200 000 F) doit égaler le résultat (250 000 F).');
    expect(erreurAffectation(0, [])).toMatch(/rien à affecter/);
  });
});
