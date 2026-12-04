import type { LigneALettrer } from '../../core/services/api/comptabilite-api.service';
import { selectionLettrage } from './lettrage.regles';

const ligne = (id: string, debit: number, credit: number, lettre = false): LigneALettrer => ({
  id,
  date: '2026-11-01',
  echeance: null,
  pieceId: `p-${id}`,
  piece: null,
  reference: null,
  libelle: id,
  debit,
  credit,
  lettrage: lettre ? { id: `l-${id}`, code: 'A', complet: true } : null,
});

const lignes = [
  ligne('appel', 100_000, 0),
  ligne('acompte', 0, 40_000),
  ligne('solde', 0, 60_000),
  ligne('autre', 100_000, 0),
  ligne('deja', 0, 100_000, true),
];

describe('lettrage — la sélection', () => {
  it('est soldée quand les débits égalent les crédits', () => {
    expect(selectionLettrage(lignes, new Set(['appel', 'acompte', 'solde']))).toEqual({
      lignes: 3,
      debit: 100_000,
      credit: 100_000,
      ecart: 0,
      refus: null,
    });
  });

  it('peut être lettrée partiellement quand elle ne l’est pas', () => {
    const s = selectionLettrage(lignes, new Set(['appel', 'acompte']));
    expect(s.ecart).toBe(60_000);
    expect(s.refus).toBeNull();
  });

  it('refuse une seule ligne, deux débits, ou une ligne déjà lettrée', () => {
    expect(selectionLettrage(lignes, new Set(['appel'])).refus).toMatch(/deux lignes/);
    expect(selectionLettrage(lignes, new Set(['appel', 'autre'])).refus).toMatch(
      /débit et un crédit/,
    );
    expect(selectionLettrage(lignes, new Set(['autre', 'deja'])).refus).toMatch(/déjà lettrée/);
  });

  it('compte au centime près', () => {
    const s = selectionLettrage(
      [ligne('a', 0.1, 0), ligne('b', 0.2, 0), ligne('c', 0, 0.3)],
      new Set(['a', 'b', 'c']),
    );
    expect(s.ecart).toBe(0);
  });
});
