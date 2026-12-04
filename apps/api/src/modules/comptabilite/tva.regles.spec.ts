import {
  baseHorsTaxe,
  bornesMois,
  familleCompte,
  lignesLiquidation,
  moisAvant,
  moisEnLettres,
  montantTaxe,
  regrouperRetenues,
  syntheseTva,
} from './tva.regles';

const somme = (lignes: Array<{ debit: number; credit: number }>) =>
  lignes.reduce(
    (t, l) => ({ debit: t.debit + l.debit, credit: t.credit + l.credit }),
    { debit: 0, credit: 0 },
  );

describe('TVA et retenues : règles', () => {
  it('reconnaît les comptes de TVA et de retenue', () => {
    expect(familleCompte('4432')).toBe('collectee');
    expect(familleCompte('4452')).toBe('deductible');
    expect(familleCompte('4478')).toBe('retenue');
    expect(familleCompte('4441')).toBeNull();
    expect(familleCompte('706')).toBeNull();
  });

  it('borne le mois et nomme le précédent', () => {
    expect(bornesMois('2026-02')).toEqual({
      du: '2026-02-01',
      au: '2026-02-28',
    });
    expect(bornesMois('2028-02')?.au).toBe('2028-02-29');
    expect(bornesMois('2026-13')).toBeNull();
    expect(bornesMois('nov')).toBeNull();
    expect(moisAvant('2026-01')).toBe('2025-12');
    expect(moisAvant('2026-11')).toBe('2026-10');
    expect(moisEnLettres('2026-08')).toBe('août 2026');
  });

  it('lit la taxe dans le sens de sa famille, un avoir en négatif', () => {
    expect(montantTaxe('collectee', 0, 3_600_00)).toBe(3_600_00);
    expect(montantTaxe('collectee', 1_800_00, 0)).toBe(-1_800_00);
    expect(montantTaxe('deductible', 900_00, 0)).toBe(900_00);
    expect(montantTaxe('retenue', 0, 5_000_00)).toBe(5_000_00);
  });

  it('prend la base hors taxe dans les produits ou les charges de la pièce', () => {
    const vente = [
      { compteNumero: '4111', debit: 118_000_00, credit: 0 },
      { compteNumero: '7063', debit: 0, credit: 100_000_00 },
      { compteNumero: '4432', debit: 0, credit: 18_000_00 },
    ];
    expect(baseHorsTaxe('collectee', vente)).toBe(100_000_00);
    const achat = [
      { compteNumero: '6052', debit: 50_000_00, credit: 0 },
      { compteNumero: '2441', debit: 200_000_00, credit: 0 },
      { compteNumero: '4454', debit: 45_000_00, credit: 0 },
      { compteNumero: '4011', debit: 0, credit: 295_000_00 },
    ];
    expect(baseHorsTaxe('deductible', achat)).toBe(250_000_00);
    expect(baseHorsTaxe('collectee', achat)).toBe(0);
  });

  it('impute le crédit du mois précédent, puis donne la TVA due ou le crédit à reporter', () => {
    expect(
      syntheseTva({
        tvaCollectee: 36_000_00,
        tvaDeductible: 9_000_00,
        creditAnterieur: 5_000_00,
      }),
    ).toEqual({
      tvaCollectee: 36_000_00,
      tvaDeductible: 9_000_00,
      creditAnterieur: 5_000_00,
      tvaDue: 22_000_00,
      creditAReporter: 0,
    });
    const credit = syntheseTva({
      tvaCollectee: 3_000_00,
      tvaDeductible: 9_000_00,
      creditAnterieur: 1_000_00,
    });
    expect(credit.tvaDue).toBe(0);
    expect(credit.creditAReporter).toBe(7_000_00);
    // Un solde créditeur du compte de crédit n'est pas un crédit de TVA.
    expect(
      syntheseTva({ tvaCollectee: 100, tvaDeductible: 0, creditAnterieur: -50 })
        .creditAnterieur,
    ).toBe(0);
  });

  it('liquide la TVA due : 443 au débit, 445 et TVA due au crédit, équilibrée', () => {
    const lignes = lignesLiquidation({
      collectee: [
        { compteNumero: '4431', montant: 18_000_00 },
        { compteNumero: '4432', montant: 18_000_00 },
      ],
      deductible: [{ compteNumero: '4454', montant: 9_000_00 }],
      creditAnterieur: 5_000_00,
      compteDue: '4441',
      compteCredit: '4449',
      libelle: 'Liquidation',
    });
    expect(lignes.map((l) => [l.compteNumero, l.debit, l.credit])).toEqual([
      ['4431', 18_000_00, 0],
      ['4432', 18_000_00, 0],
      ['4454', 0, 9_000_00],
      ['4441', 0, 22_000_00],
      ['4449', 0, 5_000_00],
    ]);
    const t = somme(lignes);
    expect(t.debit).toBe(t.credit);
  });

  it('liquide un crédit de TVA : le nouveau crédit au débit, net de l’ancien', () => {
    const lignes = lignesLiquidation({
      collectee: [{ compteNumero: '4432', montant: 3_000_00 }],
      deductible: [{ compteNumero: '4452', montant: 9_000_00 }],
      creditAnterieur: 1_000_00,
      compteDue: '4441',
      compteCredit: '4449',
      libelle: 'Liquidation',
    });
    expect(lignes.map((l) => [l.compteNumero, l.debit, l.credit])).toEqual([
      ['4432', 3_000_00, 0],
      ['4452', 0, 9_000_00],
      ['4449', 6_000_00, 0],
    ]);
    const t = somme(lignes);
    expect(t.debit).toBe(t.credit);
  });

  it('solde aussi un avoir (TVA négative) et refuse un mois sans TVA', () => {
    const lignes = lignesLiquidation({
      collectee: [{ compteNumero: '4432', montant: -1_800_00 }],
      deductible: [],
      creditAnterieur: 0,
      compteDue: '4441',
      compteCredit: '4449',
      libelle: 'Liquidation',
    });
    expect(lignes.map((l) => [l.compteNumero, l.debit, l.credit])).toEqual([
      ['4432', 0, 1_800_00],
      ['4449', 1_800_00, 0],
    ]);
    expect(() =>
      lignesLiquidation({
        collectee: [],
        deductible: [],
        creditAnterieur: 0,
        compteDue: '4441',
        compteCredit: '4449',
        libelle: 'Liquidation',
      }),
    ).toThrow(/rien à liquider/);
  });

  it('regroupe les retenues par nature et par bénéficiaire, les anonymes en dernier', () => {
    const a = { code: 'FRS0001', intitule: 'Plomberie Diallo' };
    const b = { code: 'FRS0002', intitule: 'Électricité Sow' };
    const r = regrouperRetenues([
      { compteNumero: '4478', tiers: b, retenu: 5_000_00, verse: 0 },
      { compteNumero: '4478', tiers: null, retenu: 1_000_00, verse: 0 },
      { compteNumero: '4478', tiers: a, retenu: 2_000_00, verse: 0 },
      { compteNumero: '4478', tiers: a, retenu: 3_000_00, verse: 0 },
      { compteNumero: '4472', tiers: null, retenu: 0, verse: 4_000_00 },
    ]);
    expect(r.map((n) => [n.compteNumero, n.retenu, n.verse])).toEqual([
      ['4472', 0, 4_000_00],
      ['4478', 11_000_00, 0],
    ]);
    expect(
      r[1].beneficiaires.map((x) => [
        x.tiers?.code ?? null,
        x.retenu,
        x.lignes,
      ]),
    ).toEqual([
      ['FRS0001', 5_000_00, 2],
      ['FRS0002', 5_000_00, 1],
      [null, 1_000_00, 1],
    ]);
  });
});
