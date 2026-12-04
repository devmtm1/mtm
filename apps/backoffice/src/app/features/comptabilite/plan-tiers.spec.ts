import { describe, expect, it } from 'vitest';
import { conditionsEnTexte } from './plan-tiers';
import { lienFiche } from './tiers-fiche';

describe('plan tiers', () => {
  it('résume les conditions de règlement en une ligne', () => {
    expect(conditionsEnTexte({ delaiReglementJours: 30, libelleModeReglement: 'Virement' })).toBe(
      '30 j · Virement',
    );
    expect(conditionsEnTexte({ delaiReglementJours: 0, libelleModeReglement: null })).toBe('0 j');
    expect(conditionsEnTexte({ delaiReglementJours: null, libelleModeReglement: null })).toBeNull();
  });

  it('ouvre la fiche du tiers dans l’ERP', () => {
    expect(lienFiche({ type: 'locataire', id: 'l1', reference: null })).toEqual([
      '/locatif/locataires',
      'l1',
    ]);
    expect(lienFiche({ type: 'proprietaire', id: 'p1', reference: 'PRO-2026-0001' })).toEqual([
      '/proprietaires',
      'p1',
    ]);
    expect(lienFiche({ type: 'fournisseur', id: 'f1', reference: null })).toBeNull();
    expect(lienFiche(null)).toBeNull();
  });
});
