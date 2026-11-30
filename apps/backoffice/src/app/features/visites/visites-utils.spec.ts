import { describe, expect, it } from 'vitest';
import { dimensionsReduites, estReductible } from '../../shared/utils/reduire-image';
import { roleDe, tailleLisible } from './visite-fichiers';
import { lireCoordonnees } from './visite-formulaire';

describe('visites de terrain : fonctions pures', () => {
  it('réduit une grande photo en gardant les proportions, sans jamais agrandir', () => {
    expect(dimensionsReduites(4000, 3000, 2000)).toEqual({ largeur: 2000, hauteur: 1500 });
    expect(dimensionsReduites(3000, 4000, 2000)).toEqual({ largeur: 1500, hauteur: 2000 });
    expect(dimensionsReduites(800, 600, 2000)).toEqual({ largeur: 800, hauteur: 600 });
  });

  it('ne réduit que les formats que le navigateur sait relire', () => {
    expect(estReductible('image/jpeg')).toBe(true);
    expect(estReductible('image/png')).toBe(true);
    expect(estReductible('image/heic')).toBe(false);
    expect(estReductible('application/pdf')).toBe(false);
  });

  it('range un fichier choisi dans photo, vidéo ou document', () => {
    expect(roleDe(new File(['x'], 'a.jpg', { type: 'image/jpeg' }))).toBe('photo');
    expect(roleDe(new File(['x'], 'a.mp4', { type: 'video/mp4' }))).toBe('video');
    expect(roleDe(new File(['x'], 'a.pdf', { type: 'application/pdf' }))).toBe('document');
  });

  it('écrit les tailles de façon lisible', () => {
    expect(tailleLisible(500)).toBe('500 o');
    expect(tailleLisible(2048)).toBe('2 Ko');
    expect(tailleLisible(3.2 * 1024 * 1024)).toBe('3,2 Mo');
  });

  it('lit les coordonnées copiées depuis une carte', () => {
    expect(lireCoordonnees('')).toBeNull();
    expect(lireCoordonnees('14.4167, -16.9667')).toEqual({ latitude: 14.4167, longitude: -16.9667 });
    expect(lireCoordonnees('14,4167 ; -16,9667')).toEqual({ latitude: 14.4167, longitude: -16.9667 });
    expect(lireCoordonnees('14.4167 -16.9667')).toEqual({ latitude: 14.4167, longitude: -16.9667 });
    expect(lireCoordonnees('14,4167 -16,9667')).toEqual({ latitude: 14.4167, longitude: -16.9667 });
    expect(lireCoordonnees('abc')).toBe('invalide');
    expect(lireCoordonnees('95, 10')).toBe('invalide');
    expect(lireCoordonnees('14.4')).toBe('invalide');
  });
});
