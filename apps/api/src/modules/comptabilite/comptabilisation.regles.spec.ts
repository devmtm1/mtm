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
  commissionDuPaiement,
  derniereVersion,
  lignesDepense,
  lignesEncaissementDirect,
  lignesFacture,
  lignesReglementAvecFrais,
  partTaxeComprise,
  typeVersion,
  typesNouvelleVersion,
  versionAnnulee,
  versionCaduque,
  versionDe,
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
    expect(codeRegleOperation('depense', 'frais_proprietaire')).toBe(
      'depense_frais_proprietaire',
    );
    expect(codeRegleOperation('recette', 'frais_proprietaire')).toBe(
      'recette_frais_proprietaire',
    );
    for (const code of [
      'recette_frais_proprietaire',
      'depense',
      'depense_avance',
      'recette_remboursement',
      'depense_frais_proprietaire',
    ])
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

  describe('ventes, démarches et construction (étape 9)', () => {
    const solde = (l: { debit: number; credit: number }[]) =>
      l.reduce((t, x) => t + x.debit - x.credit, 0);

    it('numérote les versions d’une opération qui se corrige', () => {
      expect(typeVersion('validation', 1)).toBe('validation');
      expect(typeVersion('validation', 3)).toBe('validation-3');
      expect(versionDe('validation', 'validation')).toBe(1);
      expect(versionDe('validation-2', 'validation')).toBe(2);
      expect(versionDe('annulation-1', 'validation')).toBeNull();
      expect(versionAnnulee('annulation-2')).toBe(2);
      expect(derniereVersion([], 'validation')).toBe(0);
      expect(typesNouvelleVersion([], 'encaissement')).toEqual([
        'encaissement',
      ]);
      expect(typesNouvelleVersion(['encaissement'], 'encaissement')).toEqual([
        'annulation-1',
        'encaissement-2',
      ]);
      // Rejetée puis revalidée : la première est déjà annulée.
      expect(
        typesNouvelleVersion(['validation', 'annulation-1'], 'validation'),
      ).toEqual(['validation-2']);
    });

    it('ne comptabilise pas une version remplacée ou annulée', () => {
      const types = ['encaissement', 'annulation-1', 'encaissement-2'];
      expect(versionCaduque(types, 'encaissement', 1)).toBe(true);
      expect(versionCaduque(types, 'encaissement', 2)).toBe(false);
      expect(
        versionCaduque(['validation', 'annulation-1'], 'validation', 1),
      ).toBe(true);
    });

    it('sépare un montant taxe comprise en hors taxe et TVA', () => {
      expect(partTaxeComprise(11_800_000, 18)).toEqual({
        ht: 10_000_000,
        tva: 1_800_000,
        ttc: 11_800_000,
      });
      expect(partTaxeComprise(500_000, 0)).toEqual({
        ht: 500_000,
        tva: 0,
        ttc: 500_000,
      });
    });

    it('répartit la commission sur les paiements sans perdre un franc', () => {
      // 10 000 000 F, commission 1 000 000 F, payés en trois fois.
      const c = { commission: 100_000_000, prixVente: 1_000_000_000 };
      const parts = [
        commissionDuPaiement({ ...c, encaisseAvant: 0, montant: 333_333_300 }),
        commissionDuPaiement({
          ...c,
          encaisseAvant: 333_333_300,
          montant: 333_333_300,
        }),
        commissionDuPaiement({
          ...c,
          encaisseAvant: 666_666_600,
          montant: 333_333_400,
        }),
      ];
      expect(parts.reduce((t, x) => t + x, 0)).toBe(100_000_000);
      parts.forEach((p) => expect(p % 100).toBe(0));
      expect(
        commissionDuPaiement({
          commission: 0,
          prixVente: 1,
          encaisseAvant: 0,
          montant: 1,
        }),
      ).toBe(0);
    });

    it('écrit le paiement d’un client de MTM : client soldé, produit et TVA', () => {
      const lignes = lignesEncaissementDirect({
        montant: 11_800_000,
        libelle: 'Paiement',
        tresorerie: { compteNumero: '5711' },
        client: { compteNumero: '411100', tiersCode: 'CLI00001' },
        produit: {
          montants: partTaxeComprise(11_800_000, 18),
          produit: { compteNumero: '7011', sectionCode: 'VEN' },
          taxe: { compteNumero: '4432' },
        },
      });
      expect(lignes.map((l) => [l.compteNumero, l.debit, l.credit])).toEqual([
        ['5711', 11_800_000, 0],
        ['411100', 0, 11_800_000],
        ['411100', 11_800_000, 0],
        ['7011', 0, 10_000_000],
        ['4432', 0, 1_800_000],
      ]);
      expect(lignes[3].sectionCode).toBe('VEN');
      expect(solde(lignes)).toBe(0);
    });

    it('écrit une facture, et un règlement avec ses frais de transfert', () => {
      const facture = lignesFacture({
        libelle: 'Facture',
        client: { compteNumero: '411100', tiersCode: 'CLI00002' },
        produit: {
          montants: partTaxeComprise(5_900_000, 18),
          produit: { compteNumero: '7063' },
          taxe: { compteNumero: '4432' },
        },
      });
      expect(facture.map((l) => [l.compteNumero, l.debit, l.credit])).toEqual([
        ['411100', 5_900_000, 0],
        ['7063', 0, 5_000_000],
        ['4432', 0, 900_000],
      ]);
      const reglement = lignesReglementAvecFrais({
        envoye: 5_900_000,
        frais: 59_000,
        libelle: 'Règlement',
        tresorerie: { compteNumero: '5211' },
        client: { compteNumero: '411100', tiersCode: 'CLI00002' },
        compteFrais: { compteNumero: '6318' },
      });
      expect(reglement.map((l) => [l.compteNumero, l.debit, l.credit])).toEqual(
        [
          ['5211', 5_841_000, 0],
          ['6318', 59_000, 0],
          ['411100', 0, 5_900_000],
        ],
      );
      expect(solde(reglement)).toBe(0);
    });

    it('fait passer une dépense de chantier par le fournisseur quand il est connu', () => {
      const base = {
        montant: 2_000_000,
        libelle: 'Ciment',
        charge: { compteNumero: '6041', sectionCode: 'CON' },
        tresorerie: { compteNumero: '5711' },
      };
      expect(lignesDepense({ ...base, fournisseur: null })).toHaveLength(2);
      const avec = lignesDepense({
        ...base,
        fournisseur: { compteNumero: '401100', tiersCode: 'FRS00001' },
      });
      expect(avec.map((l) => [l.compteNumero, l.debit, l.credit])).toEqual([
        ['6041', 2_000_000, 0],
        ['401100', 0, 2_000_000],
        ['401100', 2_000_000, 0],
        ['5711', 0, 2_000_000],
      ]);
    });
  });
});
