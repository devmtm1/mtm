import ExcelJS from 'exceljs';
import type {
  BalanceEtat,
  GrandLivreEtat,
  JournauxEtat,
  PeriodeEtat,
} from './etats.service';
import type { EtatTva } from './tva.service';
import type { EtatsFinanciers } from './etats-financiers.service';

/**
 * Les états comptables en Excel : une feuille par état, les montants en nombres (pour que le cabinet puisse refaire ses
 * calculs), les totaux en gras. La première ligne rappelle l'exercice et la période.
 */

const FORMAT_MONTANT = '#,##0.00;-#,##0.00;""';
const BLEU = 'FF1A4974';
const BLEU_PALE = 'FFEAF1F7';

const jour = (iso: string) => {
  const [a, m, j] = iso.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, j));
};

function feuille(
  classeur: ExcelJS.Workbook,
  nom: string,
  titre: string,
  periode: PeriodeEtat,
  colonnes: Array<{
    header: string;
    key: string;
    width: number;
    montant?: boolean;
    date?: boolean;
  }>,
): ExcelJS.Worksheet {
  const f = classeur.addWorksheet(nom, {
    views: [{ state: 'frozen', ySplit: 3 }],
  });
  f.columns = colonnes.map((c) => ({ key: c.key, width: c.width }));
  f.getRow(1).values = [titre];
  f.getRow(1).font = { bold: true, size: 13, color: { argb: BLEU } };
  f.getRow(2).values = [
    `Exercice ${periode.exercice.code} — du ${periode.du.split('-').reverse().join('/')} au ${periode.au
      .split('-')
      .reverse()
      .join(
        '/',
      )} — montants en FCFA — ${periode.brouillard ? 'pièces au brouillard comprises (simulation)' : 'pièces validées'}`,
  ];
  f.getRow(2).font = { italic: true, color: { argb: 'FF6B7280' } };
  const entete = f.getRow(3);
  entete.values = colonnes.map((c) => c.header);
  entete.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  entete.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BLEU } };
  });
  colonnes.forEach((c, i) => {
    const col = f.getColumn(i + 1);
    if (c.montant) col.numFmt = FORMAT_MONTANT;
    if (c.date) col.numFmt = 'dd/mm/yyyy';
  });
  return f;
}

function total(ligne: ExcelJS.Row): void {
  ligne.font = { bold: true, color: { argb: BLEU } };
  ligne.eachCell({ includeEmpty: true }, (cell) => {
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: BLEU_PALE },
    };
  });
}

const fichier = async (classeur: ExcelJS.Workbook) =>
  Buffer.from(await classeur.xlsx.writeBuffer());

export async function excelBalance(etat: BalanceEtat): Promise<Buffer> {
  const classeur = new ExcelJS.Workbook();
  const general = etat.type === 'general';
  const f = feuille(
    classeur,
    'Balance',
    general ? 'Balance générale' : 'Balance des tiers',
    etat.periode,
    [
      { header: general ? 'Compte' : 'Tiers', key: 'cle', width: 12 },
      { header: 'Intitulé', key: 'intitule', width: 40 },
      { header: 'Ouverture débit', key: 'od', width: 16, montant: true },
      { header: 'Ouverture crédit', key: 'oc', width: 16, montant: true },
      { header: 'Mouvements débit', key: 'md', width: 16, montant: true },
      { header: 'Mouvements crédit', key: 'mc', width: 16, montant: true },
      { header: 'Solde débiteur', key: 'sd', width: 16, montant: true },
      { header: 'Solde créditeur', key: 'sc', width: 16, montant: true },
    ],
  );
  const valeurs = (t: BalanceEtat['totaux']) => ({
    od: t.ouverture.debit,
    oc: t.ouverture.credit,
    md: t.mouvements.debit,
    mc: t.mouvements.credit,
    sd: t.solde.debit,
    sc: t.solde.credit,
  });
  const classes = new Map(etat.classes.map((c) => [c.classe, c]));
  etat.lignes.forEach((l, i) => {
    f.addRow({ cle: l.cle, intitule: l.intitule, ...valeurs(l) });
    const classe = Number(l.cle.charAt(0));
    const suivante = etat.lignes[i + 1];
    if (general && (!suivante || Number(suivante.cle.charAt(0)) !== classe)) {
      const t = classes.get(classe);
      if (t)
        total(
          f.addRow({
            cle: `Classe ${classe}`,
            intitule: 'Total',
            ...valeurs(t),
          }),
        );
    }
  });
  total(
    f.addRow({
      cle: 'Total',
      intitule: 'Total général',
      ...valeurs(etat.totaux),
    }),
  );
  if (etat.ecarts.length && !etat.filtre) {
    f.addRow([
      `Attention : la balance ne s’équilibre pas ${etat.ecarts.join(', ')}.`,
    ]).font = {
      bold: true,
      color: { argb: 'FFB52C36' },
    };
  }
  return fichier(classeur);
}

