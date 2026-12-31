import { A4, PdfDocument, type PdfJpeg } from '../../common/pdf/pdf-document';
import {
  ACCENT,
  CONTENT_WIDTH,
  MARGIN,
  MUTED,
  NAVY,
  NAVY_DARK,
  NAVY_SUBTLE,
  drawEntete,
  drawPied,
  drawTable,
  paragraphe,
  sectionTitle,
  type Cursor,
  type Societe,
} from '../demarches/mission-pdf-kit';
import {
  LIBELLES_DOCUMENT,
  LIBELLES_STATUT_OFFRE,
  montantFcfa,
  surface,
} from './cooperative-libelles';

export interface FicheTerrain {
  nom: string;
  region: string;
  localisation: string | null;
  superficieParcelle: number;
  superficieTotale: number | null;
  typeDocument: string;
  prixIndicatif: number | null;
  nombreParcelles: number | null;
  modalitesPaiement: string | null;
  description: string | null;
  statut: string;
  /** Adresse de la fiche sur le site. */
  lien: string;
}

/**
 * Fiche de présentation d'un terrain proposé aux coopératives, à télécharger depuis sa page (cahier des charges,
 * § 4.6). Elle reprend uniquement ce qui est publié : un prix absent s'affiche « sur demande », des modalités non
 * validées n'y figurent pas.
 */
export function renderFicheTerrain(
  terrain: FicheTerrain,
  societe: Societe,
  photo: PdfJpeg | null,
  genereLe: Date = new Date(),
): Buffer {
  const pdf = new PdfDocument(`Fiche terrain — ${terrain.nom}`);
  const page = pdf.addPage();
  drawEntete(page, societe);
  const cursor: Cursor = { y: 122 };

  page.text('COOPÉRATIVE D’HABITAT — FICHE TERRAIN', MARGIN, cursor.y, {
    font: 'bold',
    size: 9,
    color: ACCENT,
  });
  cursor.y += 22;
  const hauteurTitre = page.text(terrain.nom, MARGIN, cursor.y, {
    font: 'bold',
    size: 20,
    color: NAVY_DARK,
    width: CONTENT_WIDTH,
    lineHeight: 24,
  });
  cursor.y += hauteurTitre + 4;
  page.text(
    [terrain.localisation, terrain.region].filter(Boolean).join(' — '),
    MARGIN,
    cursor.y,
    { size: 10.5, color: MUTED },
  );
  cursor.y += 18;

  if (photo) {
    const hauteur = 230;
    page.rect(MARGIN, cursor.y, CONTENT_WIDTH, hauteur, NAVY_SUBTLE);
    page.image(photo, MARGIN, cursor.y, CONTENT_WIDTH, hauteur);
    cursor.y += hauteur + 18;
  }

  // Le prix, en bandeau : c'est ce que la coopérative cherche d'abord.
  page.rect(MARGIN, cursor.y, CONTENT_WIDTH, 44, NAVY_SUBTLE);
  page.rect(MARGIN, cursor.y, 5, 44, ACCENT);
  page.text('PRIX INDICATIF PAR PARCELLE', MARGIN + 18, cursor.y + 17, {
    size: 8,
    font: 'bold',
    color: MUTED,
  });
  page.text(
    terrain.prixIndicatif !== null
      ? montantFcfa(terrain.prixIndicatif)
      : 'Sur demande',
    MARGIN + 18,
    cursor.y + 34,
    { size: 14, font: 'bold', color: ACCENT },
  );
  page.text(
    LIBELLES_STATUT_OFFRE[terrain.statut] ?? terrain.statut,
    MARGIN + CONTENT_WIDTH - 16,
    cursor.y + 27,
    { size: 11, font: 'bold', color: NAVY, align: 'right' },
  );
  cursor.y += 62;

  sectionTitle(page, cursor, 'Caractéristiques');
  const lignes: string[][] = [
    [
      'Document foncier',
      LIBELLES_DOCUMENT[terrain.typeDocument] ?? terrain.typeDocument,
    ],
    ['Superficie par parcelle', surface(terrain.superficieParcelle)],
    ...(terrain.superficieTotale !== null
      ? [['Superficie totale disponible', surface(terrain.superficieTotale)]]
      : []),
    ...(terrain.nombreParcelles !== null
      ? [['Parcelles disponibles', terrain.nombreParcelles.toString()]]
      : []),
    ['Région', terrain.region],
    ...(terrain.localisation ? [['Localisation', terrain.localisation]] : []),
  ];
  drawTable(
    page,
    cursor,
    [
      { label: 'Élément', width: CONTENT_WIDTH * 0.42 },
      { label: 'Détail', width: CONTENT_WIDTH * 0.58 },
    ],
    lignes,
  );

  const placeRestante = (): number => A4.height - 110 - cursor.y;
  if (terrain.description && placeRestante() > 60) {
    sectionTitle(page, cursor, 'Présentation du site');
    paragraphe(page, cursor, tronquer(terrain.description, 900));
  }
  if (terrain.modalitesPaiement && placeRestante() > 60) {
    sectionTitle(page, cursor, 'Modalités de paiement');
    paragraphe(page, cursor, tronquer(terrain.modalitesPaiement, 600));
  }
  if (placeRestante() > 70) {
    sectionTitle(page, cursor, 'Nous contacter');
    paragraphe(
      page,
      cursor,
      [
        societe.telephone ? `Téléphone : ${societe.telephone}` : '',
        societe.email ? `E-mail : ${societe.email}` : '',
        `Fiche en ligne : ${terrain.lien}`,
      ]
        .filter(Boolean)
        .join('\n'),
    );
  }

  drawPied(
    page,
    societe,
    `Prix et disponibilités indicatifs au ${genereLe.toLocaleDateString(
      'fr-FR',
      {
        timeZone: 'Africa/Dakar',
      },
    )}, confirmés par MTM Immobilier.`,
  );
  return pdf.build();
}

function tronquer(texte: string, max: number): string {
  return texte.length <= max ? texte : `${texte.slice(0, max - 1).trimEnd()}…`;
}
