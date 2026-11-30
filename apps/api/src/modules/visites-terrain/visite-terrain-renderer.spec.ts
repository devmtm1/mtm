import {
  renderVisiteTerrain,
  type VisiteRapportData,
} from './visite-terrain-renderer';

const company = {
  name: 'MTM Immobilier',
  tagline: 'Cabinet foncier',
  adresse: 'Rond-point Malibu (VDN 3), Dakar',
  telephone: '+221 77 000 00 00',
  email: 'contact@mtm.sn',
} as VisiteRapportData['company'];

const donnees = (
  surcharge: Partial<VisiteRapportData['visite']> = {},
): VisiteRapportData => ({
  reference: 'VT-2026-0004',
  emisLe: new Date('2026-12-01'),
  company,
  visite: {
    dateVisite: new Date('2026-11-28'),
    heure: '09:30',
    motif: 'Première visite',
    lieu: 'Terrain Golf Mbour (T-2026-0042)',
    commune: 'Mbour',
    equipe: 'Fatou Diop, Moussa Fall',
    redigePar: 'Fatou Diop',
    latitude: 14.4167,
    longitude: -16.9667,
    acces: 'Piste en latérite, praticable en saison sèche.',
    environnement: 'Zone en lotissement, voisinage bâti à l’est.',
    occupation: null,
    constructions: 'Un mur de clôture sur deux côtés.',
    risques: null,
    observations:
      'Les bornes sud sont visibles ; celles du nord n’ont pas été retrouvées.',
    conclusion: 'À surveiller',
    suite: 'Revenir avec le géomètre pour retrouver les bornes du nord.',
    ...surcharge,
  },
  photos: [],
  nombrePhotos: 3,
  videos: ['Entrée du terrain'],
  documents: ['Rapport de visite.pdf'],
});

/** Le texte écrit dans le PDF : les lignes « BT … Td (texte) Tj ET », rejointes. */
function texteDuPdf(pdf: Buffer): string {
  const brut = pdf.toString('latin1');
  return [...brut.matchAll(/ Td \(((?:\\.|[^\\)])*)\) Tj ET/g)]
    .map((m) =>
      m[1]
        .replace(/\\([0-7]{3})/g, (_, o: string) =>
          String.fromCharCode(Number.parseInt(o, 8)),
        )
        .replace(/\\([()\\])/g, '$1'),
    )
    .join(' ')
    .replace(/\s+/g, ' ');
}

describe('Compte rendu PDF d’une visite de terrain', () => {
  it('produit un PDF avec le lieu, la date, les constats et la conclusion', () => {
    const pdf = renderVisiteTerrain(donnees());
    expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
    const texte = texteDuPdf(pdf);
    expect(texte).toContain('COMPTE RENDU DE VISITE DE TERRAIN');
    expect(texte).toContain('VT-2026-0004');
    expect(texte).toContain('Terrain Golf Mbour');
    expect(texte).toContain('Piste en latérite');
    expect(texte).toContain('Conclusion de la visite : À surveiller');
    expect(texte).toContain('Revenir avec le géomètre');
    expect(texte).toContain('14.416700, -16.966700');
  });

  it('n’imprime que les constats renseignés, sans ligne vide', () => {
    const texte = texteDuPdf(renderVisiteTerrain(donnees()));
    expect(texte).toContain('Accès');
    expect(texte).toContain('Constructions');
    expect(texte).not.toContain('Occupation apparente');
    expect(texte).not.toContain('Risques ou points d');
  });

  it('cite les vidéos et les documents joints, et compte toutes les photos', () => {
    const texte = texteDuPdf(renderVisiteTerrain(donnees()));
    expect(texte).toContain('3 photos, 1 vidéo, 1 document');
    expect(texte).toContain('Entrée du terrain');
    expect(texte).toContain('Rapport de visite.pdf');
  });

  it('dit qu’aucun constat n’a été saisi plutôt que d’imprimer une page vide', () => {
    const texte = texteDuPdf(
      renderVisiteTerrain(
        donnees({
          acces: null,
          environnement: null,
          constructions: null,
          observations: null,
          suite: null,
          latitude: null,
          longitude: null,
        }),
      ),
    );
    expect(texte).toContain('Aucun constat détaillé');
    expect(texte).toContain('Non relevée');
    expect(texte).not.toContain('Suite à donner');
  });

  it('numérote les pages et ne laisse ni « undefined » ni valeur vide', () => {
    const texte = texteDuPdf(renderVisiteTerrain(donnees()));
    expect(texte).toMatch(/page 1\/\d+/);
    for (const mot of ['undefined', 'null', 'NaN'])
      expect(texte).not.toContain(mot);
  });
});
