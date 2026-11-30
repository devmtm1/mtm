import {
  A4,
  PdfDocument,
  wrapText,
  type PdfJpeg,
} from '../../common/pdf/pdf-document';
import type { Societe } from '../../common/pdf/societe';
import { formatDate } from '../ventes/vente-document-renderer';
import {
  ACCENT,
  BORDER,
  CONTENT_WIDTH,
  MARGIN,
  MUTED,
  NAVY_DARK,
  drawEntete,
  drawPied,
  drawTable,
  paragraphe,
  sectionTitle,
  type Cursor,
  type Page,
} from '../demarches/mission-pdf-kit';

export interface VisiteRapportData {
  reference: string;
  emisLe: Date;
  company: Societe;
  visite: {
    dateVisite: Date;
    heure: string | null;
    motif: string;
    /** Le terrain du catalogue, ou le lieu décrit librement. */
    lieu: string;
    commune: string | null;
    equipe: string | null;
    redigePar: string | null;
    latitude: number | null;
    longitude: number | null;
    acces: string | null;
    environnement: string | null;
    occupation: string | null;
    constructions: string | null;
    risques: string | null;
    observations: string | null;
    conclusion: string;
    suite: string | null;
  };
  photos: Array<{ titre: string | null; jpeg: PdfJpeg }>;
  /** Titres des vidéos et documents joints : le PDF ne les contient pas, il les cite. */
  videos: string[];
  documents: string[];
  /** Nombre de photos de la visite, y compris celles qui ne tiennent pas dans le PDF. */
  nombrePhotos: number;
}

const BAS_DE_PAGE = 90;
const HAUTEUR_LIGNE = 9.5 * 1.5;
const PHOTOS_PAR_PAGE = 6;
const PHOTO_LARGEUR = (CONTENT_WIDTH - 16) / 2;
const PHOTO_HAUTEUR = 132;
const PHOTO_PAS = PHOTO_HAUTEUR + 40;

/**
 * Compte rendu d'une visite de terrain, en PDF aux couleurs de MTM : le lieu, les constats, la conclusion, les pièces jointes
 * et un reportage photographique. Les vidéos et les documents ne sont pas intégrés : le rapport les cite.
 */