export async function excelGrandLivre(etat: GrandLivreEtat): Promise<Buffer> {
  const classeur = new ExcelJS.Workbook();
  const general = etat.type === 'general';
  const f = feuille(
    classeur,
    'Grand livre',
    general ? 'Grand livre général' : 'Grand livre des tiers',
    etat.periode,
    [
      { header: general ? 'Compte' : 'Tiers', key: 'cle', width: 12 },
      { header: 'Date', key: 'date', width: 12, date: true },
      { header: 'Journal', key: 'journal', width: 9 },
      { header: 'Pièce', key: 'piece', width: 16 },
      { header: 'Libellé', key: 'libelle', width: 40 },
      { header: general ? 'Tiers' : 'Compte', key: 'contrepartie', width: 12 },
      { header: 'Échéance', key: 'echeance', width: 12, date: true },
      { header: 'Débit', key: 'debit', width: 16, montant: true },
      { header: 'Crédit', key: 'credit', width: 16, montant: true },
      { header: 'Solde', key: 'solde', width: 16, montant: true },
    ],
  );
  // Le solde est signé : positif débiteur, négatif créditeur.
  f.getColumn('solde').numFmt = '#,##0.00" D";#,##0.00" C";0';
  for (const c of etat.comptes) {
    f.addRow({ cle: c.cle, libelle: c.intitule }).font = { bold: true };
    if (c.report !== 0)
      f.addRow({ cle: c.cle, libelle: 'Report', solde: c.report });
    for (const l of c.lignes) {
      f.addRow({
        cle: c.cle,
        date: jour(l.date),
        journal: l.journal,
        piece: l.piece ?? 'brouillard',
        libelle: l.libelle,
        contrepartie: l.contrepartie ?? '',
        echeance: l.echeance ? jour(l.echeance) : null,
        debit: l.debit,
        credit: l.credit,
        solde: l.solde,
      });
    }
    total(
      f.addRow({
        cle: c.cle,
        libelle: `Total ${c.cle}`,
        debit: c.mouvements.debit,
        credit: c.mouvements.credit,
        solde: c.solde,
      }),
    );
  }
  total(
    f.addRow({
      cle: 'Total',
      libelle: 'Total général',
      debit: etat.totaux.mouvements.debit,
      credit: etat.totaux.mouvements.credit,
    }),
  );
  return fichier(classeur);
}

