import {
  colonnesDuPlan,
  erreurCreationCompte,
  erreurFormatNumero,
  erreurSuppressionCompte,
  lireLignesDuPlan,
  longueurFixeDuPlan,
  normaliserNumero,
  numeroSansRemplissage,
  parametresParDefaut,
  parentDe,
} from './comptes.regles';
import { comptesDuPlanDeReference, PLAN_DE_REFERENCE } from './plan-reference';

const plan = new Set(PLAN_DE_REFERENCE.map(([numero]) => numero));

describe('plan SYSCOHADA révisé de référence', () => {
  it('compte les neuf classes', () => {
    expect([...plan].filter((n) => n.length === 1).sort()).toEqual([
      '1',
      '2',
      '3',
      '4',
      '5',
      '6',
      '7',
      '8',
      '9',
    ]);
  });

  it('range chaque compte sous son compte direct', () => {
    const orphelins = [...plan].filter(
      (n) => n.length > 1 && !plan.has(n.slice(0, -1)),
    );
    expect(orphelins).toEqual([]);
  });

  it('n’a ni doublon ni intitulé vide', () => {
    expect(plan.size).toBe(PLAN_DE_REFERENCE.length);
    expect(
      PLAN_DE_REFERENCE.filter(([, intitule]) => !intitule.trim()),
    ).toEqual([]);
  });

  it('détaille la classe 9 et corrige l’intitulé du 281', () => {
    expect([...plan].filter((n) => n.startsWith('9')).length).toBeGreaterThan(
      90,
    );
    expect(PLAN_DE_REFERENCE.find(([n]) => n === '9022')?.[1]).toBe(
      'Cautions, garanties obtenues',
    );
    expect(PLAN_DE_REFERENCE.find(([n]) => n === '281')?.[1]).toBe(
      'Amortissements des immobilisations incorporelles',
    );
    expect(
      comptesDuPlanDeReference().find((c) => c.numero === '9022'),
    ).toMatchObject({ classe: 9, nature: 'hors_bilan' });
  });

  it.each([
    ['211', 'Frais de développement'],
    ['4731', 'Mandants'],
    ['4732', 'Mandataires'],
    ['476', 'Charges constatées d’avance'],
    ['585', 'Virements de fonds'],
    ['7072', 'Commissions et courtages'],
  ])('porte le compte %s « %s » du SYSCOHADA révisé', (numero, intitule) => {
    expect(PLAN_DE_REFERENCE.find(([n]) => n === numero)?.[1]).toBe(intitule);
  });

  it('donne aux comptes de tiers leurs réglages de collectif', () => {
    const reference = comptesDuPlanDeReference();
    const de = (n: string) => reference.find((c) => c.numero === n)!;
    expect(de('4011')).toMatchObject({
      nature: 'fournisseur',
      collectif: true,
      lettrable: true,
      reportANouveau: 'detail',
    });
    expect(de('4111')).toMatchObject({ nature: 'client', collectif: true });
    expect(de('4731')).toMatchObject({
      nature: 'tiers',
      collectif: true,
      lettrable: true,
    });
    expect(de('5211')).toMatchObject({
      nature: 'banque',
      collectif: false,
      reportANouveau: 'solde',
    });
    expect(de('571')).toMatchObject({ nature: 'caisse' });
    expect(de('6011')).toMatchObject({
      nature: 'charge',
      reportANouveau: 'aucun',
    });
    expect(de('7061')).toMatchObject({
      nature: 'produit',
      reportANouveau: 'aucun',
    });
    expect(de('82')).toMatchObject({ nature: 'produit' });
    expect(de('81')).toMatchObject({ nature: 'charge' });
    expect(de('2811')).toMatchObject({ nature: 'amortissement' });
  });
});

describe('numéro de compte', () => {
  it('s’écrit sans espaces ni points', () => {
    expect(normaliserNumero(' 473 110 ')).toBe('473110');
    expect(normaliserNumero('471.100')).toBe('471100');
  });
  it.each([
    ['', /obligatoire/],
    ['47A1', /chiffres/],
    ['0471', /classe/],
    ['12345678901', /au plus 10/],
  ])('refuse « %s »', (numero, raison) => {
    expect(erreurFormatNumero(numero)).toMatch(raison);
  });
  it('se range sous le plus long compte qui le commence', () => {
    expect(parentDe('473110', plan)).toBe('4731');
    expect(parentDe('4731', plan)).toBe('473');
    expect(parentDe('521100', plan)).toBe('5211');
  });
});

describe('création d’un compte', () => {
  it('accepte un sous-compte rangé dans sa classe', () => {
    expect(erreurCreationCompte('473110', plan)).toBeNull();
  });
  it('refuse un doublon', () => {
    expect(erreurCreationCompte('4731', plan)).toMatch(/existe déjà/);
  });
  it('refuse une nouvelle classe', () => {
    expect(erreurCreationCompte('1', plan)).toMatch(/neuf classes/);
  });
  it('refuse un compte qui ne se range nulle part', () => {
    expect(erreurCreationCompte('473110', new Set(['1', '2']))).toMatch(
      /se ranger/,
    );
  });
  it('reprend les réglages de son numéro', () => {
    expect(parametresParDefaut('473110')).toEqual({
      nature: 'tiers',
      collectif: true,
      lettrable: true,
      reportANouveau: 'detail',
    });
  });
});

