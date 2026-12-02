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

describe('type reconnu par le contenu (fichiers sans extension sur Cloudinary)', () => {
  const octets = (texte: string) => new Uint8Array([...texte].map((c) => c.charCodeAt(0)));

  it('reconnaît un Word, un PDF et une image à leurs premiers octets', async () => {
    const { typeParContenu } = await import('./piece-lecteur');
    expect(typeParContenu(octets('PK\u0003\u0004....[Content_Types].xml....word/document.xml'))).toContain('wordprocessingml');
    expect(typeParContenu(octets('%PDF-1.4'))).toBe('application/pdf');
    expect(typeParContenu(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
    expect(typeParContenu(octets('bonjour'))).toBeNull();
  });

  it('corrige un fichier reçu en « octet-stream » et garde un type déjà connu', async () => {
    const { avecTypeReconnu, genreDuFichier } = await import('./piece-lecteur');
    const word = new Blob([octets('PK\u0003\u0004....word/document.xml')], { type: 'application/octet-stream' });
    expect(genreDuFichier((await avecTypeReconnu(word)).type)).toBe('word');
    const pdf = new Blob([octets('%PDF')], { type: 'application/pdf' });
    expect(await avecTypeReconnu(pdf)).toBe(pdf);
  });
});
