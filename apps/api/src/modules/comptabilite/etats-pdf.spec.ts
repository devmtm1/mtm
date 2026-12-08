import { montantPdf, renderBalance, soldePdf } from './etats-pdf';
import type { BalanceEtat } from './etats.service';

const SOCIETE = {
  name: 'MTM Immobilier',
  tagline: '',
  adresse: '',
  telephone: '',
  email: '',
} as unknown as Parameters<typeof renderBalance>[1];

describe('États comptables — PDF', () => {
  it('écrit les montants à la française, vides quand ils sont nuls', () => {
    expect(montantPdf(1234567.5)).toBe('1 234 567,50');
    expect(montantPdf(118000)).toBe('118 000');
    expect(montantPdf(0)).toBe('');
    expect(montantPdf(0, false)).toBe('0');
    expect(soldePdf(-73000.5)).toBe('73 000,50 C');
    expect(soldePdf(12000)).toBe('12 000 D');
  });

  it('découpe une longue balance en pages', () => {
    const zero = { debit: 0, credit: 0 };
    const lignes = Array.from({ length: 150 }, (_, i) => ({
      cle: `6${String(i).padStart(3, '0')}`,
      intitule: `Compte ${i}`,
      ouverture: zero,
      mouvements: { debit: 1000, credit: 0 },
      solde: { debit: 1000, credit: 0 },
    }));
    const t = {
      ouverture: zero,
      mouvements: { debit: 150000, credit: 0 },
      solde: { debit: 150000, credit: 0 },
    };
    const balance = {
      periode: {
        exercice: {
          id: 'e',
          code: '2026',
          libelle: '',
          debut: '2026-01-01',
          fin: '2026-12-31',
        },
        du: '2026-01-01',
        au: '2026-12-31',
        brouillard: false,
      },
      type: 'general',
      lignes,
      classes: [{ classe: 6, ...t }],
      totaux: t,
      ecarts: ['dans les mouvements', 'dans les soldes'],
      filtre: false,
    } as BalanceEtat;
    const pdf = renderBalance(balance, SOCIETE);
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    const pages = pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) ?? [];
    expect(pages.length).toBeGreaterThan(1);
  });
});
