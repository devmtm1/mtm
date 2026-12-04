import {
  ecartsBalance,
  enSolde,
  erreurPeriodeEtat,
  ligneBalance,
  moisDe,
  soldesProgressifs,
  sousTotauxParClasse,
  totauxBalance,
  type MouvementsCompte,
} from './etats.regles';

/** Trois pièces équilibrées : une facture d'électricité, son règlement, un loyer encaissé. */
const MOUVEMENTS: MouvementsCompte[] = [
  {
    cle: '4011',
    avantDebit: 0,
    avantCredit: 118_000_00,
    periodeDebit: 118_000_00,
    periodeCredit: 95_000_00,
  },
  {
    cle: '6052',
    avantDebit: 118_000_00,
    avantCredit: 0,
    periodeDebit: 95_000_00,
    periodeCredit: 0,
  },
  {
    cle: '5711',
    avantDebit: 500_000_00,
    avantCredit: 0,
    periodeDebit: 0,
    periodeCredit: 118_000_00,
  },
  {
    cle: '4111',
    avantDebit: 0,
    avantCredit: 500_000_00,
    periodeDebit: 0,
    periodeCredit: 0,
  },
];

describe('États comptables — balance', () => {
  it('porte un solde du côté qui l’emporte', () => {
    expect(enSolde(100, 30)).toEqual({ debit: 70, credit: 0 });
    expect(enSolde(30, 100)).toEqual({ debit: 0, credit: 70 });
    expect(enSolde(50, 50)).toEqual({ debit: 0, credit: 0 });
  });

  it('calcule ouverture, mouvements et solde d’un compte', () => {
    expect(ligneBalance(MOUVEMENTS[0])).toEqual({
      cle: '4011',
      ouverture: { debit: 0, credit: 118_000_00 },
      mouvements: { debit: 118_000_00, credit: 95_000_00 },
      solde: { debit: 0, credit: 95_000_00 },
    });
  });

  it('est équilibrée colonne par colonne quand les pièces le sont', () => {
    const t = totauxBalance(MOUVEMENTS.map(ligneBalance));
    expect(t.ouverture.debit).toBe(t.ouverture.credit);
    expect(t.mouvements.debit).toBe(t.mouvements.credit);
    expect(t.solde.debit).toBe(t.solde.credit);
    expect(ecartsBalance(t)).toEqual([]);
  });

  it('dit quelle colonne ne s’équilibre pas', () => {
    const t = totauxBalance([
      ...MOUVEMENTS.map(ligneBalance),
      ligneBalance({
        cle: '6051',
        avantDebit: 0,
        avantCredit: 0,
        periodeDebit: 10,
        periodeCredit: 0,
      }),
    ]);
    expect(ecartsBalance(t)).toEqual([
      'dans les mouvements',
      'dans les soldes',
    ]);
  });

  it('sous-totalise par classe, dans l’ordre', () => {
    const parClasse = sousTotauxParClasse(MOUVEMENTS.map(ligneBalance));
    expect([...parClasse.keys()]).toEqual([4, 5, 6]);
    expect(parClasse.get(4)!.solde).toEqual({ debit: 0, credit: 595_000_00 });
  });
});

describe('États comptables — grand livre', () => {
  it('fait courir le solde depuis le report, et finit sur le solde de la balance', () => {
    const m = MOUVEMENTS[0];
    const lignes = soldesProgressifs(m.avantDebit - m.avantCredit, [
      { debit: 0, credit: 95_000_00 },
      { debit: 118_000_00, credit: 0 },
    ]);
    expect(lignes.map((l) => l.solde)).toEqual([-213_000_00, -95_000_00]);
    const b = ligneBalance(m);
    expect(lignes[lignes.length - 1].solde).toBe(
      b.solde.debit - b.solde.credit,
    );
  });
});

describe('États comptables — période', () => {
  const exercice = {
    code: '2026',
    debut: new Date('2026-01-01T00:00:00Z'),
    fin: new Date('2026-12-31T00:00:00Z'),
  };
  it('reste dans l’exercice, la fin après le début', () => {
    expect(
      erreurPeriodeEtat(
        new Date('2026-11-01T00:00:00Z'),
        new Date('2026-11-30T00:00:00Z'),
        exercice,
      ),
    ).toBeNull();
    expect(
      erreurPeriodeEtat(
        new Date('2026-11-30T00:00:00Z'),
        new Date('2026-11-01T00:00:00Z'),
        exercice,
      ),
    ).toMatch(/précède/);
    expect(
      erreurPeriodeEtat(
        new Date('2026-11-01T00:00:00Z'),
        new Date('2027-01-31T00:00:00Z'),
        exercice,
      ),
    ).toMatch(/exercice 2026/);
  });

  it('regroupe par mois pour le centralisateur', () => {
    expect(moisDe('2026-11-30')).toBe('2026-11');
  });
});
