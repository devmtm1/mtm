import {
  erreurArticle,
  erreurCode,
  erreurJournal,
  erreurRattachementCategorie,
  erreurRattachementTresorerie,
  erreurTaxe,
  normaliserCode,
  proposerCodeJournal,
  type CompteVise,
} from './referentiels.regles';

const compte = (
  numero: string,
  options: Partial<CompteVise> = {},
): CompteVise => ({
  numero,
  classe: Number(numero[0]),
  aDesSousComptes: false,
  statut: 'actif',
  ...options,
});

describe('codes des référentiels', () => {
  it('met le code en majuscules, sans espaces', () => {
    expect(normaliserCode(' bq 1 ')).toBe('BQ1');
  });

  it('refuse un code vide, accentué ou trop long', () => {
    expect(erreurCode('')).toMatch(/obligatoire/);
    expect(erreurCode('CAÉ')).toMatch(/lettres sans accent/);
    expect(erreurCode('BQ-1')).toMatch(/lettres sans accent/);
    expect(erreurCode('JOURNAL')).toMatch(/6 caractères/);
    expect(erreurCode('BQ1')).toBeNull();
  });
});

describe('journaux', () => {
  it('un journal de trésorerie a forcément un compte de classe 5', () => {
    expect(erreurJournal('tresorerie', null, null)).toMatch(/classe 5/);
    expect(erreurJournal('tresorerie', '4011', compte('4011'))).toMatch(
      /classe 5 : 4011 est en classe 4/,
    );
    expect(erreurJournal('tresorerie', '5211', compte('5211'))).toBeNull();
  });

  it('refuse un compte de total, en sommeil ou absent du plan', () => {
    expect(
      erreurJournal(
        'tresorerie',
        '521',
        compte('521', { aDesSousComptes: true }),
      ),
    ).toMatch(/regroupe des sous-comptes/);
    expect(
      erreurJournal(
        'tresorerie',
        '5211',
        compte('5211', { statut: 'sommeil' }),
      ),
    ).toMatch(/en sommeil/);
    expect(erreurJournal('tresorerie', '5299', null)).toMatch(/n’existe pas/);
  });

  it('un journal d’achats, de ventes ou d’opérations diverses n’a pas de compte', () => {
    expect(erreurJournal('ventes', null, null)).toBeNull();
    expect(erreurJournal('achats', '5211', compte('5211'))).toMatch(
      /Seul un journal de trésorerie/,
    );
  });

  it('propose le premier code libre selon le type du compte de trésorerie', () => {
    expect(proposerCodeJournal('banque', new Set())).toBe('BQ1');
    expect(proposerCodeJournal('banque', new Set(['BQ1', 'BQ2']))).toBe('BQ3');
    expect(proposerCodeJournal('wave', new Set(['MM1']))).toBe('MM2');
    expect(proposerCodeJournal('orange_money', new Set())).toBe('MM1');
    expect(proposerCodeJournal('caisse', new Set())).toBe('CA1');
    expect(proposerCodeJournal('autre', new Set())).toBe('TR1');
  });
});

describe('codes taxes', () => {
  it('une taxe a forcément un compte de classe 4', () => {
    expect(erreurTaxe(18, '4432', compte('4432'))).toBeNull();
    expect(erreurTaxe(18, '7061', compte('7061'))).toMatch(
      /Une taxe demande un compte de classe 4/,
    );
  });

  it('refuse un taux hors de 0 à 100 ou à plus de deux décimales', () => {
    expect(erreurTaxe(-1, '4432', compte('4432'))).toMatch(/entre 0 et 100/);
    expect(erreurTaxe(101, '4432', compte('4432'))).toMatch(/entre 0 et 100/);
    expect(erreurTaxe(Number.NaN, '4432', compte('4432'))).toMatch(
      /entre 0 et 100/,
    );
    expect(erreurTaxe(2.555, '4432', compte('4432'))).toMatch(/deux décimales/);
    expect(erreurTaxe(0, '4432', compte('4432'))).toBeNull();
    expect(erreurTaxe(2.5, '4432', compte('4432'))).toBeNull();
  });
});

describe('rattachements', () => {
  it('une dépense va en classe 6, une recette en classe 7', () => {
    expect(
      erreurRattachementCategorie('depense', '6222', compte('6222')),
    ).toBeNull();
    expect(
      erreurRattachementCategorie('depense', '7061', compte('7061')),
    ).toMatch(/Une catégorie de dépense demande un compte de classe 6/);
    expect(
      erreurRattachementCategorie('recette', '7061', compte('7061')),
    ).toBeNull();
    expect(
      erreurRattachementCategorie('recette', '6222', compte('6222')),
    ).toMatch(/classe 7/);
  });

  it('un compte de trésorerie de l’ERP suit un compte de classe 5', () => {
    expect(erreurRattachementTresorerie('5711', compte('5711'))).toBeNull();
    expect(erreurRattachementTresorerie('4711', compte('4711'))).toMatch(
      /classe 5/,
    );
  });
});

describe('articles', () => {
  it('un article facturé va en classe 7, avec une TVA collectée', () => {
    expect(erreurArticle('7061', compte('7061'), null)).toBeNull();
    expect(erreurArticle('7061', compte('7061'), 'tva_collectee')).toBeNull();
    expect(erreurArticle('7061', compte('7061'), 'tva_deductible')).toMatch(
      /TVA collectée/,
    );
    expect(erreurArticle('6222', compte('6222'), null)).toMatch(/classe 7/);
  });
});
