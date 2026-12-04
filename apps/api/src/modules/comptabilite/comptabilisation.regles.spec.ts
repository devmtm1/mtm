import {
  CODES_REGLES,
  cleEvenement,
  codeRegleMouvement,
  codeRegleOperation,
  estAnnulation,
  honorairesGestion,
  lignesEncaissementLocatif,
  lignesInversees,
  lignesRestitutionCaution,
  netProprietaire,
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

  describe('gestion locative', () => {
    const solde = (lignes: { debit: number; credit: number }[]) =>
      lignes.reduce((t, l) => t + l.debit - l.credit, 0);

    it('retient 10 % d’honoraires hors taxe plus la TVA : le propriétaire garde 176 400 F sur 200 000 F', () => {
      const h = honorairesGestion(20_000_000, 10, 18);
      expect(h).toEqual({ ht: 2_000_000, tva: 360_000, ttc: 2_360_000 });
      expect(netProprietaire(20_000_000, h)).toBe(17_640_000);
    });

    it('crédite le propriétaire du loyer, le débite des honoraires, et solde le locataire', () => {
      const lignes = lignesEncaissementLocatif({
        montant: 20_000_000,
        libelle: 'Loyer de décembre',
        tresorerie: { compteNumero: '5711' },
        locataire: { compteNumero: '411100', tiersCode: 'LOC00001' },
        proprietaire: { compteNumero: '471100', tiersCode: 'PRO00001' },
        honoraires: {
          montants: honorairesGestion(20_000_000, 10, 18),
          produit: { compteNumero: '7061', sectionCode: 'LOC' },
          taxe: { compteNumero: '4432', sectionCode: 'LOC' },
        },
      });
      expect(solde(lignes)).toBe(0);
      const proprietaire = lignes.filter((l) => l.tiersCode === 'PRO00001');
      expect(-solde(proprietaire)).toBe(17_640_000);
      expect(solde(lignes.filter((l) => l.tiersCode === 'LOC00001'))).toBe(0);
      // La section ne va que sur le produit, pas sur la TVA.
      expect(lignes.find((l) => l.compteNumero === '7061')?.sectionCode).toBe(
        'LOC',
      );
      expect(
        lignes.find((l) => l.compteNumero === '4432')?.sectionCode,
      ).toBeNull();
    });

    it('n’écrit pas d’honoraires à un taux nul, ni de TVA sans taxe', () => {
      const sans = lignesEncaissementLocatif({
        montant: 5_000_000,
        libelle: 'Séjour',
        tresorerie: { compteNumero: '5711' },
        proprietaire: { compteNumero: '471100', tiersCode: 'PRO00001' },
        honoraires: {
          montants: honorairesGestion(5_000_000, 0, 18),
          produit: { compteNumero: '7061' },
          taxe: null,
        },
      });
      expect(sans).toHaveLength(2);
      const horsTaxe = lignesEncaissementLocatif({
        montant: 5_000_000,
        libelle: 'Séjour',
        tresorerie: { compteNumero: '5711' },
        proprietaire: { compteNumero: '471100', tiersCode: 'PRO00001' },
        honoraires: {
          montants: honorairesGestion(5_000_000, 10, 0),
          produit: { compteNumero: '7061' },
          taxe: null,
        },
      });
      expect(horsTaxe).toHaveLength(4);
      expect(solde(horsTaxe)).toBe(0);
    });

    it('restitue une caution en partageant entre ce qui est rendu et ce qui est retenu', () => {
      const lignes = lignesRestitutionCaution({
        caution: 10_000_000,
        retenue: 2_500_000,
        libelle: 'Caution du séjour SJ-2026-0001',
        compteCaution: { compteNumero: '1651' },
        tresorerie: { compteNumero: '5711' },
        retenueCompte: { compteNumero: '471100', tiersCode: 'PRO00001' },
      });
      expect(lignes.map((l) => [l.compteNumero, l.debit, l.credit])).toEqual([
        ['1651', 10_000_000, 0],
        ['5711', 0, 7_500_000],
        ['471100', 0, 2_500_000],
      ]);
      const toutRetenu = lignesRestitutionCaution({
        caution: 10_000_000,
        retenue: 10_000_000,
        libelle: 'Caution',
        compteCaution: { compteNumero: '1651' },
        tresorerie: null,
        retenueCompte: { compteNumero: '7088' },
      });
      expect(toutRetenu).toHaveLength(2);
    });
  });
});
