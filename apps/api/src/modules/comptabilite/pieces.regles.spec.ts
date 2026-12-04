import {
  centimes,
  depuisDecimal,
  erreurEquilibre,
  erreurJournalDeLaPiece,
  erreurLigne,
  erreurMotif,
  lignesContrePassees,
  montantLisible,
  numeroPiece,
  totaux,
  versDecimal,
  type CompteDeLigne,
  type LigneAControler,
} from './pieces.regles';

const charge: CompteDeLigne = {
  numero: '6052',
  classe: 6,
  aDesSousComptes: false,
  statut: 'actif',
  collectif: false,
  analytiqueObligatoire: false,
};
const fournisseurs: CompteDeLigne = {
  numero: '4011',
  classe: 4,
  aDesSousComptes: false,
  statut: 'actif',
  collectif: true,
  analytiqueObligatoire: false,
};

const ligne = (l: Partial<LigneAControler>): LigneAControler => ({
  compteNumero: '6052',
  compte: charge,
  tiersCode: null,
  tiers: null,
  sectionCode: null,
  section: null,
  debit: 10000,
  credit: 0,
  ...l,
});

describe('Pièces comptables — montants', () => {
  it('lit les montants saisis en centimes', () => {
    expect(centimes('150 000')).toBe(15_000_000);
    expect(centimes('150000,5')).toBe(15_000_050);
    expect(centimes('150000.05')).toBe(15_000_005);
    expect(centimes(1250)).toBe(125_000);
    expect(centimes('')).toBe(0);
    expect(centimes(null)).toBe(0);
  });

  it('refuse ce qui n’est pas un montant positif à deux décimales', () => {
    expect(centimes('-5')).toBeNull();
    expect(centimes('12,345')).toBeNull();
    expect(centimes('abc')).toBeNull();
    expect(centimes('99999999999999')).toBeNull();
  });

  it('passe des centimes à la colonne décimale et retour', () => {
    expect(versDecimal(15_000_005)).toBe('150000.05');
    expect(versDecimal(7)).toBe('0.07');
    expect(depuisDecimal('150000.05')).toBe(15_000_005);
  });

  it('additionne sans erreur d’arrondi', () => {
    const lignes = Array.from({ length: 10 }, () => ({ debit: 10, credit: 0 }));
    expect(totaux([...lignes, { debit: 0, credit: 100 }])).toEqual({
      debit: 100,
      credit: 100,
      ecart: 0,
    });
  });

  it('écrit les montants et les numéros lisiblement', () => {
    expect(montantLisible(150_000_000)).toBe('1 500 000 F');
    expect(montantLisible(1050)).toBe('10,50 F');
    expect(numeroPiece('HA', '2026', 12)).toBe('HA-2026-00012');
  });
});

