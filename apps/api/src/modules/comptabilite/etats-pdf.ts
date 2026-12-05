import {
  A4,
  PdfDocument,
  textWidth,
  type PdfFont,
} from '../../common/pdf/pdf-document';
import {
  ACCENT,
  BORDER,
  MUTED,
  NAVY,
  NAVY_SUBTLE,
  SUCCESS,
  TEXT,
  drawEntete,
  type Page,
  type Societe,
} from '../demarches/mission-pdf-kit';
import type {
  BalanceEtat,
  GrandLivreEtat,
  JournauxEtat,
  PeriodeEtat,
} from './etats.service';
import type { EtatTva } from './tva.service';
import type {
  DetailImmobilisation,
  ListeImmobilisations,
} from './immobilisations.service';

/**
 * Les états comptables en PDF : des tableaux serrés, comme une édition Sage, pour tenir beaucoup de lignes par page.
 * L'en-tête de la société ouvre la première page ; les suivantes rappellent l'état et la période en haut, et chaque
 * page porte son numéro en bas.
 */

const MARGE = 32;
const LARGEUR = A4.width - MARGE * 2;
const TAILLE = 7;
const HAUTEUR_LIGNE = 11;
const BAS = A4.height - 40;

interface Colonne {
  titre: string;
  largeur: number;
  droite?: boolean;
}

type Style = 'normal' | 'piece' | 'total' | 'titre';

