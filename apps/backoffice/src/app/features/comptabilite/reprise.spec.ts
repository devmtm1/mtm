import type { MoisReprise } from '../../core/services/api/comptabilite-api.service';
import { moisAReprendre } from './reprise';

const mois = (m: string, etat: MoisReprise['etat']): MoisReprise => ({
  mois: m,
  libelle: m,
  manquants: 0,
  aTraiter: 0,
  erreurs: 0,
  brouillard: 0,
  etat,
});

describe('reprise — le mois à reprendre', () => {
  it('est le premier mois qui n’est pas complet', () => {
    expect(
      moisAReprendre([
        mois('2026-10', 'complet'),
        mois('2026-11', 'a_controler'),
        mois('2026-12', 'a_reprendre'),
      ]),
    ).toBe('2026-11');
  });

  it('n’existe pas quand tout est complet', () => {
    expect(moisAReprendre([mois('2026-12', 'complet')])).toBeNull();
    expect(moisAReprendre([])).toBeNull();
  });
});