export async function excelJournaux(etat: JournauxEtat): Promise<Buffer> {
  const classeur = new ExcelJS.Workbook();
  const f = feuille(classeur, 'Journaux', 'Journaux', etat.periode, [
    { header: 'Journal', key: 'journal', width: 9 },
    { header: 'Date', key: 'date', width: 12, date: true },
    { header: 'Pièce', key: 'piece', width: 16 },
    { header: 'Référence', key: 'reference', width: 14 },
    { header: 'Compte', key: 'compte', width: 10 },
    { header: 'Tiers', key: 'tiers', width: 11 },
    { header: 'Section', key: 'section', width: 10 },
    { header: 'Libellé', key: 'libelle', width: 40 },
    { header: 'Débit', key: 'debit', width: 16, montant: true },
    { header: 'Crédit', key: 'credit', width: 16, montant: true },
  ]);
  for (const j of etat.journaux) {
    for (const p of j.pieces) {
      for (const l of p.lignes) {
        f.addRow({
          journal: j.journal.code,
          date: jour(p.date),
          piece: p.numero ?? 'brouillard',
          reference: p.reference ?? '',
          compte: l.compte,
          tiers: l.tiers ?? '',
          section: l.section ?? '',
          libelle: l.libelle,
          debit: l.debit,
          credit: l.credit,
        });
      }
    }
    total(
      f.addRow({
        journal: j.journal.code,
        libelle: `Total ${j.journal.intitule}`,
        ...j.totaux,
      }),
    );
  }

  const c = feuille(
    classeur,
    'Centralisateur',
    'Journal centralisateur',
    etat.periode,
    [
      { header: 'Journal', key: 'journal', width: 12 },
      { header: 'Mois', key: 'mois', width: 12 },
      { header: 'Débit', key: 'debit', width: 18, montant: true },
      { header: 'Crédit', key: 'credit', width: 18, montant: true },
    ],
  );
  for (const l of etat.centralisateur) c.addRow(l);
  total(c.addRow({ journal: 'Total', ...etat.totaux }));
  return fichier(classeur);
}

/**
 * La TVA et les retenues d'un mois : une feuille « Déclaration » (ce qui se reporte), une feuille de détail de la TVA
 * par pièce, une feuille des retenues par nature et par bénéficiaire.
 */
export async function excelTva(
  etat: EtatTva,
  periode: PeriodeEtat,
): Promise<Buffer> {
  const classeur = new ExcelJS.Workbook();
  const titre = `TVA et retenues à la source — ${etat.libelleMois}`;
  const d = etat.declaration;

  const decl = feuille(classeur, 'Déclaration', titre, periode, [
    { header: 'Ligne', key: 'libelle', width: 48 },
    { header: 'Montant', key: 'montant', width: 18, montant: true },
  ]);
  for (const [libelle, montant] of [
    ['Opérations taxables (hors taxe)', d.baseCollectee],
    ['TVA collectée', d.tvaCollectee],
    ['TVA déductible sur immobilisations', d.deductibleImmobilisations],
    ['TVA déductible sur autres biens et services', d.deductibleAutres],
    ['Crédit de TVA du mois précédent', d.creditAnterieur],
  ] as const)
    decl.addRow({ libelle, montant });
  total(
    decl.addRow(
      d.creditAReporter > 0
        ? { libelle: 'Crédit de TVA à reporter', montant: d.creditAReporter }
        : { libelle: 'TVA due', montant: d.tvaDue },
    ),
  );

  const tva = feuille(classeur, 'TVA', titre, periode, [
    { header: 'Compte', key: 'compte', width: 10 },
    { header: 'Nature', key: 'famille', width: 14 },
    { header: 'Date', key: 'date', width: 12, date: true },
    { header: 'Pièce', key: 'piece', width: 18 },
    { header: 'Libellé', key: 'libelle', width: 40 },
    { header: 'Tiers', key: 'tiers', width: 28 },
    { header: 'Base HT', key: 'base', width: 16, montant: true },
    { header: 'TVA', key: 'tva', width: 16, montant: true },
  ]);
  for (const c of etat.comptes) {
    for (const l of etat.detail.filter((x) => x.compteNumero === c.numero))
      tva.addRow({
        compte: c.numero,
        famille: c.famille === 'collectee' ? 'Collectée' : 'Déductible',
        date: jour(l.date),
        piece: l.piece,
        libelle: l.libelle,
        tiers: l.tiers ? `${l.tiers.code} — ${l.tiers.intitule}` : '',
        base: l.base,
        tva: l.tva,
      });
    total(
      tva.addRow({
        compte: c.numero,
        libelle: `Total ${c.numero} — ${c.intitule}`,
        base: c.base,
        tva: c.tva,
      }),
    );
  }

  const ret = feuille(classeur, 'Retenues', titre, periode, [
    { header: 'Compte', key: 'compte', width: 10 },
    { header: 'Nature', key: 'nature', width: 36 },
    { header: 'Bénéficiaire', key: 'beneficiaire', width: 36 },
    { header: 'Lignes', key: 'lignes', width: 8 },
    { header: 'Retenu', key: 'retenu', width: 16, montant: true },
    { header: 'Versé à l’État', key: 'verse', width: 16, montant: true },
  ]);
  for (const n of etat.retenues.natures) {
    for (const b of n.beneficiaires)
      ret.addRow({
        compte: n.compteNumero,
        nature: n.intitule,
        beneficiaire: b.tiers
          ? `${b.tiers.code} — ${b.tiers.intitule}`
          : 'Sans bénéficiaire',
        lignes: b.lignes,
        retenu: b.retenu,
        verse: b.verse,
      });
    total(
      ret.addRow({
        compte: n.compteNumero,
        nature: 'Total',
        retenu: n.retenu,
        verse: n.verse,
      }),
    );
  }
  return fichier(classeur);
}

