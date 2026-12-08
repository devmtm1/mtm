import { describe, expect, it } from 'vitest';
import {
  ecrireMontant,
  lireMontant,
  montantPourApi,
  soldeAProposer,
  totauxSaisie,
} from './saisie.regles';

describe('Saisie des pièces — montants', () => {
  it('lit ce que tape la comptable', () => {
    expect(lireMontant('150 000')).toBe(15_000_000);
    expect(lireMontant('150000,5')).toBe(15_000_050);
    expect(lireMontant('')).toBe(0);
    expect(lireMontant('-3')).toBeNull();
    expect(lireMontant('1,234')).toBeNull();
  });

  it('écrit les montants à la française, et pour l’API', () => {
    expect(ecrireMontant(15_000_050)).toBe('150 000,50');
    expect(ecrireMontant(0)).toBe('');
    expect(montantPourApi(15_000_050)).toBe('150000,50');
    expect(montantPourApi(11_800_000)).toBe('118000');
  });
});

describe('Saisie des pièces — équilibre', () => {
  it('fait les totaux et repère un montant illisible', () => {
    expect(
      totauxSaisie([
        { debit: '118 000', credit: '' },
        { debit: '', credit: '100000' },
      ]),
    ).toEqual({ debit: 11_800_000, credit: 10_000_000, ecart: 1_800_000, illisible: false });
    expect(totauxSaisie([{ debit: 'abc', credit: '' }]).illisible).toBe(true);
  });

  it('propose le montant qui équilibre la pièce', () => {
    expect(soldeAProposer([{ debit: '118000', credit: '' }])).toEqual({
      sens: 'credit',
      montant: 11_800_000,
    });
    expect(
      soldeAProposer([
        { debit: '', credit: '500' },
        { debit: '200', credit: '' },
      ]),
    ).toEqual({ sens: 'debit', montant: 30_000 });
    expect(
      soldeAProposer([
        { debit: '10', credit: '' },
        { debit: '', credit: '10' },
      ]),
    ).toBeNull();
  });
});
