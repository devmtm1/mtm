import {
  codeImmobilisation,
  compteAmortissementPropose,
  comptesProposes,
  cumulAu,
  erreurImmobilisation,
  finDuMois,
  lignesDotation,
  lignesSortie,
  moisEntre,
  moisSuivant,
  planAmortissement,
  planParAnnee,
} from './immobilisations.regles';

const F = (francs: number) => francs * 100;
const somme = (lignes: Array<{ debit: number; credit: number }>) =>
  lignes.reduce(
    (t, l) => ({ debit: t.debit + l.debit, credit: t.credit + l.credit }),
    {
      debit: 0,
      credit: 0,
    },
  );

describe('Immobilisations : règles', () => {
  it('compte les mois', () => {
    expect(moisSuivant('2026-12')).toBe('2027-01');
    expect(finDuMois('2028-02')).toBe('2028-02-29');
    expect(moisEntre('2026-11', '2027-02')).toEqual([
      '2026-11',
      '2026-12',
      '2027-01',
      '2027-02',
    ]);
    expect(moisEntre('2026-11', '2026-10')).toEqual([]);
    expect(codeImmobilisation(7)).toBe('IMM-0007');
  });

  it('amortit un véhicule de 14 500 000 F sur 5 ans : 241 667 F par mois, la somme égale la valeur', () => {
    const plan = planAmortissement({
      valeurOrigine: F(14_500_000),
      valeurResiduelle: 0,
      dureeMois: 60,
      debut: '2026-03',
    });
    expect(plan).toHaveLength(60);
    expect(plan[0]).toEqual({
      mois: '2026-03',
      dotation: F(241_667),
      cumul: F(241_667),
      vnc: F(14_258_333),
    });
    expect(plan.slice(0, 59).every((l) => l.dotation === F(241_667))).toBe(
      true,
    );
    // Le dernier mois prend l'écart.
    expect(plan[59]).toMatchObject({
      mois: '2031-02',
      dotation: F(241_647),
      vnc: 0,
    });
    expect(plan.reduce((t, l) => t + l.dotation, 0)).toBe(F(14_500_000));

    const annees = planParAnnee(plan);
    expect(annees.map((a) => [a.annee, a.mois, a.dotation / 100])).toEqual([
      ['2026', 10, 2_416_670],
      ['2027', 12, 2_900_004],
      ['2028', 12, 2_900_004],
      ['2029', 12, 2_900_004],
      ['2030', 12, 2_900_004],
      ['2031', 2, 483_314],
    ]);
    expect(cumulAu(plan, '2026-02')).toBe(0);
    expect(cumulAu(plan, '2026-12')).toBe(F(2_416_670));
    expect(cumulAu(plan, '2040-01')).toBe(F(14_500_000));
  });

  it('garde la valeur résiduelle, et n’amortit pas sans durée', () => {
    const plan = planAmortissement({
      valeurOrigine: F(1_000_000),
      valeurResiduelle: F(100_000),
      dureeMois: 7,
      debut: '2026-01',
    });
    expect(plan.reduce((t, l) => t + l.dotation, 0)).toBe(F(900_000));
    expect(plan.at(-1)?.vnc).toBe(F(100_000));
    expect(plan.every((l) => l.dotation % 100 === 0)).toBe(true);
    expect(
      planAmortissement({
        valeurOrigine: F(5_000_000),
        valeurResiduelle: 0,
        dureeMois: null,
        debut: '2026-01',
      }),
    ).toEqual([]);
  });

  it('propose les comptes du plan SYSCOHADA', () => {
    const plan = new Set(['2844', '2845', '2813', '284']);
    const existe = (n: string) => plan.has(n);
    expect(compteAmortissementPropose('2441', existe)).toBe('2844');
    expect(compteAmortissementPropose('2451', existe)).toBe('2845');
    expect(compteAmortissementPropose('2132', existe)).toBe('2813');
    expect(compteAmortissementPropose('2481', existe)).toBe('284');
    expect(compteAmortissementPropose('2211', existe)).toBeNull();
    expect(comptesProposes('2132')).toMatchObject({
      dotation: '6812',
      valeurSortie: '811',
    });
    expect(comptesProposes('2451')).toEqual({
      dotation: '6813',
      valeurSortie: '812',
      produitCession: '822',
      creanceCession: '4852',
    });
  });

  it('refuse une fiche incohérente', () => {
    const ok = {
      compteNumero: '2451',
      compteAmortissementNumero: '2845',
      compteDotationNumero: '6813',
      valeurOrigine: F(14_500_000),
      valeurResiduelle: 0,
      dureeMois: 60,
      dateAcquisition: '2026-03-02',
      dateMiseEnService: '2026-03-10',
      comptabiliseDepuis: '2026-03',
    };
    expect(erreurImmobilisation(ok)).toBeNull();
    expect(erreurImmobilisation({ ...ok, compteNumero: '2845' })).toMatch(
      /classe 2/,
    );
    expect(erreurImmobilisation({ ...ok, compteNumero: '6052' })).toMatch(
      /classe 2/,
    );
    expect(
      erreurImmobilisation({ ...ok, valeurResiduelle: F(14_500_000) }),
    ).toMatch(/résiduelle/);
    expect(
      erreurImmobilisation({ ...ok, dateMiseEnService: '2026-03-01' }),
    ).toMatch(/précéder/);
    expect(erreurImmobilisation({ ...ok, dureeMois: 0 })).toMatch(/mois/);
    expect(
      erreurImmobilisation({ ...ok, compteAmortissementNumero: '2451' }),
    ).toMatch(/28/);
    expect(
      erreurImmobilisation({ ...ok, compteDotationNumero: '6052' }),
    ).toMatch(/681/);
    expect(
      erreurImmobilisation({ ...ok, comptabiliseDepuis: '2026-02' }),
    ).toMatch(/mise en service/);
    // Un terrain : sans durée, ni compte d'amortissement ni de dotation.
    expect(
      erreurImmobilisation({
        ...ok,
        compteNumero: '2211',
        dureeMois: null,
        compteAmortissementNumero: null,
        compteDotationNumero: null,
      }),
    ).toBeNull();
  });

  it('passe la dotation : 681 au débit, 28 au crédit', () => {
    const l = lignesDotation({
      montant: F(241_667),
      compteDotation: '6813',
      compteAmortissement: '2845',
      section: 'STR',
      libelle: 'Dotation',
    });
    expect(
      l.map((x) => [x.compteNumero, x.debit, x.credit, x.section ?? null]),
    ).toEqual([
      ['6813', F(241_667), 0, 'STR'],
      ['2845', 0, F(241_667), null],
    ]);
    expect(
      lignesDotation({
        montant: 0,
        compteDotation: '6813',
        compteAmortissement: '2845',
        section: null,
        libelle: '',
      }),
    ).toEqual([]);
  });

  it('sort une immobilisation cédée : la valeur nette et les amortissements, le prix en produit', () => {
    const lignes = lignesSortie({
      valeurOrigine: F(14_500_000),
      cumulAmorti: F(4_833_340),
      prix: F(10_000_000),
      compteImmobilisation: '2451',
      compteAmortissement: '2845',
      compteValeurSortie: '812',
      compteProduit: '822',
      compteContrepartie: '4852',
      libelle: 'Cession',
    });
    expect(lignes.map((l) => [l.compteNumero, l.debit, l.credit])).toEqual([
      ['2845', F(4_833_340), 0],
      ['812', F(9_666_660), 0],
      ['2451', 0, F(14_500_000)],
      ['4852', F(10_000_000), 0],
      ['822', 0, F(10_000_000)],
    ]);
    const t = somme(lignes);
    expect(t.debit).toBe(t.credit);
  });

  it('met au rebut sans prix, et refuse des amortissements plus grands que la valeur', () => {
    const rebut = lignesSortie({
      valeurOrigine: F(300_000),
      cumulAmorti: F(300_000),
      prix: 0,
      compteImmobilisation: '2441',
      compteAmortissement: '2844',
      compteValeurSortie: '812',
      compteProduit: '822',
      compteContrepartie: null,
      libelle: 'Rebut',
    });
    expect(rebut.map((l) => [l.compteNumero, l.debit, l.credit])).toEqual([
      ['2844', F(300_000), 0],
      ['2441', 0, F(300_000)],
    ]);
    expect(() =>
      lignesSortie({
        valeurOrigine: F(100),
        cumulAmorti: F(200),
        prix: 0,
        compteImmobilisation: '2441',
        compteAmortissement: '2844',
        compteValeurSortie: '812',
        compteProduit: '822',
        compteContrepartie: null,
        libelle: '',
      }),
    ).toThrow(/dépassent/);
  });
});