describe('suppression d’un compte', () => {
  it('accepte un compte jamais servi sans sous-compte', () => {
    expect(
      erreurSuppressionCompte({
        numero: '473110',
        mouvemente: false,
        sousComptes: 0,
      }),
    ).toBeNull();
  });
  it('refuse un compte mouvementé : il se met en sommeil', () => {
    expect(
      erreurSuppressionCompte({
        numero: '473110',
        mouvemente: true,
        sousComptes: 0,
      }),
    ).toMatch(/sommeil/);
  });
  it('refuse un compte qui a des sous-comptes, et une classe', () => {
    expect(
      erreurSuppressionCompte({
        numero: '4731',
        mouvemente: false,
        sousComptes: 1,
      }),
    ).toMatch(/sous-comptes/);
    expect(
      erreurSuppressionCompte({
        numero: '4',
        mouvemente: false,
        sousComptes: 0,
      }),
    ).toMatch(/classe/);
  });
});

describe('lecture d’un plan exporté (Sage, Excel)', () => {
  it('repère les colonnes par leur en-tête', () => {
    expect(colonnesDuPlan(['Type', 'N° compte', 'Intitulé'])).toEqual({
      numero: 1,
      intitule: 2,
      entete: true,
    });
    expect(colonnesDuPlan(['Numéro', 'Libellé'])).toEqual({
      numero: 0,
      intitule: 1,
      entete: true,
    });
    expect(colonnesDuPlan(['401100', 'Fournisseurs'])).toEqual({
      numero: 0,
      intitule: 1,
      entete: false,
    });
  });

  it('garde les comptes valides et explique chaque rejet', () => {
    const { comptes, rejets } = lireLignesDuPlan([
      ['N° compte', 'Intitulé'],
      ['401 100', 'Fournisseurs locaux'],
      ['', ''],
      ['ABC', 'Pas un numéro'],
      ['521100', ''],
      ['401100', 'Encore lui'],
      ['571100', 'Caisse siège'],
    ]);
    // Tous les numéros ont 6 chiffres : ce sont des numéros complétés par des zéros, lus sans eux.
    expect(comptes).toEqual([
      {
        ligne: 2,
        numero: '4011',
        intitule: 'Fournisseurs locaux',
        ecrit: '401100',
      },
      { ligne: 7, numero: '5711', intitule: 'Caisse siège', ecrit: '571100' },
    ]);
    expect(rejets.map((r) => [r.ligne, r.raison])).toEqual([
      [4, expect.stringMatching(/chiffres/)],
      [5, expect.stringMatching(/vide/)],
      [6, expect.stringMatching(/déjà plus haut/)],
    ]);
  });
});

describe('plan Sage à numéros de longueur fixe', () => {
  it('reconnaît la longueur fixe d’un plan exporté de Sage', () => {
    expect(longueurFixeDuPlan(['10000000', '40110000', '52110000'])).toBe(8);
    // Une ligne sur cinq de travers ne change rien.
    expect(
      longueurFixeDuPlan([
        '40110000',
        '41110000',
        '52110000',
        '57110000',
        '636000',
      ]),
    ).toBe(8);
    expect(
      longueurFixeDuPlan(['401', '4011', '411', '4731', '521']),
    ).toBeNull();
    expect(longueurFixeDuPlan(['40110000', '4011', '411', '4731'])).toBeNull();
    expect(longueurFixeDuPlan([])).toBeNull();
  });

  it('retire les zéros de remplissage en retrouvant le compte du plan', () => {
    const existants = new Set(['1', '10', '49', '490', '4011', '4731']);
    expect(numeroSansRemplissage('40110000', existants)).toBe('4011');
    expect(numeroSansRemplissage('47310000', existants)).toBe('4731');
    // 49000000 peut vouloir dire 49 ou 490 : le plus long qui existe l'emporte.
    expect(numeroSansRemplissage('49000000', existants)).toBe('490');
    // Jamais une classe : au moins deux chiffres.
    expect(numeroSansRemplissage('10000000', existants)).toBe('10');
    // Un compte nouveau se lit sans ses zéros, puis se range sous son parent.
    expect(numeroSansRemplissage('40811000', existants)).toBe('40811');
    // Les chiffres qui ne sont pas des zéros de fin restent.
    expect(numeroSansRemplissage('41100001', existants)).toBe('41100001');
    // Un numéro déjà dans le plan tel quel est gardé.
    expect(numeroSansRemplissage('40110000', new Set(['40110000']))).toBe(
      '40110000',
    );
  });

  it('lit un export Sage à 8 chiffres sous les comptes de référence', () => {
    const existants = new Set(['10', '101', '49', '490', '4011']);
    const { comptes, rejets, longueurFixe } = lireLignesDuPlan(
      [
        ['Compte', 'Intitulé'],
        ['10000000', 'Capital'],
        ['10100000', 'Capital social'],
        ['40110000', 'Fournisseurs'],
        ['49000000', 'Dépréciations des comptes fournisseurs'],
        ['49000000', 'Dépréciations des comptes fournisseurs (bis)'],
      ],
      existants,
    );
    expect(longueurFixe).toBe(8);
    expect(comptes.map((c) => [c.numero, c.ecrit])).toEqual([
      ['10', '10000000'],
      ['101', '10100000'],
      ['4011', '40110000'],
      ['490', '49000000'],
    ]);
    expect(rejets).toEqual([
      {
        ligne: 6,
        valeur: '49000000',
        raison:
          'Lu comme le compte 490, qui figure déjà plus haut dans le fichier.',
      },
    ]);
  });
});
