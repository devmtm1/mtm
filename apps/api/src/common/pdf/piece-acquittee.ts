import { amountInWords } from './montant-lettres';
import { A4, PdfDocument, wrapText, type PdfPage } from './pdf-document';
import { drawPied, type Societe } from './societe';

/**
 * Gabarit des pièces de paiement de MTM (factures, reçus, quittances), calqué sur la facture acquittée remise aux
 * clients : en-tête centré (nom, coordonnées, activité), titre, numéro et date, destinataire, objet de la prestation,
 * tableau Désignation / Qté / Prix unitaire / Montant, totaux (total, reçu, reste à payer), règlement, mentions,
 * somme arrêtée en toutes lettres, puis le cadre des signatures et du cachet.
 */
export interface PieceAcquittee {
  company: Societe;
  /** Titre du fichier PDF (métadonnées). */
  titreDocument: string;
  /** Activité sous les coordonnées : « PRESTATIONS IMMOBILIÈRES – VÉRIFICATION FONCIÈRE ». */
  activite: string;
  /** « FACTURE ACQUITTÉE », « REÇU DE PAIEMENT », « QUITTANCE DE LOYER »… */
  titre: string;
  numero: { libelle: string; valeur: string };
  dateEmission: Date;
  /** « Facturé à », « Reçu de », « Locataire » ; puis le nom et ses lignes (résidence, téléphone…). */
  destinataire: { libelle: string; nom: string; lignes: string[] };
  objet: { titre: string; texte: string } | null;
  lignes: Array<{
    designation: string;
    quantite: number;
    prixUnitaire: number;
  }>;
  totaux: { total: number; recu: number; reste: number; libelleTotal?: string };
  /** Détail des versements : affiché quand il y en a plusieurs, ou des frais de transfert. */
  reglements?: Array<{
    date: Date;
    mode: string;
    montant: number;
    frais?: number;
    reference?: string | null;
  }>;
  reglement: {
    mode: string | null;
    dateReception: Date | null;
    statut: string;
    reference?: string | null;
  };
  mentions?: Array<{ titre: string; texte: string }>;
  /** « Arrêtée la présente facture à la somme de… » : voir `phraseArretee`. */
  arretee: string;
  signatures: { client: string; mtm: string; signataireMtm?: string | null };
  /** Ligne du pied de page propre au document. */
  pied: string;
}

const TEXTE = '#1F2937';
const GRIS = '#4B5563';
const BLEU = '#2F5D8A';
const ENTETE_TABLEAU = '#DCE8F5';
const CADRE = '#F1F3F5';
const TRAIT = '#D1D5DB';
const MARGE = 56;
const LARGEUR = A4.width - MARGE * 2;
/** Au-delà, on passe à la page suivante (le pied de page occupe le bas). */
const LIMITE_BAS = A4.height - 74;

const MODES: Record<string, string> = {
  especes: 'espèces',
  virement: 'virement',
  cheque: 'chèque',
  mobile_money: 'mobile money',
  wave: 'Wave',
  orange_money: 'Orange Money',
  carte: 'carte bancaire',
  en_ligne: 'paiement en ligne',
  acompte: 'acompte',
  autre: 'autre',
};

/** « espèces », « virement »… */
export function libelleModePaiement(mode: string | null | undefined): string {
  if (!mode) return 'non précisé';
  return MODES[mode] ?? mode.replace(/_/g, ' ');
}

/** « en espèces », « par virement », « par Wave »… pour finir une phrase. */
export function modeDansPhrase(mode: string | null | undefined): string {
  if (!mode || mode === 'autre' || mode === 'acompte') return '';
  if (mode === 'especes') return 'en espèces';
  if (mode === 'en_ligne') return 'en ligne';
  return `par ${libelleModePaiement(mode)}`;
}

export function montantFcfa(valeur: number): string {
  return `${Math.round(valeur)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} FCFA`;
}

export function dateLongue(valeur: Date): string {
  // « 1er décembre 2026 » : le premier du mois s'écrit en ordinal.
  return valeur
    .toLocaleDateString('fr-FR', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'Africa/Dakar',
    })
    .replace(/^1 /, '1er ');
}

/** « cent dix mille francs CFA (110 000 FCFA) ». */
export function sommeEnToutesLettres(valeur: number): string {
  return `${amountInWords(valeur)} (${montantFcfa(valeur)})`;
}

/**
 * La phrase qui arrête la pièce : « Arrêtée la présente facture à la somme de cent dix mille francs CFA (110 000 FCFA),
 * intégralement reçue en espèces. » ; pour un règlement partiel, ce qui a été reçu à ce jour.
 */
