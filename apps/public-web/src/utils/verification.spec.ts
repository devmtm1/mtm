import { describe, expect, it } from 'vitest';
import { estVerifie } from './verification';

describe('estVerifie', () => {
  it('reconnaît un bien vérifié', () => {
    expect(estVerifie('Vérifié')).toBe(true);
    expect(estVerifie('verifie')).toBe(true);
    expect(estVerifie('Vérifiée par MTM')).toBe(true);
  });

  it("n'accorde pas la mention aux biens non vérifiés ou en cours", () => {
    expect(estVerifie('Non vérifié')).toBe(false);
    expect(estVerifie('En cours de vérification')).toBe(false);
    expect(estVerifie('En cours')).toBe(false);
    expect(estVerifie('À vérifier')).toBe(false);
    expect(estVerifie('')).toBe(false);
    expect(estVerifie(null)).toBe(false);
  });
});