/** 1234567.5 → « 1 234 567,50 » ; zéro → vide, pour que les colonnes se lisent. */
export function montantPdf(valeur: number, vide = true): string {
  if (vide && valeur === 0) return '';
  const signe = valeur < 0 ? '-' : '';
  const [entier, decimales] = Math.abs(valeur).toFixed(2).split('.');
  const groupe = entier.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${signe}${groupe}${decimales === '00' ? '' : `,${decimales}`}`;
}

/** Un solde signé, porté du côté qui l'emporte : « 12 000 D », « 3 500 C ». */
export function soldePdf(valeur: number): string {
  if (valeur === 0) return '0';
  return `${montantPdf(Math.abs(valeur))} ${valeur > 0 ? 'D' : 'C'}`;
}

const jour = (iso: string) => iso.split('-').reverse().join('/');

/** Coupe un texte trop long pour sa colonne, avec des points de suspension. */
function tenir(texte: string, largeur: number, police: PdfFont): string {
  if (textWidth(texte, police, TAILLE) <= largeur) return texte;
  let t = texte;
  while (t.length > 1 && textWidth(`${t}…`, police, TAILLE) > largeur)
    t = t.slice(0, -1);
  return `${t}…`;
}

class EditionEtat {
  private readonly pdf: PdfDocument;
  private page: Page;
  private y: number;
  private readonly pages: Page[] = [];

  constructor(
    private readonly titre: string,
    private readonly periode: PeriodeEtat,
    societe: Societe,
    private readonly colonnes: Colonne[],
  ) {
    this.pdf = new PdfDocument(`${titre} — ${periode.exercice.code}`);
    this.page = this.pdf.addPage();
    this.pages.push(this.page);
    drawEntete(this.page, societe, { hauteur: 72 });
    this.y = 96;
    this.page.text(titre, MARGE, this.y, {
      font: 'bold',
      size: 14,
      color: NAVY,
    });
    this.y += 14;
    this.page.text(this.sousTitre(), MARGE, this.y, { size: 8, color: MUTED });
    this.y += 14;
    this.entetes();
  }

  private sousTitre(): string {
    const p = this.periode;
    return [
      `Exercice ${p.exercice.code}`,
      `du ${jour(p.du)} au ${jour(p.au)}`,
      'montants en FCFA',
      p.brouillard
        ? 'pièces au brouillard comprises (simulation)'
        : 'pièces validées',
    ].join(' · ');
  }

  private entetes(): void {
    this.page.rect(MARGE, this.y, LARGEUR, HAUTEUR_LIGNE + 2, NAVY);
    this.cellules(
      this.colonnes.map((c) => c.titre),
      this.y,
      { police: 'bold', couleur: '#FFFFFF' },
    );
    this.y += HAUTEUR_LIGNE + 2;
  }

  private nouvellePage(): void {
    this.page = this.pdf.addPage();
    this.pages.push(this.page);
    this.y = MARGE;
    this.page.text(`${this.titre} — ${this.sousTitre()}`, MARGE, this.y, {
      size: 7,
      color: MUTED,
    });
    this.y += 8;
    this.entetes();
  }

  private place(hauteur: number): void {
    if (this.y + hauteur > BAS) this.nouvellePage();
  }

  private cellules(
    valeurs: string[],
    y: number,
    o: { police: PdfFont; couleur: string; fusion?: boolean },
  ): void {
    if (o.fusion) {
      // Une ligne de titre (un compte, une pièce) court sur toute la largeur.
      this.page.text(
        tenir(valeurs[0], LARGEUR - 6, o.police),
        MARGE + 3,
        y + 8,
        {
          font: o.police,
          size: TAILLE,
          color: o.couleur,
        },
      );
      return;
    }
    let x = MARGE;
    valeurs.forEach((v, i) => {
      const c = this.colonnes[i];
      const texte = tenir(v ?? '', c.largeur - 6, o.police);
      this.page.text(texte, c.droite ? x + c.largeur - 3 : x + 3, y + 8, {
        font: o.police,
        size: TAILLE,
        color: o.couleur,
        align: c.droite ? 'right' : 'left',
      });
      x += c.largeur;
    });
  }

  ligne(valeurs: string[], style: Style = 'normal'): void {
    this.place(HAUTEUR_LIGNE);
    if (style === 'total')
      this.page.rect(MARGE, this.y, LARGEUR, HAUTEUR_LIGNE, NAVY_SUBTLE);
    if (style === 'titre')
      this.page.rect(MARGE, this.y, LARGEUR, HAUTEUR_LIGNE, '#F7F8FA');
    this.cellules(valeurs, this.y, {
      police: style === 'normal' ? 'regular' : 'bold',
      couleur: style === 'normal' ? TEXT : NAVY,
      fusion: style === 'titre' || style === 'piece',
    });
    this.y += HAUTEUR_LIGNE;
    if (style === 'total')
      this.page.line(MARGE, this.y, MARGE + LARGEUR, this.y, BORDER);
  }

  /** Garde un bloc entier sur la page quand il est court (un compte et ses premières lignes). */
  garder(lignes: number): void {
    this.place(Math.min(lignes, 4) * HAUTEUR_LIGNE);
  }

  espace(): void {
    this.y += 5;
  }

  message(texte: string, couleur = MUTED): void {
    this.place(HAUTEUR_LIGNE + 4);
    this.y += 4;
    this.page.text(texte, MARGE, this.y + 8, {
      size: 8,
      color: couleur,
      width: LARGEUR,
    });
    this.y += HAUTEUR_LIGNE;
  }

  /** Une deuxième table, avec ses propres colonnes (le centralisateur après les journaux). */
  section(titre: string, colonnes: Colonne[]): void {
    this.place(40);
    this.y += 10;
    this.page.text(titre, MARGE, this.y + 8, {
      font: 'bold',
      size: 10,
      color: NAVY,
    });
    this.y += 16;
    this.colonnes.splice(0, this.colonnes.length, ...colonnes);
    this.entetes();
  }

  build(): Buffer {
    const genere = new Date().toLocaleDateString('fr-FR');
    this.pages.forEach((page, i) => {
      page.line(MARGE, A4.height - 28, MARGE + LARGEUR, A4.height - 28, BORDER);
      page.text(
        `${this.titre} — exercice ${this.periode.exercice.code} — édité le ${genere}`,
        MARGE,
        A4.height - 18,
        {
          size: 6.5,
          color: MUTED,
        },
      );
      page.text(
        `Page ${i + 1} / ${this.pages.length}`,
        MARGE + LARGEUR,
        A4.height - 18,
        {
          size: 6.5,
          color: MUTED,
          align: 'right',
        },
      );
    });
    return this.pdf.build();
  }
}

// ---------------------------------------------------------------- balance

export function renderBalance(etat: BalanceEtat, societe: Societe): Buffer {
  const general = etat.type === 'general';
  const titre = general ? 'Balance générale' : 'Balance des tiers';
  const e = new EditionEtat(titre, etat.periode, societe, [
    { titre: general ? 'Compte' : 'Tiers', largeur: 48 },
    { titre: 'Intitulé', largeur: 123 },
    { titre: 'Ouv. débit', largeur: 60, droite: true },
    { titre: 'Ouv. crédit', largeur: 60, droite: true },
    { titre: 'Mouv. débit', largeur: 60, droite: true },
    { titre: 'Mouv. crédit', largeur: 60, droite: true },
    { titre: 'Solde débit', largeur: 60, droite: true },
    { titre: 'Solde crédit', largeur: 60, droite: true },
  ]);
  const montants = (t: { ouverture: Sens; mouvements: Sens; solde: Sens }) => [
    montantPdf(t.ouverture.debit),
    montantPdf(t.ouverture.credit),
    montantPdf(t.mouvements.debit),
    montantPdf(t.mouvements.credit),
    montantPdf(t.solde.debit),
    montantPdf(t.solde.credit),
  ];
  if (etat.lignes.length === 0) e.message('Aucune écriture sur cette période.');
  const classes = new Map(etat.classes.map((c) => [c.classe, c]));
  etat.lignes.forEach((l, i) => {
    e.ligne([l.cle, l.intitule, ...montants(l)]);
    const suivante = etat.lignes[i + 1];
    const classe = Number(l.cle.charAt(0));
    if (general && (!suivante || Number(suivante.cle.charAt(0)) !== classe)) {
      const t = classes.get(classe);
      if (t) e.ligne(['', `Total classe ${classe}`, ...montants(t)], 'total');
      e.espace();
    }
  });
  e.ligne(['', 'Total général', ...montants(etat.totaux)], 'total');
  if (etat.ecarts.length) {
    e.message(
      etat.filtre
        ? 'Balance partielle (filtre sur les comptes) : elle n’a pas à s’équilibrer.'
        : `Attention : la balance ne s’équilibre pas ${etat.ecarts.join(', ')}.`,
      etat.filtre ? MUTED : '#B52C36',
    );
  }
  return e.build();
}

interface Sens {
  debit: number;
  credit: number;
}

// ---------------------------------------------------------------- grand livre

export function renderGrandLivre(
  etat: GrandLivreEtat,
  societe: Societe,
): Buffer {
  const general = etat.type === 'general';
  const e = new EditionEtat(
    general ? 'Grand livre général' : 'Grand livre des tiers',
    etat.periode,
    societe,
    [
      { titre: 'Date', largeur: 42 },
      { titre: 'Jnl', largeur: 26 },
      { titre: 'Pièce', largeur: 70 },
      { titre: 'Libellé', largeur: 149 },
      { titre: general ? 'Tiers' : 'Compte', largeur: 46 },
      { titre: 'Débit', largeur: 62, droite: true },
      { titre: 'Crédit', largeur: 62, droite: true },
      { titre: 'Solde', largeur: 74, droite: true },
    ],
  );
  if (etat.comptes.length === 0)
    e.message('Aucune écriture sur cette période.');
  for (const c of etat.comptes) {
    e.garder(c.lignes.length + 3);
    e.ligne([`${c.cle} — ${c.intitule}`], 'titre');
    if (c.report !== 0)
      e.ligne([
        '',
        '',
        '',
        'Report au ' + jour(etat.periode.du),
        '',
        '',
        '',
        soldePdf(c.report),
      ]);
    for (const l of c.lignes) {
      e.ligne([
        jour(l.date),
        l.journal,
        l.piece ?? 'brouillard',
        l.libelle,
        l.contrepartie ?? '',
        montantPdf(l.debit),
        montantPdf(l.credit),
        soldePdf(l.solde),
      ]);
    }
    e.ligne(
      [
        '',
        '',
        '',
        `Total ${c.cle}`,
        '',
        montantPdf(c.mouvements.debit, false),
        montantPdf(c.mouvements.credit, false),
        soldePdf(c.solde),
      ],
      'total',
    );
    e.espace();
  }
  e.ligne(
    [
      '',
      '',
      '',
      'Total général',
      '',
      montantPdf(etat.totaux.mouvements.debit, false),
      montantPdf(etat.totaux.mouvements.credit, false),
      '',
    ],
    'total',
  );
  return e.build();
}

// ---------------------------------------------------------------- journaux

export function renderJournaux(etat: JournauxEtat, societe: Societe): Buffer {
  const e = new EditionEtat('Journaux', etat.periode, societe, [
    { titre: 'Compte', largeur: 50 },
    { titre: 'Tiers', largeur: 50 },
    { titre: 'Section', largeur: 40 },
    { titre: 'Libellé', largeur: 251 },
    { titre: 'Débit', largeur: 70, droite: true },
    { titre: 'Crédit', largeur: 70, droite: true },
  ]);
  if (etat.journaux.length === 0) e.message('Aucune pièce sur cette période.');
  for (const j of etat.journaux) {
    e.garder(4);
    e.ligne([`Journal ${j.journal.code} — ${j.journal.intitule}`], 'titre');
    for (const p of j.pieces) {
      e.garder(p.lignes.length + 1);
      e.ligne(
        [
          `${jour(p.date)} · ${p.numero ?? 'brouillard'} · ${p.libelle}${p.reference ? ` (réf. ${p.reference})` : ''}`,
        ],
        'piece',
      );
      for (const l of p.lignes) {
        e.ligne([
          l.compte,
          l.tiers ?? '',
          l.section ?? '',
          l.libelle,
          montantPdf(l.debit),
          montantPdf(l.credit),
        ]);
      }
    }
    e.ligne(
      [
        '',
        '',
        '',
        `Total ${j.journal.code}`,
        montantPdf(j.totaux.debit, false),
        montantPdf(j.totaux.credit, false),
      ],
      'total',
    );
    e.espace();
  }

  e.section('Journal centralisateur', [
    { titre: 'Journal', largeur: 140 },
    { titre: 'Mois', largeur: 140 },
    { titre: 'Débit', largeur: 125, droite: true },
    { titre: 'Crédit', largeur: 126, droite: true },
  ]);
  for (const l of etat.centralisateur) {
    e.ligne([
      l.journal,
      l.mois.split('-').reverse().join('/'),
      montantPdf(l.debit, false),
      montantPdf(l.credit, false),
    ]);
  }
  e.ligne(
    [
      'Total',
      '',
      montantPdf(etat.totaux.debit, false),
      montantPdf(etat.totaux.credit, false),
    ],
    'total',
  );
  return e.build();
}

// ---------------------------------------------------------------- relevé d'un tiers

/**
 * Le relevé du compte d'un tiers sur une période : le report, chaque écriture avec le solde qui court, et ce que le
 * solde final veut dire pour lui. Pour un propriétaire, c'est le compte rendu de gestion : les loyers encaissés pour
 * son compte, les honoraires retenus, les reversements, et ce qui lui revient encore.
 */
export function renderReleveTiers(
  etat: GrandLivreEtat,
  tiers: { code: string; intitule: string; type: string },
  societe: Societe,
  /** Pour un propriétaire : les loyers appelés pour lui et pas encore encaissés, en francs. */
  appeles = 0,
): Buffer {
  const proprietaire = tiers.type === 'proprietaire';
  const e = new EditionEtat(
    proprietaire
      ? `Compte rendu de gestion — ${tiers.intitule}`
      : `Relevé de compte — ${tiers.intitule}`,
    etat.periode,
    societe,
    [
      { titre: 'Date', largeur: 48 },
      { titre: 'Pièce', largeur: 76 },
      { titre: 'Libellé', largeur: 205 },
      {
        titre: proprietaire ? 'Retenu ou versé' : 'Débit',
        largeur: 62,
        droite: true,
      },
      {
        titre: proprietaire ? 'Pour vous' : 'Crédit',
        largeur: 62,
        droite: true,
      },
      { titre: 'Solde', largeur: 78, droite: true },
    ],
  );
  e.message(`Compte ${tiers.code}`);
  const comptes = etat.comptes;
  if (comptes.length === 0) e.message('Aucune écriture sur cette période.');
  let solde = 0;
  for (const c of comptes) {
    if (c.report !== 0)
      e.ligne([
        '',
        '',
        `Report au ${jour(etat.periode.du)}`,
        '',
        '',
        soldePdf(c.report),
      ]);
    for (const l of c.lignes)
      e.ligne([
        jour(l.date),
        l.piece ?? 'brouillard',
        l.libelle,
        montantPdf(l.debit),
        montantPdf(l.credit),
        soldePdf(l.solde),
      ]);
    e.ligne(
      [
        '',
        '',
        `Total de la période`,
        montantPdf(c.mouvements.debit, false),
        montantPdf(c.mouvements.credit, false),
        soldePdf(c.solde),
      ],
      'total',
    );
    solde += c.solde;
  }
  const montant = montantPdf(Math.abs(solde), false);
  e.espace();
  e.message(
    solde === 0
      ? `Au ${jour(etat.periode.au)}, le compte est soldé.`
      : solde < 0
        ? `Au ${jour(etat.periode.au)}, ${montant} FCFA ${proprietaire ? 'vous reviennent encore' : 'sont dus par MTM'}.`
        : `Au ${jour(etat.periode.au)}, ${montant} FCFA restent dus à MTM.`,
    NAVY,
  );
  if (appeles > 0)
    e.message(
      `Loyers appelés et pas encore encaissés : ${montantPdf(appeles, false)} FCFA. Ils vous seront crédités à leur encaissement.`,
    );
  return e.build();
}

/**
 * L'état de rapprochement bancaire d'une fin de mois, tel qu'il a été arrêté : le solde comptable, ce que la banque
 * n'a pas encore passé, ce que la comptabilité n'a pas encore passé, le solde attendu du relevé et l'écart.
 */
export function renderEtatRapprochement(
  etat: {
    banque: string;
    au: string;
    soldeReleve: number;
    soldeComptable: number;
    ecrituresEnAttente: number;
    releveNonComptabilise: number;
    ecart: number;
    enregistreLe: string;
    ecritures: ReadonlyArray<{
      date: string;
      piece: string | null;
      libelle: string;
      reference: string | null;
      montant: number;
    }>;
    releve: ReadonlyArray<{
      date: string;
      libelle: string;
      reference: string | null;
      montant: number;
    }>;
  },
  periode: PeriodeEtat,
  societe: Societe,
): Buffer {
  const e = new EditionEtat(
    `État de rapprochement au ${jour(etat.au)}`,
    periode,
    societe,
    [
      { titre: 'Date', largeur: 52 },
      { titre: 'Pièce', largeur: 82 },
      { titre: 'Libellé', largeur: 240 },
      { titre: 'Référence', largeur: 80 },
      { titre: 'Montant', largeur: 77, droite: true },
    ],
  );
  const signe = (v: number) => montantPdf(v, false);
  e.message(`Compte : ${etat.banque}`, NAVY);
  e.espace();
  e.ligne(
    ['', '', 'Solde comptable du compte', '', signe(etat.soldeComptable)],
    'total',
  );
  e.espace();
  e.ligne(['Écritures pas encore passées en banque (à retrancher)'], 'titre');
  if (etat.ecritures.length === 0) e.message('Aucune.');
  for (const l of etat.ecritures)
    e.ligne([
      jour(l.date),
      l.piece ?? '',
      l.libelle,
      l.reference ?? '',
      signe(l.montant),
    ]);
  e.ligne(['', '', 'Total', '', signe(etat.ecrituresEnAttente)], 'total');
  e.espace();
  e.ligne(['Lignes du relevé pas encore en comptabilité (à ajouter)'], 'titre');
  if (etat.releve.length === 0) e.message('Aucune.');
  for (const l of etat.releve)
    e.ligne([jour(l.date), '', l.libelle, l.reference ?? '', signe(l.montant)]);
  e.ligne(['', '', 'Total', '', signe(etat.releveNonComptabilise)], 'total');
  e.espace();
  const attendu =
    etat.soldeComptable - etat.ecrituresEnAttente + etat.releveNonComptabilise;
  e.ligne(['', '', 'Solde attendu du relevé', '', signe(attendu)], 'total');
  e.ligne(
    ['', '', 'Solde du relevé de la banque', '', signe(etat.soldeReleve)],
    'total',
  );
  e.ligne(['', '', 'Écart', '', signe(etat.ecart)], 'total');
  e.espace();
  e.message(
    etat.ecart === 0
      ? 'Le compte est rapproché : aucun écart.'
      : `Écart de ${montantPdf(Math.abs(etat.ecart), false)} FCFA à expliquer.`,
    etat.ecart === 0 ? SUCCESS : ACCENT,
  );
  e.message(
    `Entrées en banque en positif, sorties en négatif. État arrêté le ${jour(etat.enregistreLe.slice(0, 10))}.`,
  );
  return e.build();
}

/**
 * La TVA et les retenues à la source d'un mois : ce qui se reporte sur la déclaration, le détail par compte et par
 * pièce de la TVA collectée et déductible, puis les retenues par nature et par bénéficiaire. Avec la liquidation, si
 * elle est faite.
 */
export function renderTva(
  etat: EtatTva,
  periode: PeriodeEtat,
  societe: Societe,
): Buffer {
  const e = new EditionEtat(
    `TVA et retenues à la source — ${etat.libelleMois}`,
    periode,
    societe,
    [
      { titre: 'Date', largeur: 50 },
      { titre: 'Pièce', largeur: 80 },
      { titre: 'Libellé', largeur: 170 },
      { titre: 'Tiers', largeur: 95 },
      { titre: 'Base HT', largeur: 68, droite: true },
      { titre: 'TVA', largeur: 68, droite: true },
    ],
  );
  const m = (v: number) => montantPdf(v, false);
  const d = etat.declaration;
  e.ligne(['À reporter sur la déclaration'], 'titre');
  const report: Array<[string, number]> = [
    ['Opérations taxables (hors taxe)', d.baseCollectee],
    ['TVA collectée', d.tvaCollectee],
    ['TVA déductible sur immobilisations', d.deductibleImmobilisations],
    ['TVA déductible sur autres biens et services', d.deductibleAutres],
    ['Crédit de TVA du mois précédent', d.creditAnterieur],
  ];
  for (const [libelle, valeur] of report)
    e.ligne(['', '', libelle, '', '', m(valeur)]);
  e.ligne(
    d.creditAReporter > 0
      ? ['', '', 'Crédit de TVA à reporter', '', '', m(d.creditAReporter)]
      : ['', '', 'TVA due', '', '', m(d.tvaDue)],
    'total',
  );
  if (etat.brouillard > 0)
    e.message(
      `Pièces au brouillard touchant la TVA ou les retenues ce mois-ci, non comptées ici : ${etat.brouillard}.`,
      ACCENT,
    );

  for (const famille of ['collectee', 'deductible'] as const) {
    const comptes = etat.comptes.filter((c) => c.famille === famille);
    e.espace();
    e.ligne(
      [famille === 'collectee' ? 'TVA collectée' : 'TVA déductible'],
      'titre',
    );
    if (comptes.length === 0) e.message('Aucune ce mois-ci.');
    for (const c of comptes) {
      const lignes = etat.detail.filter((x) => x.compteNumero === c.numero);
      e.garder(lignes.length + 2);
      const taux = c.codes.map((x) => `${x.code} · ${x.taux} %`).join(', ');
      e.ligne(
        [`${c.numero} — ${c.intitule}${taux ? ` (${taux})` : ''}`],
        'piece',
      );
      for (const l of lignes)
        e.ligne([
          jour(l.date),
          l.piece,
          l.libelle,
          l.tiers?.intitule ?? '',
          m(l.base),
          m(l.tva),
        ]);
      e.ligne(['', '', `Total ${c.numero}`, '', m(c.base), m(c.tva)], 'total');
    }
  }

  const l = etat.liquidation;
  e.espace();
  if (l && !l.annulee) {
    e.message(
      `Liquidée par la pièce ${l.piece} du ${jour(l.date)} : ${l.creditAReporter > 0 ? `crédit de TVA à reporter ${m(l.creditAReporter)}` : `TVA due ${m(l.tvaDue)}`} FCFA.`,
      SUCCESS,
    );
    if (!l.aJour)
      e.message(
        'Des pièces ont été passées depuis la liquidation : les montants ci-dessus ne sont plus ceux liquidés.',
        ACCENT,
      );
  } else e.message('La TVA de ce mois n’est pas encore liquidée.');

  const r = etat.retenues;
  e.section('Retenues à la source', [
    { titre: 'Compte', largeur: 60 },
    { titre: 'Bénéficiaire', largeur: 260 },
    { titre: 'Lignes', largeur: 55, droite: true },
    { titre: 'Retenu', largeur: 78, droite: true },
    { titre: 'Versé à l’État', largeur: 78, droite: true },
  ]);
  if (r.natures.length === 0) e.message('Aucune retenue ce mois-ci.');
  for (const n of r.natures) {
    e.garder(n.beneficiaires.length + 2);
    e.ligne([`${n.compteNumero} — ${n.intitule}`], 'piece');
    for (const b of n.beneficiaires)
      e.ligne([
        '',
        b.tiers ? `${b.tiers.code} — ${b.tiers.intitule}` : 'Sans bénéficiaire',
        String(b.lignes),
        m(b.retenu),
        m(b.verse),
      ]);
    e.ligne([n.compteNumero, 'Total', '', m(n.retenu), m(n.verse)], 'total');
  }
  if (r.natures.length > 1)
    e.ligne(
      ['', 'Total des retenues', '', m(r.totalRetenu), m(r.totalVerse)],
      'total',
    );
  e.message(
    'Montants lus sur les comptes 443 (TVA collectée), 445 (TVA déductible) et 447 (retenues), pièces validées du mois, hors à-nouveaux et hors liquidation.',
  );
  return e.build();
}

/**
 * Le tableau d'amortissement d'une immobilisation : sa fiche, le plan par année, puis mois par mois avec ce qui est
 * déjà passé en comptabilité.
 */
export function renderTableauAmortissement(
  d: DetailImmobilisation,
  periode: PeriodeEtat,
  societe: Societe,
): Buffer {
  const e = new EditionEtat(
    `Tableau d’amortissement — ${d.code}`,
    periode,
    societe,
    [
      { titre: 'Période', largeur: 120 },
      { titre: 'Mois', largeur: 50, droite: true },
      { titre: 'Dotation', largeur: 90, droite: true },
      { titre: 'Cumul', largeur: 90, droite: true },
      { titre: 'Valeur nette', largeur: 90, droite: true },
      { titre: 'En comptabilité', largeur: 91 },
    ],
  );
  const m = (v: number) => montantPdf(v, false);
  e.message(`${d.code} — ${d.designation}`, NAVY);
  const fiche = [
    `Compte ${d.compteNumero}${d.compteAmortissementNumero ? `, amortissements ${d.compteAmortissementNumero}, dotations ${d.compteDotationNumero}` : ''}${d.section ? `, section ${d.section.code}` : ''}`,
    `Acquise le ${jour(d.dateAcquisition)}, mise en service le ${jour(d.dateMiseEnService)}${d.materiel ? `, objet MTM ${String(d.materiel.numero).padStart(4, '0')}` : ''}`,
    `Valeur d’origine ${m(d.valeurOrigine)} FCFA${d.valeurResiduelle ? `, valeur résiduelle ${m(d.valeurResiduelle)}` : ''}${d.dureeMois ? ` · linéaire sur ${d.dureeMois} mois, ${m(d.dotationMensuelle)} par mois` : ' · ne s’amortit pas'}`,
  ];
  for (const t of fiche) e.message(t);
  if (d.sortie)
    e.message(
      `Sortie le ${jour(d.sortie.date)} (pièce ${d.sortie.piece.numero})${d.sortie.prix ? `, cédée ${m(d.sortie.prix)} FCFA` : ''} : ${d.sortie.motif ?? ''}`,
      ACCENT,
    );
  e.espace();
  if (d.plan.length === 0) {
    e.message('Pas de plan d’amortissement.');
    return e.build();
  }
  e.ligne(['Par année'], 'titre');
  for (const a of d.parAnnee)
    e.ligne([a.annee, String(a.mois), m(a.dotation), m(a.cumul), m(a.vnc), '']);
  e.ligne(
    [
      'Total',
      String(d.plan.length),
      m(d.plan.reduce((t, l) => t + l.dotation, 0)),
      '',
      '',
      '',
    ],
    'total',
  );
  e.espace();
  e.ligne(['Mois par mois'], 'titre');
  const etats: Record<string, string> = {
    avant: 'Reprise (déjà dans les comptes)',
    passee: '',
    a_passer: 'À passer',
  };
  for (const l of d.plan)
    e.ligne([
      moisLettres(l.mois),
      '',
      m(l.dotation),
      m(l.cumul),
      m(l.vnc),
      l.piece ? l.piece.numero : etats[l.etat],
    ]);
  return e.build();
}

/** L'état des immobilisations à une date : par compte, la valeur d'origine, les amortissements et la valeur nette. */
export function renderEtatImmobilisations(
  l: ListeImmobilisations,
  periode: PeriodeEtat,
  societe: Societe,
): Buffer {
  const e = new EditionEtat(
    `État des immobilisations au ${jour(l.au)}`,
    periode,
    societe,
    [
      { titre: 'Fiche', largeur: 58 },
      { titre: 'Désignation', largeur: 168 },
      { titre: 'Mise en service', largeur: 62 },
      { titre: 'Durée', largeur: 40, droite: true },
      { titre: 'Valeur d’origine', largeur: 68, droite: true },
      { titre: 'Amortissements', largeur: 68, droite: true },
      { titre: 'Valeur nette', largeur: 67, droite: true },
    ],
  );
  const m = (v: number) => montantPdf(v, false);
  const enService = l.immobilisations.filter((i) => i.statut === 'en_service');
  if (enService.length === 0) e.message('Aucune immobilisation en service.');
  const comptes = [...new Set(enService.map((i) => i.compteNumero))].sort();
  for (const c of comptes) {
    const lignes = enService.filter((i) => i.compteNumero === c);
    e.garder(lignes.length + 2);
    e.ligne([`Compte ${c}`], 'piece');
    for (const i of lignes)
      e.ligne([
        i.code,
        i.designation,
        jour(i.dateMiseEnService),
        i.dureeMois ? `${i.dureeMois} m` : '—',
        m(i.valeurOrigine),
        m(i.amortissements),
        m(i.vnc),
      ]);
    const t = (champ: 'valeurOrigine' | 'amortissements' | 'vnc') =>
      m(lignes.reduce((s, i) => s + i[champ], 0));
    e.ligne(
      [
        '',
        `Total ${c}`,
        '',
        '',
        t('valeurOrigine'),
        t('amortissements'),
        t('vnc'),
      ],
      'total',
    );
  }
  if (comptes.length > 1)
    e.ligne(
      [
        '',
        'Total général',
        '',
        '',
        m(l.totaux.valeurOrigine),
        m(l.totaux.amortissements),
        m(l.totaux.vnc),
      ],
      'total',
    );
  const retard = enService.filter((i) => i.moisEnRetard > 0).length;
  if (retard > 0)
    e.message(
      `Dotations en retard sur ${retard} fiche${retard > 1 ? 's' : ''} : les amortissements ci-dessus sont ceux passés en comptabilité.`,
      ACCENT,
    );
  const sorties = l.immobilisations.filter((i) => i.statut !== 'en_service');
  if (sorties.length > 0) {
    e.espace();
    e.ligne(['Sorties'], 'titre');
    for (const i of sorties)
      e.ligne([
        i.code,
        i.designation,
        i.sortie ? jour(i.sortie.date) : '',
        i.statut === 'cedee' ? 'cédée' : 'rebut',
        m(i.valeurOrigine),
        '',
        i.sortie?.prix ? m(i.sortie.prix) : '',
      ]);
    e.message('Pour une sortie, la dernière colonne donne le prix de cession.');
  }
  return e.build();
}

const MOIS_COURTS = [
  'janv.',
  'févr.',
  'mars',
  'avr.',
  'mai',
  'juin',
  'juil.',
  'août',
  'sept.',
  'oct.',
  'nov.',
  'déc.',
];
const moisLettres = (mois: string) =>
  `${MOIS_COURTS[Number(mois.slice(5, 7)) - 1]} ${mois.slice(0, 4)}`;
