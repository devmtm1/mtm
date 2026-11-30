import {
  dateVisiteValide,
  referenceSuivante,
  roleDuFichier,
} from './visites-terrain.regles';

describe('Visites de terrain — règles', () => {
  it('numérote chaque visite dans l’année, à la suite de la dernière', () => {
    expect(referenceSuivante(2026, null)).toBe('VT-2026-0001');
    expect(referenceSuivante(2026, 'VT-2026-0007')).toBe('VT-2026-0008');
    expect(referenceSuivante(2026, 'VT-2026-0099')).toBe('VT-2026-0100');
    // Une nouvelle année repart de 1, sans reprendre le numéro de l'année précédente.
    expect(referenceSuivante(2027, 'VT-2026-0150')).toBe('VT-2027-0001');
    expect(referenceSuivante(2026, 'abc')).toBe('VT-2026-0001');
  });

  it('reconnaît une photo, une vidéo ou un document d’après son type', () => {
    expect(roleDuFichier('image/jpeg')).toBe('photo');
    expect(roleDuFichier('image/png')).toBe('photo');
    expect(roleDuFichier('video/mp4')).toBe('video');
    expect(roleDuFichier('video/quicktime')).toBe('video');
    expect(roleDuFichier('application/pdf')).toBe('document');
    expect(
      roleDuFichier(
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      ),
    ).toBe('document');
  });

  it('refuse une visite datée du futur, avec un jour de marge pour le fuseau', () => {
    const maintenant = new Date('2026-12-01T10:00:00Z');
    expect(dateVisiteValide(new Date('2026-12-01'), maintenant)).toBe(true);
    expect(dateVisiteValide(new Date('2026-12-02T08:00:00Z'), maintenant)).toBe(
      true,
    );
    expect(dateVisiteValide(new Date('2026-12-05'), maintenant)).toBe(false);
  });
});