export function renderVisiteTerrain(data: VisiteRapportData): Buffer {
  const pdf = new PdfDocument(`Visite de terrain ${data.reference}`);
  const pages: Page[] = [];
  const cursor: Cursor = { y: 116 };
  let page: Page = pdf.addPage();
  pages.push(page);
  drawEntete(page, data.company);

  const nouvellePage = (): void => {
    page = pdf.addPage();
    pages.push(page);
    drawEntete(page, data.company);
    cursor.y = 116;
  };
  const dispo = (): number => A4.height - BAS_DE_PAGE - cursor.y;
  const place = (hauteur: number): void => {
    if (hauteur > dispo()) nouvellePage();
  };
  const rubrique = (titre: string): void => {
    place(30 + 2 * HAUTEUR_LIGNE + 12);
    sectionTitle(page, cursor, titre);
  };
  /** Un paragraphe se coupe entre deux lignes au bas d'une page et continue sur la suivante. */
  const texte = (contenu: string, gras = false): void => {
    const lignes = wrapText(
      contenu,
      gras ? 'bold' : 'regular',
      9.5,
      CONTENT_WIDTH,
    );
    let i = 0;
    while (i < lignes.length) {
      const possibles = Math.floor((dispo() - 12) / HAUTEUR_LIGNE);
      const restantes = lignes.length - i;
      if (possibles < Math.min(2, restantes)) {
        nouvellePage();
        continue;
      }
      const n = Math.min(restantes, possibles);
      paragraphe(page, cursor, lignes.slice(i, i + n).join('\n'), {
        font: gras ? 'bold' : undefined,
      });
      i += n;
    }
  };
  const tableau = (
    titre: string,
    lignes: string[][],
    colonnes = [
      { label: 'Élément', width: 170 },
      { label: 'Constat', width: CONTENT_WIDTH - 170 },
    ],
  ): void => {
    const hauteur =
      30 +
      22 +
      lignes.reduce((total, ligne) => {
        const n = Math.max(
          ...ligne.map(
            (cellule, k) =>
              wrapText(cellule, 'regular', 9.5, colonnes[k].width - 20).length,
          ),
        );
        return total + Math.max(22, 9 + n * 13);
      }, 0);
    place(hauteur + 12);
    sectionTitle(page, cursor, titre);
    drawTable(page, cursor, colonnes, lignes);
  };

  // ---------------------------------------------------------------- Titre
  const v = data.visite;
  page.text('COMPTE RENDU DE VISITE DE TERRAIN', MARGIN, cursor.y, {
    font: 'bold',
    size: 16,
    color: NAVY_DARK,
  });
  cursor.y += 22;
  page.text(v.lieu.toUpperCase(), MARGIN, cursor.y, {
    font: 'bold',
    size: 10,
    color: ACCENT,
    width: CONTENT_WIDTH,
  });
  cursor.y += 22;
  drawTable(
    page,
    cursor,
    [
      { label: 'Référence', width: 170 },
      { label: 'Date de la visite', width: 190 },
      { label: 'Motif', width: CONTENT_WIDTH - 360 },
    ],
    [
      [
        data.reference,
        `${formatDate(v.dateVisite)}${v.heure ? ` à ${v.heure}` : ''}`,
        v.motif,
      ],
    ],
  );

  // ---------------------------------------------------------------- Le lieu
  tableau(
    'Lieu et équipe',
    [
      ['Terrain / lieu visité', v.lieu],
      ['Commune', v.commune ?? '—'],
      ['Équipe présente', v.equipe ?? '—'],
      ['Compte rendu rédigé par', v.redigePar ?? '—'],
      [
        'Position GPS',
        v.latitude !== null && v.longitude !== null
          ? `${v.latitude.toFixed(6)}, ${v.longitude.toFixed(6)}`
          : 'Non relevée',
      ],
    ],
    [
      { label: 'Élément', width: 170 },
      { label: 'Information', width: CONTENT_WIDTH - 170 },
    ],
  );

  // ---------------------------------------------------------------- Constats
  const constats: string[][] = [
    ['Accès', v.acces],
    ['Environnement', v.environnement],
    ['Occupation apparente', v.occupation],
    ['Constructions', v.constructions],
    ['Risques ou points d’attention', v.risques],
  ]
    .filter((ligne): ligne is [string, string] => !!ligne[1]?.trim())
    .map(([libelle, valeur]) => [libelle, valeur.trim()]);
  if (constats.length) tableau('Constats sur place', constats);
  if (v.observations?.trim()) {
    rubrique('Observations');
    texte(v.observations.trim());
  }
  if (!constats.length && !v.observations?.trim()) {
    rubrique('Constats sur place');
    texte('Aucun constat détaillé n’a été saisi pour cette visite.');
  }

  // ---------------------------------------------------------------- Conclusion
  rubrique('Conclusion');
  texte(`Conclusion de la visite : ${v.conclusion}.`, true);
  if (v.suite?.trim()) texte(`Suite à donner : ${v.suite.trim()}`);

  // ---------------------------------------------------------------- Pièces jointes
  rubrique('Pièces jointes à la visite');
  texte(
    `${data.nombrePhotos} photo${data.nombrePhotos > 1 ? 's' : ''}, ${data.videos.length} vidéo${data.videos.length > 1 ? 's' : ''}, ${data.documents.length} document${data.documents.length > 1 ? 's' : ''}.`,
  );
  if (data.videos.length)
    texte(
      `Vidéos (consultables dans la fiche de la visite) : ${data.videos.join(' ; ')}.`,
    );
  if (data.documents.length)
    texte(`Documents joints : ${data.documents.join(' ; ')}.`);

  // ---------------------------------------------------------------- Reportage photographique
  if (data.photos.length) {
    nouvellePage();
    sectionTitle(page, cursor, 'Annexe — Reportage photographique');
    paragraphe(
      page,
      cursor,
      `Photographies prises lors de la visite du ${formatDate(v.dateVisite)}${
        data.nombrePhotos > data.photos.length
          ? ` (les ${data.photos.length} premières sur ${data.nombrePhotos} ; les autres sont dans la fiche de la visite)`
          : ''
      }. Elles illustrent l’état apparent des lieux ce jour-là et ne valent ni bornage ni preuve de propriété.`,
      { size: 8.5, color: MUTED },
    );
    data.photos.forEach((photo, index) => {
      const rang = index % PHOTOS_PAR_PAGE;
      if (index > 0 && rang === 0) {
        nouvellePage();
      }
      const colonne = rang % 2;
      const ligne = Math.floor(rang / 2);
      const x = MARGIN + colonne * (PHOTO_LARGEUR + 16);
      const y = cursor.y + ligne * PHOTO_PAS;
      page.rect(x, y, PHOTO_LARGEUR, PHOTO_HAUTEUR, '#F3F4F6');
      page.image(photo.jpeg, x, y, PHOTO_LARGEUR, PHOTO_HAUTEUR);
      page.stroke(x, y, PHOTO_LARGEUR, PHOTO_HAUTEUR, BORDER);
      page.text(`Photo ${index + 1}`, x, y + PHOTO_HAUTEUR + 13, {
        font: 'bold',
        size: 8.5,
        color: NAVY_DARK,
      });
      if (photo.titre) {
        page.text(photo.titre, x, y + PHOTO_HAUTEUR + 25, {
          size: 8,
          color: MUTED,
          width: PHOTO_LARGEUR,
          lineHeight: 10,
        });
      }
    });
  }

  // ---------------------------------------------------------------- Pieds de page numérotés
  pages.forEach((p, index) =>
    drawPied(
      p,
      data.company,
      `Visite ${data.reference} — émis le ${formatDate(data.emisLe)} — page ${index + 1}/${pages.length}`,
    ),
  );
  return pdf.build();
}
