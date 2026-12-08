import { recouvre } from './echanges-sage';

describe('Échanges avec Sage', () => {
  const novembre = { du: '2026-11-01', au: '2026-11-30' };

  it('repère une période déjà exportée, pour ne pas l’importer deux fois dans Sage', () => {
    expect(recouvre({ ...novembre, journaux: null }, { ...novembre, journaux: ['VT'] })).toBe(true);
    expect(
      recouvre(
        { du: '2026-11-15', au: '2026-12-15', journaux: ['VT', 'BQE'] },
        { ...novembre, journaux: ['BQE'] },
      ),
    ).toBe(true);
  });

  it('laisse passer une autre période, ou d’autres journaux', () => {
    expect(
      recouvre(
        { du: '2026-12-01', au: '2026-12-31', journaux: null },
        { ...novembre, journaux: null },
      ),
    ).toBe(false);
    expect(recouvre({ ...novembre, journaux: ['VT'] }, { ...novembre, journaux: ['BQE'] })).toBe(
      false,
    );
  });
});
