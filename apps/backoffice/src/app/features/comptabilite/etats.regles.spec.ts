import { describe, expect, it } from 'vitest';
import type { BalanceEtat } from '../../core/services/api/comptabilite-api.service';
import {
  decouperLien,
  lignesAvecClasses,
  moisLisible,
  montantEtat,
  soldeEtat,
} from './etats.regles';

const espaces = (texte: string) => texte.replace(/\s/g, ' ');

describe('États comptables — affichage', () => {
  it('laisse vides les montants nuls et garde les centimes', () => {
    expect(montantEtat(0)).toBe('');
    expect(montantEtat(0, false)).toBe('0');
    expect(espaces(montantEtat(1234567.5))).toBe('1 234 567,5');
  });

  it('porte le solde du côté qui l’emporte', () => {
    expect(espaces(soldeEtat(12000))).toBe('12 000 D');
    expect(espaces(soldeEtat(-3500))).toBe('3 500 C');
    expect(soldeEtat(0)).toBe('0');
  });

  it('écrit le mois en toutes lettres', () => {
    expect(moisLisible('2026-11')).toBe('novembre 2026');
  });
});

describe('États comptables — balance par classe', () => {
  const zero = { debit: 0, credit: 0 };
  const t = { ouverture: zero, mouvements: zero, solde: zero };
  const balance: BalanceEtat = {
    periode: {
      exercice: { id: 'e', code: '2026', libelle: '', debut: '2026-01-01', fin: '2026-12-31' },
      du: '2026-01-01',
      au: '2026-12-31',
      brouillard: false,
    },
    type: 'general',
    lignes: [
      { cle: '4011', intitule: 'Fournisseurs', ...t },
      { cle: '4111', intitule: 'Clients', ...t },
      { cle: '5211', intitule: 'Banque', ...t },
    ],
    classes: [
      { classe: 4, ...t },
      { classe: 5, ...t },
    ],
    totaux: t,
    ecarts: [],
    filtre: false,
  };

  it('place le sous-total de chaque classe après ses comptes', () => {
    expect(
      lignesAvecClasses(balance).map((l) => (l.genre === 'compte' ? l.cle : `classe ${l.classe}`)),
    ).toEqual(['4011', '4111', 'classe 4', '5211', 'classe 5']);
  });

  it('ne sous-totalise pas une balance des tiers', () => {
    expect(lignesAvecClasses({ ...balance, type: 'tiers', classes: [] })).toHaveLength(3);
  });
});

describe('decouperLien', () => {
  it('sépare le chemin et les paramètres d’un lien de l’API', () => {
    expect(decouperLien('/finances/reversements?onglet=loyers')).toEqual({
      chemin: '/finances/reversements',
      parametres: { onglet: 'loyers' },
    });
    expect(decouperLien('/locatif/sejours/abc')).toEqual({
      chemin: '/locatif/sejours/abc',
      parametres: null,
    });
    expect(decouperLien(null)).toEqual({ chemin: null, parametres: null });
  });
});
