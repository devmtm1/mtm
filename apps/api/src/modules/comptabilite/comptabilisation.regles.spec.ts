import {
  CODES_REGLES,
  cleEvenement,
  codeRegleMouvement,
  codeRegleOperation,
  estAnnulation,
  lignesInversees,
  lignesOperation,
  messageErreur,
  sectionPour,
} from './comptabilisation.regles';

describe('Comptabilisation — règles', () => {
  it('donne une clé unique par opération et par nature d’événement', () => {
    expect(cleEvenement('operation_financiere', 'abc', 'validation')).toBe(
      'operation_financiere:validation:abc',
    );
    expect(cleEvenement('mouvement_fonds', 'abc', 'confirmation')).not.toBe(
      cleEvenement('operation_financiere', 'abc', 'confirmation'),
    );
  });

  it('choisit la règle d’une opération par son sens et sa nature', () => {
    expect(codeRegleOperation('depense', 'definitive')).toBe('depense');
    expect(codeRegleOperation('recette', null)).toBe('recette');
    expect(codeRegleOperation('depense', 'avance')).toBe('depense_avance');
    expect(codeRegleOperation('recette', 'remboursement')).toBe(
      'recette_remboursement',
    );
    for (const code of ['depense', 'depense_avance', 'recette_remboursement'])
      expect(CODES_REGLES).toContain(code);
  });

  it('traite en transfert tout mouvement entre deux comptes de trésorerie', () => {
    expect(codeRegleMouvement('remise_fonds', true, true)).toBe('transfert');
    expect(codeRegleMouvement('remise_fonds', false, true)).toBe(
      'remise_fonds',
    );
    expect(codeRegleMouvement('avance', true, false)).toBe('avance');
  });

  it('passe une dépense comptant : la charge au débit, la caisse au crédit', () => {
    const lignes = lignesOperation({
      sens: 'depense',
      montant: 118_000_00,
      libelle: 'Facture Senelec',
      tresorerie: { compteNumero: '5711', sectionCode: 'STR' },
      contrepartie: { compteNumero: '6052', sectionCode: 'STR' },
    });
    expect(lignes).toEqual([
      {
        compteNumero: '6052',
        tiersCode: null,
        sectionCode: 'STR',
        libelle: 'Facture Senelec',
        debit: 118_000_00,
        credit: 0,
      },
      // La section ne va jamais sur la caisse.
      {
        compteNumero: '5711',
        tiersCode: null,
        sectionCode: null,
        libelle: 'Facture Senelec',
        debit: 0,
        credit: 118_000_00,
      },
    ]);
  });

  it('passe une recette dans l’autre sens', () => {
    const [debit, credit] = lignesOperation({
      sens: 'recette',
      montant: 50_000_00,
      libelle: 'Honoraires',
      tresorerie: { compteNumero: '5211' },
      contrepartie: { compteNumero: '7061' },
    });
    expect(debit.compteNumero).toBe('5211');
    expect(credit.compteNumero).toBe('7061');
  });

  it('reconnaît une annulation : même montant, sens inverse', () => {
    const origine = { sens: 'depense', montant: 100 };
    expect(
      estAnnulation({ sens: 'recette', montant: 100, corrigeId: 'o' }, origine),
    ).toBe(true);
    expect(
      estAnnulation({ sens: 'recette', montant: 40, corrigeId: 'o' }, origine),
    ).toBe(false);
    expect(
      estAnnulation(
        { sens: 'recette', montant: 100, corrigeId: null },
        origine,
      ),
    ).toBe(false);
    expect(
      estAnnulation({ sens: 'recette', montant: 100, corrigeId: 'o' }, null),
    ).toBe(false);
  });

  it('inverse les lignes pour une contre-passation', () => {
    expect(
      lignesInversees([
        { debit: 5, credit: 0 },
        { debit: 0, credit: 5 },
      ]),
    ).toEqual([
      { debit: 0, credit: 5 },
      { debit: 5, credit: 0 },
    ]);
  });

  it('garde la section aux classes 6 et 7, et un message lisible', () => {
    expect(sectionPour('6052', 'STR')).toBe('STR');
    expect(sectionPour('4011', 'STR')).toBeNull();
    expect(messageErreur(new Error('Compte manquant.'))).toBe(
      'Compte manquant.',
    );
    expect(messageErreur(42)).toMatch(/inattendue/);
  });
});