describe('Pièces comptables — lignes', () => {
  it('accepte une ligne de charge simple', () => {
    expect(erreurLigne(ligne({}))).toBeNull();
  });

  it('exige un compte de détail, existant et actif', () => {
    expect(erreurLigne(ligne({ compte: null }))).toMatch(/n’existe pas/);
    expect(
      erreurLigne(ligne({ compte: { ...charge, aDesSousComptes: true } })),
    ).toMatch(/sous-comptes/);
    expect(
      erreurLigne(ligne({ compte: { ...charge, statut: 'sommeil' } })),
    ).toMatch(/sommeil/);
    expect(erreurLigne(ligne({ compte: { ...charge, classe: 9 } }))).toMatch(
      /classe 9/,
    );
  });

  it('veut un montant d’un seul côté', () => {
    expect(erreurLigne(ligne({ debit: 100, credit: 100 }))).toMatch(
      /pas aux deux/,
    );
    expect(erreurLigne(ligne({ debit: 0, credit: 0 }))).toMatch(
      /pas de montant/,
    );
    expect(erreurLigne(ligne({ debit: -1 }))).toMatch(/négatif/);
  });

  it('demande le tiers sur un compte collectif, et seulement là', () => {
    expect(
      erreurLigne(ligne({ compteNumero: '4011', compte: fournisseurs })),
    ).toMatch(/indiquez le tiers/);
    expect(
      erreurLigne(
        ligne({
          compteNumero: '4011',
          compte: fournisseurs,
          tiersCode: 'FRS00001',
          tiers: { code: 'FRS00001', statut: 'actif' },
        }),
      ),
    ).toBeNull();
    expect(
      erreurLigne(
        ligne({
          tiersCode: 'FRS00001',
          tiers: { code: 'FRS00001', statut: 'actif' },
        }),
      ),
    ).toMatch(/pas un compte de tiers/);
    expect(
      erreurLigne(
        ligne({
          compteNumero: '4011',
          compte: fournisseurs,
          tiersCode: 'FRS00009',
          tiers: null,
        }),
      ),
    ).toMatch(/n’existe pas/);
  });

  it('réserve la section aux classes 6 et 7, et l’exige quand le compte la demande', () => {
    const section = { code: 'LOC', statut: 'actif' };
    expect(erreurLigne(ligne({ sectionCode: 'LOC', section }))).toBeNull();
    expect(
      erreurLigne(
        ligne({
          compteNumero: '4011',
          compte: fournisseurs,
          tiersCode: 'FRS00001',
          tiers: { code: 'FRS00001', statut: 'actif' },
          sectionCode: 'LOC',
          section,
        }),
      ),
    ).toMatch(/classes 6 et 7/);
    expect(
      erreurLigne(
        ligne({ compte: { ...charge, analytiqueObligatoire: true } }),
      ),
    ).toMatch(/section analytique/);
    expect(
      erreurLigne(
        ligne({
          sectionCode: 'LOC',
          section: { code: 'LOC', statut: 'sommeil' },
        }),
      ),
    ).toMatch(/sommeil/);
  });
});

describe('Pièces comptables — la pièce', () => {
  it('refuse une pièce déséquilibrée et dit de combien', () => {
    expect(
      erreurEquilibre([
        { debit: 15_000_000, credit: 0 },
        { debit: 0, credit: 14_000_000 },
      ]),
    ).toBe(
      'La pièce n’est pas équilibrée : le débit dépasse le crédit de 10 000 F.',
    );
    expect(erreurEquilibre([{ debit: 100, credit: 0 }])).toMatch(/deux lignes/);
    expect(
      erreurEquilibre([
        { debit: 100, credit: 0 },
        { debit: 0, credit: 100 },
      ]),
    ).toBeNull();
  });

  it('fait passer une pièce de banque par le compte du journal', () => {
    const bq = {
      code: 'BQ1',
      type: 'tresorerie',
      statut: 'actif',
      compteNumero: '5211',
    };
    expect(erreurJournalDeLaPiece(bq, ['4011', '5211'])).toBeNull();
    expect(erreurJournalDeLaPiece(bq, ['4011', '6052'])).toMatch(/compte 5211/);
    expect(
      erreurJournalDeLaPiece({ ...bq, statut: 'sommeil' }, ['5211']),
    ).toMatch(/sommeil/);
    expect(
      erreurJournalDeLaPiece(
        {
          code: 'OD',
          type: 'operations_diverses',
          statut: 'actif',
          compteNumero: null,
        },
        ['6052'],
      ),
    ).toBeNull();
  });

  it('contre-passe en inversant débit et crédit', () => {
    const lignes = [
      { compteNumero: '6052', debit: 100, credit: 0 },
      { compteNumero: '4011', debit: 0, credit: 100 },
    ];
    expect(lignesContrePassees(lignes)).toEqual([
      { compteNumero: '6052', debit: 0, credit: 100 },
      { compteNumero: '4011', debit: 100, credit: 0 },
    ]);
  });

  it('exige le motif d’une contre-passation', () => {
    expect(erreurMotif('')).toMatch(/pourquoi/);
    expect(erreurMotif('Erreur de compte')).toBeNull();
  });
});
