import {
  dotationMensuelle,
  dureeEnLettres,
  refusSortie,
  resultatCession,
} from './immobilisations.regles';

describe('Immobilisations : règles de l’écran', () => {
  it('dit la durée en lettres', () => {
    expect(dureeEnLettres(60)).toBe('5 ans');
    expect(dureeEnLettres(42)).toBe('3 ans et 6 mois');
    expect(dureeEnLettres(12)).toBe('1 an');
    expect(dureeEnLettres(8)).toBe('8 mois');
    expect(dureeEnLettres(null)).toBe('ne s’amortit pas');
  });

  it('annonce la dotation mensuelle comme l’API', () => {
    expect(dotationMensuelle(14_500_000, 0, 60)).toBe(241_667);
    expect(dotationMensuelle(1_000_000, 100_000, 36)).toBe(25_000);
    expect(dotationMensuelle(5_000_000, 0, null)).toBe(0);
  });

  it('calcule la plus ou moins-value d’une cession', () => {
    expect(resultatCession(12_000_000, 13_049_998)).toEqual({
      montant: -1_049_998,
      libelle: 'Moins-value',
    });
    expect(resultatCession(500_000, 0).libelle).toBe('Plus-value');
  });

  it('refuse une sortie incomplète', () => {
    const ok = {
      type: 'cession' as const,
      date: '2026-08-15',
      dateAcquisition: '2026-03-02',
      prix: 12_000_000,
      motif: 'Vendu',
      journalId: 'od',
    };
    expect(refusSortie(ok)).toBeNull();
    expect(refusSortie({ ...ok, journalId: null })).toMatch(/journal/);
    expect(refusSortie({ ...ok, date: '2026-01-01' })).toMatch(/précéder/);
    expect(refusSortie({ ...ok, prix: null })).toMatch(/prix/);
    expect(refusSortie({ ...ok, type: 'rebut', prix: null })).toBeNull();
    expect(refusSortie({ ...ok, motif: ' ' })).toMatch(/pourquoi/);
  });
});
