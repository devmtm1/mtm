import { dateLongue, dernierJour } from './exercices';

describe('Exercices comptables — dates', () => {
  it('prend le dernier jour du mois choisi', () => {
    expect(dernierJour('2026-12')).toBe('2026-12-31');
    expect(dernierJour('2026-02')).toBe('2026-02-28');
    expect(dernierJour('2028-02')).toBe('2028-02-29');
    expect(dernierJour('2026-04')).toBe('2026-04-30');
  });

  it('écrit les bornes en toutes lettres', () => {
    expect(dateLongue('2026-01-01')).toBe('1er janvier 2026');
    expect(dateLongue('2026-12-31')).toBe('31 décembre 2026');
  });
});
