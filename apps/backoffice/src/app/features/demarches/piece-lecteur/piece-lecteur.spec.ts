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

describe('liens que la page de lecture sait ouvrir', () => {
  it('ouvre les pièces privées signées par l’API et les documents publics de Cloudinary', async () => {
    const { estLienLisible, estLienPrive } = await import('./piece-lecteur');
    const prive = 'https://api.mtm-immobilier.com/api/files/private?key=a&rt=raw&exp=1&sig=x';
    expect(estLienPrive(prive)).toBe(true);
    expect(estLienLisible(prive)).toBe(true);
    expect(estLienLisible('https://res.cloudinary.com/mtm/raw/upload/v1/doc.docx')).toBe(true);
    expect(estLienLisible('https://res.cloudinary.com/mtm/image/upload/v1/plan.pdf')).toBe(true);
    expect(estLienLisible('https://exemple.com/fichier.docx')).toBe(false);
    expect(estLienLisible(null)).toBe(false);
  });
});
