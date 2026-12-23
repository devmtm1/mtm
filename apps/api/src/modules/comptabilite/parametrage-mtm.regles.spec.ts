import {
  COMPTES_MTM,
  REGLES_MTM,
  REGLES_SANS_CHOIX,
  ancetreUtilise,
  compter,
  numeroLibre,
  planifier,
  type EtatParametrage,
} from './parametrage-mtm.regles';

/** Les comptes du plan de référence sous lesquels se rangent les sous-comptes de MTM. */
const PLAN = [
  '1',
  '16',
  '165',
  '1652',
  '4',
  '40',
  '401',
  '4011',
  '4017',
  '41',
  '411',
  '4111',
  '42',
  '421',
  '4211',
  '422',
  '44',
  '443',
  '4432',
  '444',
  '4441',
  '4449',
  '445',
  '4451',
  '4452',
  '4454',
  '447',
  '4472',
  '4478',
  '47',
  '473',
  '4731',
  '5',
  '52',
  '521',
  '5211',
  '55',
  '552',
  '57',
  '571',
  '5711',
  '7',
  '70',
  '706',
  '7061',
  '707',
  '7072',
];

const etat = (options: Partial<EtatParametrage> = {}): EtatParametrage => ({
  comptes: new Map(PLAN.map((n) => [n, { statut: 'actif' }])),
  utilises: new Set(),
  collectifs: {},
  journaux: new Set(),
  sections: new Set(),
  taxes: new Map(),
  articles: new Set(),
  regles: new Map(),
  tresorerie: [],
  fournisseurDivers: false,
  ...options,
});

const trouver = (
  actions: ReturnType<typeof planifier>,
  domaine: string,
  cle: string,
) => actions.find((a) => a.domaine === domaine && a.cle === cle)!;

describe('paramétrage MTM : outils', () => {
  it('repère le compte utilisé qui deviendrait un compte de total', () => {
    const existants = new Set(['4', '44', '443', '4432']);
    expect(ancetreUtilise('443200', existants, new Set(['4432']))).toBe('4432');
    expect(ancetreUtilise('443200', existants, new Set(['443200']))).toBeNull();
    expect(ancetreUtilise('443200', existants, new Set())).toBeNull();
  });

  it('cherche un numéro libre de dix en dix, sans changer de parent', () => {
    expect(numeroLibre('521100', () => false)).toBe('521100');
    expect(numeroLibre('521100', (n) => n === '521100')).toBe('521110');
    expect(numeroLibre('552200', (n) => n !== '552290')).toBe('552290');
    expect(numeroLibre('521100', () => true)).toBeNull();
  });

  it('compte les actions par état', () => {
    expect(
      compter([{ etat: 'a_faire' }, { etat: 'a_faire' }, { etat: 'bloque' }]),
    ).toEqual({
      a_faire: 2,
      bloque: 1,
    });
  });

  it('ne laisse sans choix que les règles qui demandent un compte', () => {
    expect(REGLES_SANS_CHOIX).toContain('frais_transfert');
    expect(REGLES_SANS_CHOIX).toContain('vente_terrain');
    expect(REGLES_SANS_CHOIX).not.toContain('honoraires_gestion');
    expect(REGLES_SANS_CHOIX).not.toContain('depense');
  });
});

