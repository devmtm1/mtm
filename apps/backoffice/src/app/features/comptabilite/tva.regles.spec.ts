import { refusLiquidation, resultatTva } from './tva.regles';

const synthese = (tvaDue: number, creditAReporter: number) => ({
  tvaCollectee: 0,
  tvaDeductible: 0,
  creditAnterieur: 0,
  tvaDue,
  creditAReporter,
});

describe('TVA : règles de l’écran', () => {
  it('dit si le mois donne de la TVA à payer, un crédit, ou rien', () => {
    expect(resultatTva(synthese(22000, 0))).toEqual({
      libelle: 'TVA due',
      montant: 22000,
      sens: 'due',
    });
    expect(resultatTva(synthese(0, 18000)).sens).toBe('credit');
    expect(resultatTva(synthese(0, 0)).sens).toBe('nul');
  });

  it('refuse une liquidation incomplète ou mal datée', () => {
    const base = {
      journalId: 'od',
      compteDue: '4441',
      compteCredit: '4449',
      date: '2026-11-30',
      du: '2026-11-01',
      au: '2026-11-30',
    };
    expect(refusLiquidation(base)).toBeNull();
    expect(refusLiquidation({ ...base, journalId: null })).toMatch(/journal/);
    expect(refusLiquidation({ ...base, compteCredit: null })).toMatch(/Choisissez/);
    expect(refusLiquidation({ ...base, compteCredit: '4441' })).toMatch(/différents/);
    expect(refusLiquidation({ ...base, compteDue: '4432' })).toMatch(/443, 445 ou 447/);
    expect(refusLiquidation({ ...base, date: '2026-12-01' })).toMatch(/dans le mois/);
  });
});
