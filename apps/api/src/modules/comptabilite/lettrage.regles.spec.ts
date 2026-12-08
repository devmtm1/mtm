import {
  codeLettrage,
  erreurLettrage,
  estSoldee,
  propositionsLettrage,
  tranche,
  ventilation,
  type LigneALettrer,
} from './lettrage.regles';

const ligne = (
  id: string,
  debit: number,
  credit: number,
  autres: Partial<LigneALettrer> = {},
): LigneALettrer => ({
  id,
  compteNumero: '411100',
  tiersId: 'LOC1',
  validee: true,
  dejaLettree: false,
  debit,
  credit,
  ...autres,
});
const lettrable = { lettrable: true };

describe('lettrage', () => {
  it('code les lettrages comme Sage', () => {
    expect(codeLettrage(1)).toBe('A');
    expect(codeLettrage(26)).toBe('Z');
    expect(codeLettrage(27)).toBe('AA');
    expect(codeLettrage(28, false)).toBe('ab');
  });

  it('n’est complet que si la sélection est soldée', () => {
    expect(estSoldee([ligne('a', 100, 0), ligne('b', 0, 100)])).toBe(true);
    expect(estSoldee([ligne('a', 100, 0), ligne('b', 0, 60)])).toBe(false);
  });

  it('refuse une sélection qui ne se lettre pas', () => {
    expect(erreurLettrage([ligne('a', 100, 0)], lettrable)).toMatch(
      /au moins deux/,
    );
    expect(
      erreurLettrage(
        [ligne('a', 100, 0), ligne('b', 0, 100, { tiersId: 'LOC2' })],
        lettrable,
      ),
    ).toMatch(/même tiers/);
    expect(
      erreurLettrage([ligne('a', 100, 0), ligne('b', 0, 100)], {
        lettrable: false,
      }),
    ).toMatch(/pas lettrable/);
    expect(
      erreurLettrage(
        [ligne('a', 100, 0), ligne('b', 0, 100, { validee: false })],
        lettrable,
      ),
    ).toMatch(/validées/);
    expect(
      erreurLettrage(
        [ligne('a', 100, 0), ligne('b', 0, 100, { dejaLettree: true })],
        lettrable,
      ),
    ).toMatch(/déjà lettrée/);
    expect(
      erreurLettrage([ligne('a', 100, 0), ligne('b', 50, 0)], lettrable),
    ).toMatch(/un débit et un crédit/);
    expect(
      erreurLettrage([ligne('a', 100, 0), ligne('b', 0, 60)], lettrable),
    ).toBeNull();
  });

  it('propose par référence, puis par montant', () => {
    const groupes = propositionsLettrage([
      {
        id: 'appel-nov',
        date: '2026-11-05',
        reference: 'B1 11/2026',
        debit: 250,
        credit: 0,
      },
      {
        id: 'enc-nov',
        date: '2026-11-07',
        reference: 'B1 11/2026',
        debit: 0,
        credit: 250,
      },
      {
        id: 'appel-dec',
        date: '2026-12-05',
        reference: 'B1 12/2026',
        debit: 250,
        credit: 0,
      },
      {
        id: 'vieux',
        date: '2026-01-05',
        reference: null,
        debit: 300,
        credit: 0,
      },
      {
        id: 'reglement',
        date: '2026-02-01',
        reference: 'CHQ 12',
        debit: 0,
        credit: 300,
      },
      {
        id: 'acompte',
        date: '2026-03-01',
        reference: null,
        debit: 0,
        credit: 99,
      },
    ]);
    expect(groupes).toEqual([
      ['appel-nov', 'enc-nov'],
      ['vieux', 'reglement'],
    ]);
  });
});

describe('balance âgée', () => {
  it('classe selon l’ancienneté', () => {
    expect(tranche(-1)).toBe('a_echoir');
    expect(tranche(0)).toBe('j0_30');
    expect(tranche(30)).toBe('j0_30');
    expect(tranche(31)).toBe('j31_60');
    expect(tranche(90)).toBe('j61_90');
    expect(tranche(91)).toBe('plus_90');
  });

  it('impute les règlements sur les plus anciennes et égale le solde', () => {
    const lignes = [
      { exigible: '2026-08-05', debit: 250, credit: 0 },
      { exigible: '2026-09-05', debit: 250, credit: 0 },
      { exigible: '2026-10-05', debit: 250, credit: 0 },
      { exigible: '2026-11-05', debit: 250, credit: 0 },
      { exigible: '2026-12-20', debit: 250, credit: 0 },
      { exigible: '2026-09-10', debit: 0, credit: 300 },
    ];
    const v = ventilation(lignes, '2026-12-04');
    expect(v).toEqual({
      a_echoir: 250,
      j0_30: 250,
      j31_60: 250,
      j61_90: 200,
      plus_90: 0,
    });
    const total = Object.values(v).reduce((t, x) => t + x, 0);
    expect(total).toBe(lignes.reduce((t, l) => t + l.debit - l.credit, 0));
  });

  it('garde le signe d’un tiers créditeur', () => {
    const v = ventilation(
      [
        { exigible: '2026-11-01', debit: 0, credit: 500 },
        { exigible: '2026-11-20', debit: 100, credit: 0 },
      ],
      '2026-12-04',
    );
    expect(v.j31_60).toBe(-400);
    expect(Object.values(v).reduce((t, x) => t + x, 0)).toBe(-400);
  });
});
