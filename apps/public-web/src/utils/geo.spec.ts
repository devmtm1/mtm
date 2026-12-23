import { describe, expect, it } from 'vitest';
import { dansLeSenegal } from './geo';

describe('dansLeSenegal', () => {
  it('accepte un point à Dakar ou à Ndayane', () => {
    expect(dansLeSenegal(14.7167, -17.4677)).toBe(true);
    expect(dansLeSenegal(14.55, -17.1)).toBe(true);
  });

  it('écarte un point hors du pays ou des coordonnées absentes', () => {
    expect(dansLeSenegal(14.55, 17.1)).toBe(false); // signe de la longitude oublié : Tchad
    expect(dansLeSenegal(-17.1, 14.55)).toBe(false); // latitude et longitude inversées
    expect(dansLeSenegal(null, -17.1)).toBe(false);
    expect(dansLeSenegal(Number.NaN, -17.1)).toBe(false);
  });
});
