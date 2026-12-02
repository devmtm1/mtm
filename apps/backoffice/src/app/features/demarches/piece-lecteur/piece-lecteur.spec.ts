import { describe, expect, it } from 'vitest';
import { genreDuFichier } from './piece-lecteur';

describe('lecture d’une pièce dans le back-office', () => {
  it('choisit l’affichage selon le type du fichier', () => {
    expect(genreDuFichier('application/vnd.openxmlformats-officedocument.wordprocessingml.document')).toBe('word');
    expect(genreDuFichier('application/pdf')).toBe('pdf');
    expect(genreDuFichier('image/png')).toBe('image');
    expect(genreDuFichier('application/msword')).toBe('word-ancien');
    expect(genreDuFichier('application/zip')).toBe('autre');
    expect(genreDuFichier('')).toBe('autre');
  });
});
