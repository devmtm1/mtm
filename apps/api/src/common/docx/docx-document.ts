import JSZip from 'jszip';

/**
 * Document Word (.docx) minimal et standard, pour les pièces que l'équipe doit pouvoir modifier avant de les remettre
 * (protocoles) : paragraphes, titres, puces, tableaux, en-tête et pied de page numéroté. Le fichier s'ouvre et se
 * modifie dans Word, LibreOffice et Google Docs. Aucune mise en page complexe : du texte que l'on retouche facilement.
 */
export interface DocxRun {
  texte: string;
  gras?: boolean;
  /** Taille en points (10 par défaut). */
  taille?: number;
  /** Couleur hexadécimale, ex. « #1A4974 ». */
  couleur?: string;
}

export type DocxBloc =
  | {
      type: 'paragraphe';
      runs: DocxRun[];
      alignement?: 'left' | 'center' | 'right' | 'both';
      /** Espace après le paragraphe, en points (6 par défaut). */
      espaceApres?: number;
      /** Espace avant le paragraphe, en points. */
      espaceAvant?: number;
      /** Retrait à gauche, en points (puces). */
      retrait?: number;
      /** Le paragraphe reste sur la même page que le suivant (titres). */
      avecSuivant?: boolean;
    }
  | {
      type: 'tableau';
      colonnes: Array<{
        libelle: string;
        largeur: number;
        alignement?: 'left' | 'right';
      }>;
      lignes: string[][];
    };

export interface DocxOptions {
  titre: string;
  /** Lignes de l'en-tête de chaque page (nom de la société, coordonnées). */
  entete: DocxRun[][];
  /** Texte du pied de page ; « page X/Y » est ajouté. */
  pied: string;
}

const LARGEUR_UTILE = 9638; // A4 moins deux marges de 2 cm, en vingtièmes de point.
const ENTETE_TABLEAU = '1A4974';
const BORDURE = 'C9D3DD';

