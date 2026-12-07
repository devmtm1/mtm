import {
  FORMAT_PAR_DEFAUT,
  comparerBalances,
  compteSage,
  dateSage,
  encoder,
  erreurFormat,
  fichierBalance,
  fichierEcritures,
  lireCentimes,
  finDuMois,
  lireBalanceSage,
  moisConcordantsDeSuite,
  moisDeLExercice,
  montantSage,
  type EcritureSage,
  type FormatSage,
} from './sage.regles';

const ecriture = (e: Partial<EcritureSage> = {}): EcritureSage => ({
  journal: 'VT',
  date: '2026-11-05',
  piece: 'VT-2026-00001',
  reference: 'FAC-12',
  compte: '411200',
  tiers: 'CLI00001',
  libelle: 'Commission vente lot A-02',
  debit: 11_800_000,
  credit: 0,
  echeance: null,
  section: null,
  ...e,
});

describe('format Sage', () => {
  it('accepte le format par défaut', () => {
    expect(erreurFormat(FORMAT_PAR_DEFAUT)).toBeNull();
  });

  it('refuse un format sans montants, sans compte, ou avec deux fois le même séparateur', () => {
    const f = (x: Partial<FormatSage>) => ({ ...FORMAT_PAR_DEFAUT, ...x });
    expect(
      erreurFormat(f({ colonnes: ['journal', 'date', 'compte', 'debit'] })),
    ).toMatch(/montants/);
    expect(
      erreurFormat(f({ colonnes: ['journal', 'date', 'debit', 'credit'] })),
    ).toMatch(/N° compte général/);
    expect(
      erreurFormat(f({ separateur: ',', separateurDecimal: ',' })),
    ).toMatch(/différents/);
    expect(
      erreurFormat(
        f({ colonnes: ['journal', 'date', 'compte', 'montant', 'sens'] }),
      ),
    ).toBeNull();
    expect(erreurFormat(f({ longueurCompte: 20 }))).toMatch(/4 à 13/);
  });

  it('écrit dates, montants et numéros comme Sage les attend', () => {
    expect(dateSage('2026-11-05', 'JJMMAA')).toBe('051126');
    expect(dateSage('2026-11-05', 'JJMMAAAA')).toBe('05112026');
    expect(dateSage('2026-11-05', 'JJ/MM/AAAA')).toBe('05/11/2026');
    expect(montantSage(11_800_000, ',')).toBe('118000');
    expect(montantSage(12_345, ',')).toBe('123,45');
    expect(montantSage(12_305, '.')).toBe('123.05');
    expect(montantSage(60_000_050, ',')).toBe('600000,50');
    expect(lireCentimes('1 600 000,50')).toBe(160_000_050);
    expect(lireCentimes('(250,5)')).toBe(-25_050);
    expect(lireCentimes('1.250.000')).toBe(125_000_000);
    expect(lireCentimes('abc')).toBeNull();
    expect(compteSage('4011', 8)).toBe('40110000');
    expect(compteSage('4011', null)).toBe('4011');
  });
});

describe('fichier d’écritures', () => {
  it('une ligne par écriture, colonnes dans l’ordre, séparateur retiré des textes', () => {
    const texte = fichierEcritures(
      [
        ecriture({ libelle: 'Commission ; lot A-02' }),
        ecriture({
          compte: '7062',
          tiers: null,
          debit: 0,
          credit: 10_000_000,
          section: 'VEN',
        }),
      ],
      FORMAT_PAR_DEFAUT,
    );
    expect(texte.split('\r\n')).toEqual([
      'VT;05/11/2026;VT-2026-00001;FAC-12;411200;CLI00001;Commission lot A-02;118000;;;',
      'VT;05/11/2026;VT-2026-00001;FAC-12;7062;;Commission vente lot A-02;;100000;;VEN',
      '',
    ]);
  });

  it('montant et sens, en-tête, comptes à longueur fixe, libellé coupé', () => {
    const texte = fichierEcritures(
      [ecriture({ libelle: 'x'.repeat(50), credit: 500, debit: 0 })],
      {
        ...FORMAT_PAR_DEFAUT,
        colonnes: ['journal', 'date', 'compte', 'libelle', 'montant', 'sens'],
        entete: true,
        longueurCompte: 8,
        separateur: 'tab',
        formatDate: 'JJMMAA',
      },
    );
    const [entete, ligne] = texte.split('\r\n');
    expect(entete).toBe(
      'Code journal\tDate\tN° compte général\tLibellé écriture\tMontant\tSens (D ou C)',
    );
    expect(ligne).toBe(`VT\t051126\t41120000\t${'x'.repeat(35)}\t5\tC`);
  });

  it('les totaux du fichier égalent ceux des écritures', () => {
    const ecritures = [
      ecriture(),
      ecriture({ compte: '7062', debit: 0, credit: 10_000_000 }),
      ecriture({ compte: '4431', debit: 0, credit: 1_800_000 }),
    ];
    const lignes = fichierEcritures(ecritures, FORMAT_PAR_DEFAUT)
      .trim()
      .split('\r\n')
      .map((l) => l.split(';'));
    const somme = (i: number) =>
      lignes.reduce((t, l) => t + Number(l[i] || 0), 0);
    expect(somme(7)).toBe(118_000);
    expect(somme(8)).toBe(118_000);
  });
});