export function phraseArretee(options: {
  piece: 'facture' | 'quittance' | 'recu';
  montant: number;
  recu: number;
  mode?: string | null;
}): string {
  const debut =
    options.piece === 'recu'
      ? 'Arrêté le présent reçu'
      : `Arrêtée la présente ${options.piece}`;
  const somme = `${debut} à la somme de ${sommeEnToutesLettres(options.montant)}`;
  const mode = modeDansPhrase(options.mode);
  if (options.recu >= options.montant) {
    return `${somme}, intégralement reçue${mode ? ` ${mode}` : ''}.`;
  }
  return `${somme}, dont ${montantFcfa(options.recu)} reçus à ce jour.`;
}

export function renderPieceAcquittee(data: PieceAcquittee): Buffer {
  const pdf = new PdfDocument(data.titreDocument);
  let page: PdfPage = pdf.addPage();
  let y = 0;

  const nouvellePage = (): void => {
    drawPied(page, data.company, data.pied);
    page = pdf.addPage();
    y = 64;
  };
  const place = (hauteur: number): void => {
    if (y + hauteur > LIMITE_BAS) nouvellePage();
  };
  const hauteurTexte = (
    texte: string,
    taille: number,
    largeur = LARGEUR,
    gras = false,
  ): number =>
    wrapText(texte, gras ? 'bold' : 'regular', taille, largeur).length *
    taille *
    1.35;
  const paragraphe = (texte: string, taille = 9.5): void => {
    const h = hauteurTexte(texte, taille);
    place(h + 4);
    page.text(texte, MARGE, y, {
      size: taille,
      color: TEXTE,
      width: LARGEUR,
      lineHeight: taille * 1.35,
    });
    y += h + 2;
  };
  const titreSection = (titre: string): void => {
    place(36);
    y += 8;
    page.text(titre, MARGE, y, { font: 'bold', size: 10.5, color: BLEU });
    y += 15;
  };

  // En-tête centré : nom, coordonnées, activité.
  const centre = A4.width / 2;
  y = 58;
  page.text(data.company.name.toUpperCase(), centre, y, {
    font: 'bold',
    size: 20,
    color: TEXTE,
    align: 'center',
  });
  y += 22;
  const contact = [
    data.company.adresse?.trim(),
    data.company.telephone?.trim()
      ? `Tél. : ${data.company.telephone.trim()}`
      : null,
    data.company.email?.trim() ? `E-mail : ${data.company.email.trim()}` : null,
  ]
    .filter(Boolean)
    .join(' ');
  for (const ligne of wrapText(contact, 'regular', 8, LARGEUR)) {
    page.text(ligne, centre, y, { size: 8, color: GRIS, align: 'center' });
    y += 11;
  }
  y += 8;
  page.text(data.activite.toUpperCase(), centre, y, {
    font: 'bold',
    size: 9,
    color: TEXTE,
    align: 'center',
  });
  y += 30;
  page.text(data.titre, centre, y, {
    font: 'bold',
    size: 20,
    color: TEXTE,
    align: 'center',
  });
  y += 30;

  // Numéro et date d'émission.
  page.text(`${data.numero.libelle} : ${data.numero.valeur}`, MARGE, y, {
    font: 'bold',
    size: 10,
    color: TEXTE,
  });
  page.text(
    `Date d’émission : ${dateLongue(data.dateEmission)}`,
    MARGE + LARGEUR,
    y,
    {
      size: 10,
      color: TEXTE,
      align: 'right',
    },
  );
  y += 22;

  // Destinataire.
  page.text(data.destinataire.libelle, MARGE, y, { size: 9.5, color: TEXTE });
  y += 19;
  page.text(data.destinataire.nom, MARGE, y, { size: 10, color: TEXTE });
  y += 14;
  for (const ligne of data.destinataire.lignes.filter(Boolean)) {
    page.text(ligne, MARGE, y, { size: 10, color: TEXTE });
    y += 14;
  }
  y += 6;

  if (data.objet) {
    titreSection(data.objet.titre);
    paragraphe(data.objet.texte);
  }

  // Tableau des prestations.
  y += 10;
  const colonnes = [
    { libelle: 'Désignation', largeur: LARGEUR * 0.4 },
    { libelle: 'Qté', largeur: LARGEUR * 0.12 },
    { libelle: 'Prix unitaire', largeur: LARGEUR * 0.24 },
    { libelle: 'Montant', largeur: LARGEUR * 0.24 },
  ];
  place(60);
  page.rect(MARGE, y, LARGEUR, 22, ENTETE_TABLEAU);
  let x = MARGE;
  for (const colonne of colonnes) {
    page.text(colonne.libelle, x + 8, y + 15, { size: 9.5, color: TEXTE });
    x += colonne.largeur;
  }
  y += 22;
  for (const ligne of data.lignes) {
    const lignesDesignation = wrapText(
      ligne.designation,
      'regular',
      9.5,
      colonnes[0].largeur - 16,
    );
    const hauteur = Math.max(26, lignesDesignation.length * 13.5 + 14);
    place(hauteur);
    const milieu = y + hauteur / 2 + 3;
    page.text(ligne.designation, MARGE + 8, y + 16, {
      size: 9.5,
      color: TEXTE,
      width: colonnes[0].largeur - 16,
      lineHeight: 13.5,
    });
    x = MARGE + colonnes[0].largeur;
    const valeurs = [
      String(ligne.quantite),
      montantFcfa(ligne.prixUnitaire),
      montantFcfa(ligne.prixUnitaire * ligne.quantite),
    ];
    valeurs.forEach((valeur, index) => {
      page.text(valeur, x + 8, milieu, { size: 9.5, color: TEXTE });
      x += colonnes[index + 1].largeur;
    });
    y += hauteur;
  }
  page.line(MARGE, y, MARGE + LARGEUR, y, TRAIT);
  y += 22;

  // Totaux, alignés à droite.
  const totaux: Array<[string, number]> = [
    [data.totaux.libelleTotal ?? 'TOTAL TTC', data.totaux.total],
    ['Montant reçu', data.totaux.recu],
    ['RESTE À PAYER', data.totaux.reste],
  ];
  place(totaux.length * 22);
  for (const [libelle, valeur] of totaux) {
    page.text(`${libelle} : ${montantFcfa(valeur)}`, MARGE + LARGEUR, y, {
      font: 'bold',
      size: 11,
      color: TEXTE,
      align: 'right',
    });
    y += 19;
  }

  // Détail des versements, quand il y en a plusieurs ou des frais de transfert.
  const reglements = data.reglements ?? [];
  const avecFrais = reglements.some((r) => (r.frais ?? 0) > 0);
  if (reglements.length > 1 || avecFrais) {
    titreSection('Détail des règlements');
    for (const r of reglements) {
      const texte = [
        `${dateLongue(r.date)} : ${montantFcfa(r.montant)}`,
        libelleModePaiement(r.mode),
        (r.frais ?? 0) > 0
          ? `frais de transfert ${montantFcfa(r.frais ?? 0)}`
          : null,
        r.reference ? `réf. ${r.reference}` : null,
      ]
        .filter(Boolean)
        .join(' — ');
      paragraphe(`• ${texte}`, 9.5);
    }
  }

  // Règlement.
  titreSection('Règlement');
  const lignesReglement = [
    `Mode de paiement : ${libelleModePaiement(data.reglement.mode)}.`,
    data.reglement.dateReception
      ? `Date de réception : ${dateLongue(data.reglement.dateReception)}.`
      : null,
    data.reglement.reference
      ? `Référence : ${data.reglement.reference}.`
      : null,
    `Statut : ${data.reglement.statut}.`,
  ].filter((ligne): ligne is string => Boolean(ligne));
  for (const ligne of lignesReglement) paragraphe(ligne);

  for (const mention of data.mentions ?? []) {
    titreSection(mention.titre);
    paragraphe(mention.texte);
  }

  y += 6;
  paragraphe(data.arretee, 10);

  // Signatures et cachet, sur fond gris comme la pièce papier.
  const hauteurCadre = 88;
  place(hauteurCadre + 10);
  y += 4;
  page.rect(MARGE, y, LARGEUR, hauteurCadre, CADRE);
  const moitie = LARGEUR / 2;
  page.text(data.signatures.client, MARGE + 12, y + 20, {
    size: 10,
    color: TEXTE,
  });
  page.text('Signature :', MARGE + 12, y + 48, { size: 10, color: TEXTE });
  page.text(data.signatures.mtm, MARGE + moitie + 12, y + 20, {
    size: 10,
    color: TEXTE,
  });
  page.text(
    'Nom, qualité, signature et cachet :',
    MARGE + moitie + 12,
    y + 35,
    { size: 10, color: TEXTE },
  );
  if (data.signatures.signataireMtm) {
    page.text(data.signatures.signataireMtm, MARGE + moitie + 12, y + 52, {
      size: 9.5,
      color: GRIS,
    });
  }
  y += hauteurCadre;

  drawPied(page, data.company, data.pied);
  return pdf.build();
}
