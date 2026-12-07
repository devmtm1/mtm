import { describe, expect, it } from 'vitest';
import type { ExerciceResume } from './api/comptabilite-api.service';
import { exerciceParDefaut } from './exercice-courant.service';

const exercice = (code: string, debut: string, fin: string): ExerciceResume => ({
  id: code,
  code,
  libelle: `Exercice ${code}`,
  debut,
  fin,
  statut: 'ouvert',
  nombreMois: 12,
  moisClotures: 0,
});

describe('exercice proposé par défaut', () => {
  const liste = [
    exercice('2025', '2025-01-01', '2025-12-31'),
    exercice('2026', '2026-01-01', '2026-12-31'),
  ];

  it('prend l’exercice du jour', () => {
    expect(exerciceParDefaut(liste, '2025-06-15')?.code).toBe('2025');
    expect(exerciceParDefaut(liste, '2026-12-31')?.code).toBe('2026');
  });

  it('hors de tout exercice, prend le plus récent ; sans exercice, rien', () => {
    expect(exerciceParDefaut(liste, '2027-02-01')?.code).toBe('2026');
    expect(exerciceParDefaut([], '2026-01-01')).toBeNull();
  });
});