describe('paramétrage MTM : planification', () => {
  it('sur un plan vierge, prévoit tout ce qui a été choisi', () => {
    const actions = planifier(etat());
    expect(actions.filter((a) => a.etat === 'bloque')).toEqual([]);
    for (const c of COMPTES_MTM) {
      expect(trouver(actions, 'compte', c.numero).etat).toBe('a_faire');
    }
    expect(trouver(actions, 'taxe', 'TVA18')).toMatchObject({
      etat: 'a_faire',
      compteNumero: '443200',
    });
    expect(trouver(actions, 'collectif', 'proprietaire')).toMatchObject({
      etat: 'a_faire',
      compteNumero: '473100',
    });
    expect(trouver(actions, 'collectif', 'locataire').compteNumero).toBe(
      '411120',
    );
    for (const r of REGLES_MTM)
      expect(trouver(actions, 'regle', r.code).etat).toBe('a_faire');
    expect(trouver(actions, 'article', 'HONGES').etat).toBe('a_faire');
    expect(trouver(actions, 'fournisseur', 'Fournisseurs divers').etat).toBe(
      'a_faire',
    );
  });

  it('ne fixe aucun taux de retenue à la source', () => {
    const actions = planifier(etat());
    expect(
      actions.filter((a) => a.domaine === 'taxe').map((a) => a.cle),
    ).not.toContain('RAS');
    expect(
      actions.some(
        (a) => a.domaine === 'taxe' && a.compteNumero?.startsWith('447'),
      ),
    ).toBe(false);
  });

  it('ne touche à rien de ce qui est déjà réglé', () => {
    const actions = planifier(
      etat({
        comptes: new Map(
          [...PLAN, '706110', '7061'].map((n) => [n, { statut: 'actif' }]),
        ),
        collectifs: { proprietaire: '4731' },
        taxes: new Map([['TVA18', '443200']]),
        regles: new Map([
          ['honoraires_gestion', { compteNumero: '706110', taxeCode: 'TVA18' }],
        ]),
        journaux: new Set(['VT']),
        fournisseurDivers: true,
      }),
    );
    expect(trouver(actions, 'compte', '706110').etat).toBe('deja_fait');
    expect(trouver(actions, 'collectif', 'proprietaire')).toMatchObject({
      etat: 'deja_fait',
      raison: expect.stringMatching(/4731/),
    });
    expect(trouver(actions, 'taxe', 'TVA18').etat).toBe('deja_fait');
    expect(trouver(actions, 'regle', 'honoraires_gestion').etat).toBe(
      'deja_fait',
    );
    expect(trouver(actions, 'journal', 'VT').etat).toBe('deja_fait');
    expect(trouver(actions, 'journal', 'OD').etat).toBe('a_faire');
    expect(trouver(actions, 'fournisseur', 'Fournisseurs divers').etat).toBe(
      'deja_fait',
    );
  });

  it('ne crée pas un sous-compte sous un compte qui sert déjà, et bloque ce qui en dépend', () => {
    // Le code taxe d'essai TVA18 est sur 4432 : y créer 443200 casserait la taxe.
    const actions = planifier(
      etat({
        utilises: new Set(['4432']),
        taxes: new Map([['TVA18', '4432']]),
      }),
    );
    expect(trouver(actions, 'compte', '443200')).toMatchObject({
      etat: 'bloque',
      raison: expect.stringMatching(/4432 sert déjà/),
    });
    // La taxe existe déjà (sur 4432) : elle reste telle quelle, et les règles peuvent s'en servir.
    expect(trouver(actions, 'taxe', 'TVA18').etat).toBe('deja_fait');
    expect(trouver(actions, 'regle', 'honoraires_gestion').etat).toBe(
      'a_faire',
    );
  });

  it('bloque une règle dont le compte ne peut pas être créé', () => {
    const actions = planifier(etat({ utilises: new Set(['7061']) }));
    expect(trouver(actions, 'compte', '706110').etat).toBe('bloque');
    expect(trouver(actions, 'regle', 'honoraires_gestion')).toMatchObject({
      etat: 'bloque',
      raison: expect.stringMatching(/7061/),
    });
    expect(trouver(actions, 'article', 'HONGES').etat).toBe('bloque');
  });

  it('signale un compte en sommeil au lieu de s’en servir', () => {
    const comptes = new Map(PLAN.map((n) => [n, { statut: 'actif' }]));
    comptes.set('165200', { statut: 'sommeil' });
    const actions = planifier(etat({ comptes }));
    expect(trouver(actions, 'compte', '165200')).toMatchObject({
      etat: 'bloque',
      raison: expect.stringMatching(/sommeil/),
    });
    expect(trouver(actions, 'regle', 'caution').etat).toBe('bloque');
  });

  it('bloque un compte dont le parent manque au plan', () => {
    const actions = planifier(
      etat({ comptes: new Map([['4', { statut: 'actif' }]]) }),
    );
    expect(trouver(actions, 'compte', '706110')).toMatchObject({
      etat: 'bloque',
      raison: expect.stringMatching(/référentiel/),
    });
  });

  it('rattache Wave, Orange Money, les banques et la caisse, dans l’ordre des journaux', () => {
    const actions = planifier(
      etat({
        tresorerie: [
          {
            id: 'om',
            code: 'OM',
            nom: 'Orange Money',
            type: 'orange_money',
            actif: true,
            compteNumero: null,
          },
          {
            id: 'b2',
            code: 'SGBS',
            nom: 'Banque SGBS',
            type: 'banque',
            actif: true,
            compteNumero: null,
          },
          {
            id: 'b1',
            code: 'CBAO',
            nom: 'Banque CBAO',
            type: 'banque',
            actif: true,
            compteNumero: null,
          },
          {
            id: 'wave',
            code: 'WAVE',
            nom: 'Wave',
            type: 'wave',
            actif: true,
            compteNumero: null,
          },
          {
            id: 'cs',
            code: 'CAISSE',
            nom: 'Caisse siège',
            type: 'caisse',
            actif: true,
            compteNumero: null,
          },
          {
            id: 'off',
            code: 'OLD',
            nom: 'Ancienne banque',
            type: 'banque',
            actif: false,
            compteNumero: null,
          },
          {
            id: 'ok',
            code: 'BICIS',
            nom: 'BICIS',
            type: 'banque',
            actif: true,
            compteNumero: '521100',
          },
        ],
        comptes: new Map(
          [...PLAN, '521100'].map((n) => [n, { statut: 'actif' }]),
        ),
        utilises: new Set(['521100']),
      }),
    );
    const tresorerie = actions.filter((a) => a.domaine === 'tresorerie');
    expect(
      tresorerie.map((a) => [a.cle, a.compteNumero, a.creerCompte]),
    ).toEqual([
      ['wave', '552100', true],
      ['om', '552200', true],
      ['b1', '521110', true],
      ['b2', '521120', true],
      ['cs', '571100', true],
    ]);
  });

  it('reprend un compte de trésorerie qui existe sans servir', () => {
    const actions = planifier(
      etat({
        comptes: new Map(
          [...PLAN, '552100'].map((n) => [n, { statut: 'actif' }]),
        ),
        tresorerie: [
          {
            id: 'w',
            code: 'W',
            nom: 'Wave',
            type: 'wave',
            actif: true,
            compteNumero: null,
          },
        ],
      }),
    );
    expect(trouver(actions, 'tresorerie', 'w')).toMatchObject({
      compteNumero: '552100',
      creerCompte: false,
    });
  });

  it('ne crée pas le compte d’une banque sous une banque déjà suivie par son compte parent', () => {
    // 5211 suit déjà une banque : 521100 en ferait un compte de total.
    const actions = planifier(
      etat({
        utilises: new Set(['5211']),
        tresorerie: [
          {
            id: 'a',
            code: 'A',
            nom: 'Banque A',
            type: 'banque',
            actif: true,
            compteNumero: '5211',
          },
          {
            id: 'b',
            code: 'B',
            nom: 'Banque B',
            type: 'banque',
            actif: true,
            compteNumero: null,
          },
        ],
      }),
    );
    expect(trouver(actions, 'tresorerie', 'b').etat).toBe('bloque');
  });
});
