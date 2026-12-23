import { describe, expect, it } from 'vitest';
import { ceBien, duBien, leBien } from './bienLabels';

describe('noms du bien selon sa nature', () => {
  it('accorde le bouton de réservation avec la nature du bien', () => {
    expect(ceBien('terrain')).toBe('ce terrain');
    expect(ceBien('villa')).toBe('cette villa');
    expect(ceBien('appartement')).toBe('cet appartement');
    expect(ceBien('inconnu')).toBe('ce bien');
    expect(ceBien(null)).toBe('ce bien');
  });

  it('accorde les sujets de message', () => {
    expect(duBien('villa')).toBe('de la villa');
    expect(leBien('villa')).toBe('la villa');
    expect(leBien('terrain')).toBe('le terrain');
    expect(duBien(undefined)).toBe('du bien');
  });
});
