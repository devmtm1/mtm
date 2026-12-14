import { describe, expect, it } from 'vitest';
import { texteAlternatif } from './texteAlternatif';

describe('texteAlternatif', () => {
  it('garde un titre qui décrit la photo', () => {
    expect(texteAlternatif('Façade côté rue', 'Villa Mbao')).toBe('Façade côté rue');
  });

  it('remplace un nom de fichier par le nom du bien', () => {
    expect(texteAlternatif('IMG_2024.jpg', 'Villa Mbao')).toBe('Villa Mbao');
    expect(texteAlternatif('photo_villa_3', 'Villa Mbao')).toBe('Villa Mbao');
    expect(texteAlternatif('WhatsApp Image 2026-01-02.jpeg', 'Villa Mbao')).toBe('Villa Mbao');
    expect(texteAlternatif(null, 'Villa Mbao')).toBe('Villa Mbao');
    expect(texteAlternatif('  ', 'Villa Mbao')).toBe('Villa Mbao');
  });
});