/**
 * Les états financiers en un classeur, pour le cabinet (liasse fiscale) : bilan, compte de résultat, flux de trésorerie,
 * notes 3A et 3C, détail des postes, et la balance avec la rubrique de chaque compte.
 */
export async function excelEtatsFinanciers(
  e: EtatsFinanciers,
): Promise<Buffer> {
  const classeur = new ExcelJS.Workbook();
  const p = e.periode;
  const prec = e.precedent ? `Net ${e.precedent.code}` : 'Exercice précédent';
  const suffixe = e.definitif ? ' — états définitifs' : ' — états provisoires';

  const actif = feuille(classeur, 'Bilan actif', `Bilan — actif${suffixe}`, p, [
    { header: 'Réf.', key: 'code', width: 7 },
    { header: 'Actif', key: 'libelle', width: 50 },
    { header: 'Brut', key: 'brut', width: 17, montant: true },
    {
      header: 'Amort. et dépréc.',
      key: 'amortissements',
      width: 17,
      montant: true,
    },
    { header: `Net ${p.exercice.code}`, key: 'net', width: 17, montant: true },
    { header: prec, key: 'precedent', width: 17, montant: true },
  ]);
  for (const l of e.bilan.actif) {
    const r = actif.addRow(l);
    if (l.total) total(r);
  }

  const lignes = (
    nom: string,
    titre: string,
    entete: string,
    donnees: ReadonlyArray<{
      code: string;
      libelle: string;
      total: boolean;
      montant: number;
      precedent: number | null;
    }>,
  ) => {
    const f = feuille(classeur, nom, `${titre}${suffixe}`, p, [
      { header: 'Réf.', key: 'code', width: 7 },
      { header: entete, key: 'libelle', width: 60 },
      { header: p.exercice.code, key: 'montant', width: 17, montant: true },
      {
        header: e.precedent?.code ?? 'Exercice précédent',
        key: 'precedent',
        width: 17,
        montant: true,
      },
    ]);
    for (const l of donnees) {
      const r = f.addRow(l);
      if (l.total) total(r);
    }
  };
  lignes('Bilan passif', 'Bilan — passif', 'Passif', e.bilan.passif);
  lignes('Compte de résultat', 'Compte de résultat', 'Libellé', e.resultat);
  lignes(
    'Flux de trésorerie',
    'Tableau des flux de trésorerie',
    'Libellé',
    e.flux,
  );

  const note = (
    nom: string,
    titre: string,
    donnees: typeof e.notes.immobilisations,
    aug: string,
    dim: string,
  ) => {
    const f = feuille(classeur, nom, titre, p, [
      { header: 'Réf.', key: 'code', width: 7 },
      { header: 'Poste', key: 'libelle', width: 46 },
      { header: 'Ouverture', key: 'ouverture', width: 17, montant: true },
      { header: aug, key: 'augmentations', width: 17, montant: true },
      { header: dim, key: 'diminutions', width: 17, montant: true },
      { header: 'Clôture', key: 'cloture', width: 17, montant: true },
    ]);
    for (const l of donnees) f.addRow(l);
  };
  note(
    'Note 3A',
    'Note 3A — Immobilisations brutes',
    e.notes.immobilisations,
    'Acquisitions',
    'Cessions et sorties',
  );
  note(
    'Note 3C',
    'Note 3C — Amortissements',
    e.notes.amortissements,
    'Dotations',
    'Reprises et sorties',
  );

  // Les états archivés avant l'ajout des notes 7 à 20 ne les ont pas.
  const annexes =
    (e.notes as { annexes?: typeof e.notes.annexes }).annexes ?? [];
  if (annexes.length) {
    const f = feuille(
      classeur,
      'Notes 7 à 20',
      'Notes annexes : créances, trésorerie, capitaux propres et dettes (à confirmer par l’expert-comptable)',
      p,
      [
        { header: 'Note', key: 'note', width: 7 },
        { header: 'Compte', key: 'numero', width: 12 },
        { header: 'Intitulé', key: 'intitule', width: 50 },
        { header: p.exercice.code, key: 'montant', width: 17, montant: true },
        {
          header: e.precedent?.code ?? 'Exercice précédent',
          key: 'precedent',
          width: 17,
          montant: true,
        },
      ],
    );
    for (const note of annexes) {
      total(
        f.addRow({
          note: note.numero,
          numero: '',
          intitule: `Note ${note.numero} — ${note.titre}`,
          montant: note.total,
          precedent: note.precedent,
        }),
      );
      for (const l of note.lignes) f.addRow({ note: note.numero, ...l });
    }
  }

  const postes = feuille(
    classeur,
    'Détail des postes',
    'Détail des postes : les comptes de chaque rubrique',
    p,
    [
      { header: 'Réf.', key: 'code', width: 7 },
      { header: 'Compte', key: 'numero', width: 12 },
      { header: 'Intitulé', key: 'intitule', width: 50 },
      { header: 'Montant', key: 'montant', width: 17, montant: true },
    ],
  );
  for (const poste of e.notes.postes) {
    total(
      postes.addRow({ code: poste.code, numero: '', intitule: poste.libelle }),
    );
    for (const c of poste.comptes) postes.addRow({ code: poste.code, ...c });
  }

  const balance = feuille(
    classeur,
    'Balance',
    'Balance générale avec les rubriques des états',
    p,
    [
      { header: 'Compte', key: 'numero', width: 12 },
      { header: 'Intitulé', key: 'intitule', width: 40 },
      { header: 'Rubrique', key: 'rubrique', width: 18 },
      {
        header: 'Ouverture (D − C)',
        key: 'ouverture',
        width: 17,
        montant: true,
      },
      { header: 'Mouvements débit', key: 'debit', width: 17, montant: true },
      { header: 'Mouvements crédit', key: 'credit', width: 17, montant: true },
      { header: 'Solde (D − C)', key: 'solde', width: 17, montant: true },
    ],
  );
  for (const b of e.balance) balance.addRow(b);
  if (e.archive) {
    balance.addRow([]);
    balance.addRow([
      `États archivés le ${e.archive.archiveLe.slice(0, 10).split('-').reverse().join('/')} — empreinte SHA-256 ${e.archive.empreinte}`,
    ]);
  }
  return fichier(classeur);
}