function echapper(texte: string): string {
  return texte
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function couleur(hex: string | undefined): string | null {
  return hex ? hex.replace('#', '').toUpperCase() : null;
}

function run(r: DocxRun): string {
  const proprietes = [
    r.gras ? '<w:b/>' : '',
    couleur(r.couleur) ? `<w:color w:val="${couleur(r.couleur)}"/>` : '',
    r.taille
      ? `<w:sz w:val="${Math.round(r.taille * 2)}"/><w:szCs w:val="${Math.round(r.taille * 2)}"/>`
      : '',
  ].join('');
  // Un retour à la ligne dans le texte devient un saut de ligne Word.
  const morceaux = r.texte
    .split('\n')
    .map((ligne) => `<w:t xml:space="preserve">${echapper(ligne)}</w:t>`);
  return `<w:r>${proprietes ? `<w:rPr>${proprietes}</w:rPr>` : ''}${morceaux.join('<w:br/>')}</w:r>`;
}

function paragraphe(bloc: Extract<DocxBloc, { type: 'paragraphe' }>): string {
  const pPr = [
    bloc.avecSuivant ? '<w:keepNext/>' : '',
    `<w:spacing w:before="${Math.round((bloc.espaceAvant ?? 0) * 20)}" w:after="${Math.round((bloc.espaceApres ?? 6) * 20)}"/>`,
    bloc.retrait
      ? `<w:ind w:left="${Math.round(bloc.retrait * 20)}" w:hanging="${Math.round(bloc.retrait * 10)}"/>`
      : '',
    bloc.alignement && bloc.alignement !== 'left'
      ? `<w:jc w:val="${bloc.alignement}"/>`
      : '',
  ].join('');
  return `<w:p><w:pPr>${pPr}</w:pPr>${bloc.runs.map(run).join('')}</w:p>`;
}

function cellule(
  texte: string,
  largeur: number,
  options: { entete?: boolean; alignement?: 'left' | 'right' },
): string {
  const tcPr = `<w:tcW w:w="${largeur}" w:type="dxa"/>${options.entete ? `<w:shd w:val="clear" w:color="auto" w:fill="${ENTETE_TABLEAU}"/>` : ''}`;
  const jc = options.alignement === 'right' ? '<w:jc w:val="right"/>' : '';
  const r = run({
    texte,
    gras: options.entete,
    couleur: options.entete ? '#FFFFFF' : undefined,
    taille: 9.5,
  });
  return `<w:tc><w:tcPr>${tcPr}</w:tcPr><w:p><w:pPr><w:spacing w:before="40" w:after="40"/>${jc}</w:pPr>${r}</w:p></w:tc>`;
}

function tableau(bloc: Extract<DocxBloc, { type: 'tableau' }>): string {
  const total = bloc.colonnes.reduce((somme, c) => somme + c.largeur, 0);
  const largeurs = bloc.colonnes.map((c) =>
    Math.round((c.largeur / total) * LARGEUR_UTILE),
  );
  const bordure = (cote: string) =>
    `<w:${cote} w:val="single" w:sz="4" w:space="0" w:color="${BORDURE}"/>`;
  const tblPr = `<w:tblPr><w:tblW w:w="${LARGEUR_UTILE}" w:type="dxa"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(bordure).join('')}</w:tblBorders><w:tblCellMar><w:left w:w="100" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr>`;
  const grille = `<w:tblGrid>${largeurs.map((l) => `<w:gridCol w:w="${l}"/>`).join('')}</w:tblGrid>`;
  const entete = `<w:tr><w:trPr><w:tblHeader/><w:cantSplit/></w:trPr>${bloc.colonnes
    .map((c, i) =>
      cellule(c.libelle, largeurs[i], {
        entete: true,
        alignement: c.alignement,
      }),
    )
    .join('')}</w:tr>`;
  const lignes = bloc.lignes
    .map(
      (ligne) =>
        `<w:tr><w:trPr><w:cantSplit/></w:trPr>${ligne
          .map((texte, i) =>
            cellule(texte, largeurs[i], {
              alignement: bloc.colonnes[i]?.alignement,
            }),
          )
          .join('')}</w:tr>`,
    )
    .join('');
  // Un paragraphe vide après le tableau : Word en exige un entre deux tableaux, et il aère la suite.
  return `<w:tbl>${tblPr}${grille}${entete}${lignes}</w:tbl><w:p><w:pPr><w:spacing w:before="0" w:after="120"/></w:pPr></w:p>`;
}

const ESPACES =
  'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';

export class DocxDocument {
  private readonly blocs: DocxBloc[] = [];

  constructor(private readonly options: DocxOptions) {}

  ajouter(bloc: DocxBloc): void {
    this.blocs.push(bloc);
  }

  async toBuffer(): Promise<Buffer> {
    const zip = new JSZip();
    // Pas d'entrées « dossier » dans l'archive : un .docx n'en contient pas.
    const fichier = (nom: string, contenu: string): void => {
      zip.file(nom, contenu, { createFolders: false });
    };
    fichier(
      '[Content_Types].xml',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>
<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>
<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
</Types>`,
    );
    fichier(
      '_rels/.rels',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
</Relationships>`,
    );
    fichier(
      'docProps/core.xml',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${echapper(this.options.titre)}</dc:title><dc:creator>MTM Immobilier</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${new Date().toISOString().slice(0, 19)}Z</dcterms:created></cp:coreProperties>`,
    );
    fichier(
      'word/_rels/document.xml.rels',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>
<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>
</Relationships>`,
    );
    fichier(
      'word/styles.xml',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles ${ESPACES}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial" w:cs="Arial"/><w:color w:val="1F2937"/><w:sz w:val="20"/><w:szCs w:val="20"/><w:lang w:val="fr-FR"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>`,
    );
    const entete = this.options.entete
      .map(
        (ligne, index) =>
          `<w:p><w:pPr><w:spacing w:after="${index === this.options.entete.length - 1 ? 160 : 0}"/><w:jc w:val="center"/></w:pPr>${ligne.map(run).join('')}</w:p>`,
      )
      .join('');
    fichier(
      'word/header1.xml',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:hdr ${ESPACES}>${entete}</w:hdr>`,
    );
    const champ = (code: string) =>
      `<w:r><w:rPr><w:sz w:val="15"/></w:rPr><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:rPr><w:sz w:val="15"/></w:rPr><w:instrText xml:space="preserve"> ${code} </w:instrText></w:r><w:r><w:rPr><w:sz w:val="15"/></w:rPr><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:rPr><w:sz w:val="15"/></w:rPr><w:t>1</w:t></w:r><w:r><w:rPr><w:sz w:val="15"/></w:rPr><w:fldChar w:fldCharType="end"/></w:r>`;
    const pied = `<w:p><w:pPr><w:spacing w:after="0"/><w:jc w:val="center"/></w:pPr>${run({ texte: `${this.options.pied} — page `, taille: 7.5, couleur: '#6B7280' })}${champ('PAGE')}${run({ texte: '/', taille: 7.5, couleur: '#6B7280' })}${champ('NUMPAGES')}</w:p>`;
    fichier(
      'word/footer1.xml',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:ftr ${ESPACES}>${pied}</w:ftr>`,
    );

    const corps = this.blocs
      .map((bloc) =>
        bloc.type === 'tableau' ? tableau(bloc) : paragraphe(bloc),
      )
      .join('');
    const section =
      '<w:sectPr><w:headerReference w:type="default" r:id="rId2"/><w:footerReference w:type="default" r:id="rId3"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1418" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="454" w:gutter="0"/></w:sectPr>';
    fichier(
      'word/document.xml',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:document ${ESPACES}><w:body>${corps}${section}</w:body></w:document>`,
    );
    return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
  }
}