describe('encodage', () => {
  it('Windows-1252 : accents, apostrophe typographique, caractère inconnu', () => {
    expect([...encoder('é’€', 'windows-1252')]).toEqual([0xe9, 0x92, 0x80]);
    expect([...encoder('a\u00a0b✓', 'windows-1252')]).toEqual([
      0x61, 0x20, 0x62, 0x3f,
    ]);
    expect(encoder('é', 'utf-8').length).toBe(2);
  });
});

describe('comparaison des balances', () => {
  const plan = new Set(['1013', '4011', '411200', '5211', '7062']);

  it('relit la balance exportée par l’ERP sans écart', () => {
    const erp = new Map([
      ['1013', { intitule: 'Capital', solde: -500_000 }],
      ['5211', { intitule: 'Banque', solde: 500_000 }],
    ]);
    const texte = fichierBalance(
      [...erp].map(([compte, v]) => ({ compte, ...v })),
      { ...FORMAT_PAR_DEFAUT, longueurCompte: 8 },
    );
    const lignes = texte
      .trim()
      .split('\r\n')
      .map((l) => l.split(';'));
    const lecture = lireBalanceSage(lignes, plan);
    expect(lecture.rejets).toEqual([]);
    expect(lecture.longueurFixe).toBe(8);
    const c = comparerBalances(erp, lecture.soldes);
    expect(c.ecarts).toEqual([]);
    expect(c.comptesCompares).toBe(2);
  });

  it('additionne les lignes d’un compte, ignore les totaux, montre les écarts', () => {
    const lecture = lireBalanceSage(
      [
        ['N° compte', 'Intitulé', 'Débit', 'Crédit'],
        ['411200', 'Client A', '300 000', ''],
        ['411200', 'Client B', '100 000', ''],
        ['7062', 'Commissions', '', '400 000'],
        ['', 'Total classe 7', '', '400 000'],
        ['ABC', 'illisible', '1', ''],
      ],
      plan,
    );
    expect(lecture.rejets).toHaveLength(1);
    expect(lecture.soldes.get('411200')).toBe(40_000_000);
    const c = comparerBalances(
      new Map([
        ['411200', { intitule: 'Clients', solde: 40_000_000 }],
        ['7062', { intitule: 'Commissions', solde: -39_000_000 }],
        ['5211', { intitule: 'Banque', solde: 0 }],
      ]),
      lecture.soldes,
    );
    expect(c.ecarts).toEqual([
      {
        compte: '7062',
        intitule: 'Commissions',
        erp: -39_000_000,
        sage: -40_000_000,
        ecart: 1_000_000,
      },
    ]);
    expect(c.totalEcart).toBe(1_000_000);
    expect(c.comptesCompares).toBe(2);
  });

  it('compte les mois concordants d’affilée', () => {
    const r = (e: Record<string, number>) =>
      new Map(Object.entries(e).map(([m, ecarts]) => [m, { ecarts }]));
    expect(
      moisConcordantsDeSuite(r({ '2026-09': 0, '2026-10': 0, '2026-11': 0 })),
    ).toBe(3);
    expect(
      moisConcordantsDeSuite(r({ '2026-09': 0, '2026-10': 2, '2026-11': 0 })),
    ).toBe(1);
    expect(
      moisConcordantsDeSuite(r({ '2026-08': 0, '2026-10': 0, '2026-11': 0 })),
    ).toBe(2);
    expect(moisConcordantsDeSuite(r({ '2025-12': 0, '2026-01': 0 }))).toBe(2);
    expect(moisConcordantsDeSuite(r({}))).toBe(0);
  });

  it('les mois d’un exercice et leur dernier jour', () => {
    expect(moisDeLExercice('2026-01-01', '2026-12-31')).toHaveLength(12);
    expect(moisDeLExercice('2025-07-01', '2026-06-30')[6]).toBe('2026-01');
    expect(finDuMois('2026-02')).toBe('2026-02-28');
    expect(finDuMois('2028-02')).toBe('2028-02-29');
  });
});
