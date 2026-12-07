/**
 * Comptabilité de démonstration (environnement local jetable de `npm run dev:local`).
 *
 * Étape 1 : deux exercices, 2025 (janvier à novembre clôturés, décembre ouvert pour l'étape 16) et 2026 (janvier à octobre clôturés, novembre prêt à l'être,
 * décembre en cours). Étape 2 : le plan SYSCOHADA de référence est chargé par le seed ; on vérifie seulement qu'il est là.
 * Étape 3 : les journaux et sections usuels, un code taxe d'exemple (TVA à 18 %, à confirmer par l'expert-comptable), la
 * caisse rattachée à 5711 avec son journal CA1. Le reste (banque, Wave, Orange Money, catégories) est laissé à rattacher,
 * pour essayer l'écran « À rattacher ».
 * Étape 5 : un fournisseur d'exemple (Senelec) ; sa facture de novembre (HA) et son règlement en caisse (CA1), validés ;
 * une facture de décembre restée au brouillard ; un modèle de saisie « Facture Senelec ».
 * Étape 7 : les catégories « électricité et internet » (6052) et « transport » (6181) rattachées ; trois opérations de
 * Finances validées en décembre et un dépôt de la caisse en banque, avec leurs événements comptables. Au premier passage
 * du moteur (toutes les minutes), deux deviennent des pièces proposées ; la dépense de fournitures (catégorie non
 * rattachée) et le dépôt en banque (banque non rattachée) restent en erreur, pour essayer « À comptabiliser ».
 * Étape 8 : sous-comptes d'exemple 411100 « Locataires » et 471100 « Mandants — fonds à reverser », choisis comme
 * collectifs des locataires et des propriétaires ; règles « Honoraires de gestion » (7061, TVA18) et « Caution reçue »
 * (1651) réglées pour l'essai (à confirmer par l'expert-comptable) ; le loyer de décembre d'un bail en cours encaissé
 * en espèces et validé, avec son événement. Il devient une pièce qui crédite le propriétaire et retient les honoraires ;
 * le propriétaire apparaît dans Finances › Reversements › Loyers.
 * Étape 9 : sous-comptes d'exemple 411200 « Clients » et 401100 « Fournisseurs », choisis comme collectifs ; règles
 * des ventes (commission 7062 + TVA18, terrain de MTM sur 4191), des missions (7063 + TVA18, journal VT ; frais 6318) et
 * des chantiers (6058, paiements des clients sur 4191), toutes à confirmer par l'expert-comptable.
 * Étape 11 : l'appel des loyers, à partir des échéances du 1er novembre 2026, sur un compte d'attente d'exemple 471800
 * « Loyers appelés pour les mandants » (collectif, suivi par propriétaire ; à confirmer par l'expert-comptable), au
 * journal GL. Au premier passage du moteur, les loyers de novembre impayés débitent leurs locataires : ils apparaissent
 * dans la balance âgée. Le loyer de décembre encaissé d'avance (étape 8) attend son appel du 5 décembre.
 * Étape 12 : une banque fictive « Banque d'essai — rapprochement » rattachée à 5211, avec son journal BQE ; trois
 * pièces validées en novembre (deux remises d'espèces, un chèque Senelec) et son relevé de novembre et début décembre
 * (dont des frais et des agios sans écriture). Le relevé de fin novembre finit à 1 493 250 F avec le virement de loyer de l'étape 15.
 * Écrit directement dans la base fictive.
 *
 * Les rôles réels « comptable » et « direction » exigent la double authentification : pour essayer sans téléphone, le
 * compte de démonstration d'Awa Ndiaye reçoit, dans cette base jetable seulement, un rôle « essai_comptabilite » qui porte
 * les droits de la comptabilité (y compris rouvrir un mois). Rien de cela n'existe hors de la base locale.
 */
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);

const MOIS = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
const COMPTE_ESSAI = 'awa.ndiaye@mtm.test';
const COMPTE_CLOTURE = 'ibrahima.sow@mtm.test';
const DROITS_ESSAI = [
  'comptabilite:consulter',
  'comptabilite:creer',
  'comptabilite:modifier',
  'comptabilite:valider',
  'comptabilite:exporter',
  'comptabilite:administrer',
  'comptabilite:rouvrir',
  // Étape 8 : demander puis payer un reversement de loyers, pour suivre le compte du propriétaire jusqu'au bout.
  'finances:consulter',
  'finances:creer',
  'finances:payer',
  // Étape 9 : enregistrer et valider une dépense de chantier, pour la suivre jusqu'à sa pièce.
  'construction:consulter',
  'construction:modifier',
  'construction:payer',
  'construction:administrer',
];
/** Accorde les reversements demandés par le compte d'essai (on n'accorde pas sa propre demande). */
const COMPTE_ACCORD = 'mariama.ba@mtm.test';

async function connecter(urlBase) {
  const { default: pgLib } = await import(pathToFileURL(require.resolve('pg', { paths: [process.cwd()] })).href);
  const client = new pgLib.Client({ connectionString: urlBase });
  await client.connect();
  return client;
}

const iso = (annee, mois, jour) => new Date(Date.UTC(annee, mois, jour)).toISOString().slice(0, 10);

async function creerExercice(bd, annee, moisClotures, cloturePar) {
  const exercice = await bd.query(
    `INSERT INTO compta_exercices (id, code, libelle, debut, fin, statut, "updatedAt")
     VALUES (gen_random_uuid(), $1, $2, $3, $4, 'ouvert', now()) RETURNING id`,
    [String(annee), `Exercice ${annee}`, iso(annee, 0, 1), iso(annee, 11, 31)],
  );
  const exerciceId = exercice.rows[0].id;
  for (let m = 0; m < 12; m++) {
    const cloture = m < moisClotures;
    await bd.query(
      `INSERT INTO compta_periodes (id, "exerciceId", numero, libelle, debut, fin, statut, "clotureeLe", "clotureeParId", "updatedAt")
       VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8, now())`,
      [
        exerciceId,
        m + 1,
        `${MOIS[m]} ${annee}`,
        iso(annee, m, 1),
        iso(annee, m + 1, 0),
        cloture ? 'cloturee' : 'ouverte',
        // Clôturé quelques jours après la fin du mois, comme en vrai.
        cloture ? new Date(Date.UTC(annee, m + 1, 8, 10)) : null,
        cloture ? cloturePar : null,
      ],
    );
  }
}

const JOURNAUX = [
  ['VT', 'Ventes', 'ventes'],
  ['HA', 'Achats', 'achats'],
  ['GL', 'Gestion locative', 'operations_diverses'],
  ['OD', 'Opérations diverses', 'operations_diverses'],
  ['AN', 'À-nouveaux', 'a_nouveaux'],
];
const SECTIONS = [
  ['VEN', 'Ventes de terrains', 'vente'],
  ['LOC', 'Gestion locative', 'locatif'],
  ['SEJ', 'Séjours meublés', null],
  ['DEM', 'Démarches administratives', 'demarches'],
  ['LOT', 'Lotissements', null],
  ['CON', 'Construction', 'construction'],
  ['STR', 'Structure (frais généraux)', 'general'],
];

/** Étape 3 : de quoi voir chaque onglet des paramètres rempli, et l'écran « À rattacher » avec du travail. */
async function peuplerParametres(bd, auteur) {
  for (const [code, intitule, type] of JOURNAUX) {
    await bd.query(
      `INSERT INTO compta_journaux (id, code, intitule, type, "createdById", "updatedAt")
       VALUES (gen_random_uuid(), $1, $2, $3, $4, now())`,
      [code, intitule, type, auteur],
    );
  }
  for (const [code, intitule, activite] of SECTIONS) {
    await bd.query(
      `INSERT INTO compta_sections (id, code, intitule, activite, "createdById", "updatedAt")
       VALUES (gen_random_uuid(), $1, $2, $3, $4, now())`,
      [code, intitule, activite, auteur],
    );
  }
  // Exemple pour l'essai : le taux et le compte sont à confirmer par l'expert-comptable.
  await bd.query(
    `INSERT INTO compta_taxes (id, code, intitule, type, taux, "compteNumero", "createdById", "updatedAt")
     SELECT gen_random_uuid(), 'TVA18', 'TVA sur prestations de services', 'tva_collectee', 18, '4432', $1, now()
     WHERE EXISTS (SELECT 1 FROM compta_comptes WHERE numero = '4432')`,
    [auteur],
  );
  const caisse = (await bd.query(`SELECT id, nom FROM comptes_tresorerie WHERE code = 'CAISSE'`)).rows[0];
  const compteCaisse = (await bd.query(`SELECT 1 FROM compta_comptes WHERE numero = '5711'`)).rowCount;
  if (caisse && compteCaisse) {
    await bd.query(`UPDATE comptes_tresorerie SET "compteGeneralNumero" = '5711' WHERE id = $1`, [caisse.id]);
    await bd.query(
      `INSERT INTO compta_journaux (id, code, intitule, type, "compteNumero", "compteTresorerieId", "createdById", "updatedAt")
       VALUES (gen_random_uuid(), 'CA1', $1, 'tresorerie', '5711', $2, $3, now())`,
      [caisse.nom, caisse.id, auteur],
    );
  }
}

/**
 * Les fiches de démonstration créées par l'API ont déjà leur compte tiers ; celles écrites directement en base n'en ont
 * pas : on complète les propriétaires et les locataires, à la suite des codes déjà pris, comme « Créer les comptes
 * manquants ». Les clients et salariés restants se créent depuis l'écran, pour l'essayer.
 */
async function peuplerTiers(bd) {
  const lots = [
    ['proprietaire', 'PRO', 'proprietaires', '"proprietaireId"'],
    ['locataire', 'LOC', 'locataires', '"locataireId"'],
  ];
  for (const [type, prefixe, table, colonne] of lots) {
    const dernier = Number(
      (await bd.query('SELECT dernier FROM compta_compteurs_tiers WHERE type = $1', [type])).rows[0]?.dernier ?? 0,
    );
    const res = await bd.query(
      `INSERT INTO compta_tiers (id, code, type, intitule, ${colonne}, "updatedAt")
       SELECT gen_random_uuid(), $1 || lpad(($3 + row_number() OVER (ORDER BY f."createdAt", f.id))::text, 5, '0'), $2,
              trim(coalesce(f."firstName", '') || ' ' || coalesce(f."lastName", '')), f.id, now()
         FROM ${table} f
        WHERE NOT EXISTS (SELECT 1 FROM compta_tiers t WHERE t.${colonne} = f.id)`,
      [prefixe, type, dernier],
    );
    await bd.query(
      `INSERT INTO compta_compteurs_tiers (type, dernier, "updatedAt") VALUES ($1, $2, now())
       ON CONFLICT (type) DO UPDATE SET dernier = EXCLUDED.dernier, "updatedAt" = now()`,
      [type, dernier + res.rowCount],
    );
  }
}

/** Une pièce : écrite au brouillard, puis validée si demandé (la base vérifie elle-même l'équilibre). */
async function ecrirePiece(bd, { journal, date, libelle, reference, lignes, valider, auteur }) {
  const j = (await bd.query('SELECT id FROM compta_journaux WHERE code = $1', [journal])).rows[0];
  const periode = (
    await bd.query(
      `SELECT p.id, p."exerciceId" FROM compta_periodes p WHERE p.debut <= $1 AND p.fin >= $1`,
      [date],
    )
  ).rows[0];
  if (!j || !periode) return null;
  const total = lignes.reduce((t, l) => t + (l.debit ?? 0), 0);
  const piece = (
    await bd.query(
      `INSERT INTO compta_pieces (id, "journalId", "exerciceId", "periodeId", date, libelle, reference, "totalDebit", "totalCredit", "createdById", "updatedAt")
       VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $7, $8, now()) RETURNING id`,
      [j.id, periode.exerciceId, periode.id, date, libelle, reference, total, auteur],
    )
  ).rows[0];
  for (const [i, l] of lignes.entries()) {
    await bd.query(
      `INSERT INTO compta_lignes (id, "pieceId", ordre, "compteNumero", "tiersId", "sectionId", libelle, debit, credit, echeance)
       VALUES (gen_random_uuid(), $1, $2, $3,
               (SELECT id FROM compta_tiers WHERE code = $4), (SELECT id FROM compta_sections WHERE code = $5),
               $6, $7, $8, $9)`,
      [piece.id, i + 1, l.compte, l.tiers ?? null, l.section ?? null, libelle, l.debit ?? 0, l.credit ?? 0, l.echeance ?? null],
    );
  }
  if (valider) {
    const numero = (
      await bd.query(
        `INSERT INTO compta_compteurs_journaux ("journalId", "exerciceId", dernier, "updatedAt") VALUES ($1, $2, 1, now())
         ON CONFLICT ("journalId", "exerciceId") DO UPDATE SET dernier = compta_compteurs_journaux.dernier + 1, "updatedAt" = now()
         RETURNING dernier`,
        [j.id, periode.exerciceId],
      )
    ).rows[0].dernier;
    await bd.query(
      `UPDATE compta_pieces SET statut = 'validee', numero = $2, "valideeLe" = now(), "valideeParId" = $3 WHERE id = $1`,
      [piece.id, numero, auteur],
    );
  }
  return piece.id;
}

/** Étape 5 : quelques pièces, pour voir la liste, une pièce validée, et reprendre un brouillon. */
async function peuplerPieces(bd, auteur) {
  const comptes = (await bd.query(`SELECT numero FROM compta_comptes WHERE numero = ANY($1)`, [['6052', '4011', '5711']])).rowCount;
  if (comptes < 3) return 0;
  const dernier = Number(
    (await bd.query(`SELECT dernier FROM compta_compteurs_tiers WHERE type = 'fournisseur'`)).rows[0]?.dernier ?? 0,
  );
  const code = `FRS${String(dernier + 1).padStart(5, '0')}`;
  const fournisseur = (
    await bd.query(
      `INSERT INTO fournisseurs (id, nom, telephone, "createdById", "updatedAt")
       VALUES (gen_random_uuid(), 'Senelec', '33 839 30 30', $1, now()) RETURNING id`,
      [auteur],
    )
  ).rows[0];
  await bd.query(
    `INSERT INTO compta_tiers (id, code, type, intitule, "fournisseurId", "updatedAt")
     VALUES (gen_random_uuid(), $1, 'fournisseur', 'Senelec', $2, now())`,
    [code, fournisseur.id],
  );
  await bd.query(
    `INSERT INTO compta_compteurs_tiers (type, dernier, "updatedAt") VALUES ('fournisseur', $1, now())
     ON CONFLICT (type) DO UPDATE SET dernier = EXCLUDED.dernier, "updatedAt" = now()`,
    [dernier + 1],
  );
  const facture = (montant, date, echeance) => [
    { compte: '6052', section: 'STR', debit: montant },
    { compte: '4011', tiers: code, credit: montant, echeance },
  ];
  await ecrirePiece(bd, {
    journal: 'HA', date: '2026-11-12', libelle: 'Facture électricité novembre', reference: 'SEN-2611-0482',
    lignes: facture(118000, '2026-11-12', '2026-12-12'), valider: true, auteur,
  });
  await ecrirePiece(bd, {
    journal: 'CA1', date: '2026-11-20', libelle: 'Règlement Senelec novembre', reference: 'REÇU-1187',
    lignes: [
      { compte: '4011', tiers: code, debit: 118000 },
      { compte: '5711', credit: 118000 },
    ],
    valider: true, auteur,
  });
  await ecrirePiece(bd, {
    journal: 'HA', date: '2026-12-03', libelle: 'Facture électricité décembre', reference: 'SEN-2612-0511',
    lignes: facture(95000, '2026-12-03', '2027-01-03'), valider: false, auteur,
  });
  const ha = (await bd.query(`SELECT id FROM compta_journaux WHERE code = 'HA'`)).rows[0]?.id ?? null;
  await bd.query(
    `INSERT INTO compta_modeles_saisie (id, intitule, "journalId", libelle, lignes, "createdById", "updatedAt")
     VALUES (gen_random_uuid(), 'Facture Senelec', $1, 'Facture électricité', $2, $3, now())`,
    [
      ha,
      JSON.stringify([
        { compteNumero: '6052', tiersCode: null, sectionCode: 'STR', libelle: null, sens: 'debit', montant: null },
        { compteNumero: '4011', tiersCode: code, sectionCode: null, libelle: null, sens: 'credit', montant: null },
      ]),
      auteur,
    ],
  );
  return 3;
}

/**
 * Étape 7 : des opérations de Finances validées, avec l'événement que la validation dépose. Le moteur de l'API les
 * transforme à son prochain passage. Les opérations d'essai portent le préfixe « [Essai compta] » : on les retire avant
 * de les recréer.
 */
async function peuplerComptabilisation(bd) {
  const auteur = (await bd.query(`SELECT id FROM users WHERE email = $1`, [COMPTE_CLOTURE])).rows[0]?.id;
  const valideur = (await bd.query(`SELECT id FROM users WHERE email = $1`, [COMPTE_ESSAI])).rows[0]?.id;
  const caisse = (await bd.query(`SELECT id FROM comptes_tresorerie WHERE code = 'CAISSE'`)).rows[0];
  const banque = (await bd.query(`SELECT id FROM comptes_tresorerie WHERE type = 'banque' ORDER BY code LIMIT 1`)).rows[0];
  if (!auteur || !valideur || !caisse) return 0;

  for (const [categorie, compte] of [
    ['electricite_internet', '6052'],
    ['transport', '6181'],
  ]) {
    await bd.query(
      `INSERT INTO compta_rattachements_categories (id, sens, categorie, "compteNumero", "updatedAt")
       SELECT gen_random_uuid(), 'depense', $1, $2, now() WHERE EXISTS (SELECT 1 FROM compta_comptes WHERE numero = $2)`,
      [categorie, compte],
    );
  }

  await bd.query(`DELETE FROM operations_financieres WHERE libelle LIKE '[Essai compta]%'`);
  await bd.query(`DELETE FROM mouvements_fonds WHERE motif LIKE '[Essai compta]%'`);
  const operations = [
    ['electricite_internet', '[Essai compta] Abonnement internet Orange — décembre', 45000, '2026-12-01'],
    ['transport', '[Essai compta] Taxi pour la visite du chantier de Diamniadio', 12000, '2026-12-02'],
    ['fournitures', '[Essai compta] Cartouches d’encre pour l’imprimante', 28500, '2026-12-03'],
  ];
  let n = 0;
  for (const [categorie, libelle, montant, date] of operations) {
    const op = await bd.query(
      `INSERT INTO operations_financieres
         (id, sens, activite, categorie, libelle, montant, date, "modePaiement", statut, "createdById",
          "validatedById", "validatedAt", "compteId", "updatedAt")
       VALUES (gen_random_uuid(), 'depense', 'general', $1, $2, $3, $4, 'especes', 'validee', $5, $6, now(), $7, now())
       RETURNING id`,
      [categorie, libelle, montant, date, auteur, valideur, caisse.id],
    );
    await deposer(bd, 'operation_financiere', op.rows[0].id, 'validation', date, libelle, montant);
    n++;
  }
  if (banque) {
    const libelle = '[Essai compta] Dépôt de la recette en banque';
    const m = await bd.query(
      `INSERT INTO mouvements_fonds
         (id, type, "compteSourceId", "compteDestinationId", montant, date, motif, statut, "createdById",
          "confirmeParId", "confirmeLe", "updatedAt")
       VALUES (gen_random_uuid(), 'transfert', $1, $2, 150000, '2026-12-03', $3, 'confirme', $4, $5, now(), now())
       RETURNING id`,
      [caisse.id, banque.id, libelle, auteur, valideur],
    );
    await deposer(bd, 'mouvement_fonds', m.rows[0].id, 'confirmation', '2026-12-03', libelle, 150000);
    n++;
  }
  return n;
}

/** Étape 8 : les réglages d'essai de la gestion locative, et un loyer de décembre encaissé et validé. */
async function peuplerGestionLocative(bd) {
  const auteur = (await bd.query(`SELECT id FROM users WHERE email = $1`, [COMPTE_ESSAI])).rows[0]?.id;
  if (!auteur) return null;
  for (const [numero, intitule, parent] of [
    ['411100', 'Locataires', '4111'],
    ['471100', 'Mandants — fonds à reverser', '4711'],
  ]) {
    await bd.query(
      `INSERT INTO compta_comptes (id, numero, intitule, classe, nature, collectif, lettrable, "reportANouveau", origine, "updatedAt")
       SELECT gen_random_uuid(), $1, $2, 4, nature, true, true, 'detail', 'saisie', now()
         FROM compta_comptes WHERE numero = $3
       ON CONFLICT (numero) DO NOTHING`,
      [numero, intitule, parent],
    );
  }
  for (const [type, numero] of [
    ['locataire', '411100'],
    ['proprietaire', '471100'],
  ]) {
    await bd.query(
      `INSERT INTO compta_collectifs_tiers (type, "compteNumero", "modifieParId", "updatedAt") VALUES ($1, $2, $3, now())
       ON CONFLICT (type) DO UPDATE SET "compteNumero" = EXCLUDED."compteNumero"`,
      [type, numero, auteur],
    );
  }
  const taxe = (await bd.query(`SELECT id FROM compta_taxes WHERE code = 'TVA18'`)).rows[0]?.id ?? null;
  for (const [code, compte, taxeId] of [
    ['honoraires_gestion', '7061', taxe],
    ['caution', '1651', null],
  ]) {
    await bd.query(
      `INSERT INTO compta_regles (id, code, "compteNumero", "taxeId", "modifieParId", "updatedAt")
       VALUES (gen_random_uuid(), $1, $2, $3, $4, now())
       ON CONFLICT (code) DO UPDATE SET "compteNumero" = EXCLUDED."compteNumero", "taxeId" = EXCLUDED."taxeId"`,
      [code, compte, taxeId, auteur],
    );
  }

  // Le loyer de décembre d'un bail en cours, réglé en espèces : l'échéance est soldée, comme le ferait la validation.
  const echeance = (
    await bd.query(
      `SELECT e.id, e."montantPrevu", b.id AS "bailId", b."referenceInterne"
         FROM echeances_loyer e JOIN baux_locatifs b ON b.id = e."bailLocatifId"
        WHERE b.statut = 'actif' AND to_char(e.periode, 'YYYY-MM') = '2026-12' AND e.statut <> 'payee' AND e."montantPaye" = 0
        -- Le bail le plus à jour : ceux qui ont des loyers en retard restent en retard, pour la balance âgée (étape 11).
        ORDER BY (SELECT count(*) FROM echeances_loyer x
                   WHERE x."bailLocatifId" = b.id AND x.statut <> 'payee' AND x."dateEcheance" < '2026-12-01'),
                 b."createdAt"
        LIMIT 1`,
    )
  ).rows[0];
  if (!echeance) return { loyer: null };
  await bd.query(`UPDATE echeances_loyer SET "montantPaye" = "montantPrevu", statut = 'payee', "updatedAt" = now() WHERE id = $1`, [
    echeance.id,
  ]);
  const paiement = await bd.query(
    `INSERT INTO paiements_loyer (id, "bailLocatifId", "echeanceId", type, montant, "datePaiement", "modePaiement", reference,
                                  notes, statut, "recordedById", "validatedById", "validatedAt")
     VALUES (gen_random_uuid(), $1, $2, 'normal', $3, '2026-12-03', 'especes', 'ESSAI-COMPTA', '[Essai compta] Loyer de décembre',
             'valide', $4, $4, now())
     RETURNING id`,
    [echeance.bailId, echeance.id, echeance.montantPrevu, auteur],
  );
  await deposer(
    bd,
    'paiement_loyer',
    paiement.rows[0].id,
    'validation',
    '2026-12-03',
    `Loyer — bail ${echeance.referenceInterne}`,
    echeance.montantPrevu,
  );
  // Base jetable : une délégation d'essai (5 M F) pour accorder les reversements demandés par le compte d'essai.
  const accord = (await bd.query(`SELECT id FROM users WHERE email = $1`, [COMPTE_ACCORD])).rows[0]?.id;
  if (accord) {
    await bd.query(
      `INSERT INTO role_permissions ("roleId", "permissionId")
       SELECT ur."roleId", p.id FROM user_roles ur, permissions p
       WHERE ur."userId" = $1 AND p.name = 'finances:consulter' ON CONFLICT DO NOTHING`,
      [accord],
    );
    await bd.query(
      `INSERT INTO system_settings (id, key, value, "updatedAt") VALUES (gen_random_uuid(), 'finances.delegations', $1, now())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
      [JSON.stringify({ [accord]: 5_000_000 })],
    );
  }
  return { loyer: `${echeance.referenceInterne} (${Number(echeance.montantPrevu).toLocaleString('fr-FR')} F)` };
}

/**
 * Étape 9 : les réglages d'essai des ventes, des démarches et de la construction. Exemples à confirmer par
 * l'expert-comptable : dans le plan officiel, 7062 et 7063 sont « Hors Région » et « Aux entités du groupe ».
 */
async function peuplerActivites(bd) {
  const auteur = (await bd.query(`SELECT id FROM users WHERE email = $1`, [COMPTE_ESSAI])).rows[0]?.id;
  if (!auteur) return false;
  for (const [numero, intitule, parent] of [
    ['411200', 'Clients — ventes, démarches et chantiers', '4111'],
    ['401100', 'Fournisseurs', '4011'],
  ]) {
    await bd.query(
      `INSERT INTO compta_comptes (id, numero, intitule, classe, nature, collectif, lettrable, "reportANouveau", origine, "updatedAt")
       SELECT gen_random_uuid(), $1, $2, 4, nature, true, true, 'detail', 'saisie', now()
         FROM compta_comptes WHERE numero = $3
       ON CONFLICT (numero) DO NOTHING`,
      [numero, intitule, parent],
    );
  }
  for (const [type, numero] of [
    ['client', '411200'],
    ['fournisseur', '401100'],
  ]) {
    await bd.query(
      `INSERT INTO compta_collectifs_tiers (type, "compteNumero", "modifieParId", "updatedAt") VALUES ($1, $2, $3, now())
       ON CONFLICT (type) DO UPDATE SET "compteNumero" = EXCLUDED."compteNumero"`,
      [type, numero, auteur],
    );
  }
  const taxe = (await bd.query(`SELECT id FROM compta_taxes WHERE code = 'TVA18'`)).rows[0]?.id ?? null;
  const ventes = (await bd.query(`SELECT id FROM compta_journaux WHERE code = 'VT'`)).rows[0]?.id ?? null;
  for (const [code, compte, taxeId, journalId] of [
    ['commission_vente', '7062', taxe, null],
    ['vente_terrain', '4191', null, null],
    ['facture_mission', '7063', taxe, ventes],
    ['frais_transfert', '6318', null, null],
    ['depense_chantier', '6058', null, null],
    ['paiement_chantier', '4191', null, null],
  ]) {
    await bd.query(
      `INSERT INTO compta_regles (id, code, "compteNumero", "taxeId", "journalId", "modifieParId", "updatedAt")
       VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, now())
       ON CONFLICT (code) DO UPDATE SET "compteNumero" = EXCLUDED."compteNumero", "taxeId" = EXCLUDED."taxeId",
         "journalId" = EXCLUDED."journalId"`,
      [code, compte, taxeId, journalId, auteur],
    );
  }
  return true;
}

/**
 * Étape 11 : l'appel des loyers. Le compte d'attente et la date de départ sont des exemples (à confirmer par
 * l'expert-comptable) ; la date tombe après les mois clôturés, et le service dépose les appels au passage suivant.
 */
async function peuplerAppels(bd) {
  const auteur = (await bd.query(`SELECT id FROM users WHERE email = $1`, [COMPTE_ESSAI])).rows[0]?.id;
  if (!auteur) return false;
  await bd.query(
    `INSERT INTO compta_comptes (id, numero, intitule, classe, nature, collectif, lettrable, "reportANouveau", origine, "updatedAt")
     SELECT gen_random_uuid(), '471800', 'Loyers appelés pour les mandants (EXEMPLE à confirmer)', 4, nature, true, true,
            'detail', 'saisie', now()
       FROM compta_comptes WHERE numero = '4711'
     ON CONFLICT (numero) DO NOTHING`,
  );
  const gl = (await bd.query(`SELECT id FROM compta_journaux WHERE code = 'GL'`)).rows[0]?.id ?? null;
  await bd.query(
    `INSERT INTO compta_regles (id, code, "compteNumero", "journalId", depuis, "modifieParId", "updatedAt")
     VALUES (gen_random_uuid(), 'appel_loyer', '471800', $1, '2026-11-01', $2, now())
     ON CONFLICT (code) DO UPDATE SET "compteNumero" = EXCLUDED."compteNumero", "journalId" = EXCLUDED."journalId",
       depuis = EXCLUDED.depuis`,
    [gl, auteur],
  );
  return true;
}

/**
 * Étape 12 : une banque d'essai (fictive) pour le rapprochement, avec ses écritures validées de novembre et son relevé.
 * Écritures : remise d'espèces de 1 500 000 F le 4, chèque Senelec de 150 000 F le 10, remise de 200 000 F le 28.
 * Relevé : les deux premières, des frais (5 000 F) et des agios (1 750 F) sans écriture, la remise du 28 passée le 2/12.
 */
async function peuplerRapprochement(bd, auteur) {
  if (!auteur) return null;
  const compte = (await bd.query(`SELECT 1 FROM compta_comptes WHERE numero = '5211'`)).rowCount;
  if (!compte) return null;
  const banque = (
    await bd.query(
      `INSERT INTO comptes_tresorerie (id, code, nom, type, modes, "soldeInitial", "dateSoldeInitial", actif, "compteGeneralNumero", "updatedAt")
       VALUES (gen_random_uuid(), 'BQ-ESSAI', 'Banque d''essai — rapprochement (fictif)', 'banque', '{}', 0, '2026-11-01', true, '5211', now())
       ON CONFLICT (code) DO UPDATE SET "compteGeneralNumero" = '5211'
       RETURNING id`,
    )
  ).rows[0].id;
  await bd.query(`DELETE FROM releve_lignes WHERE "compteId" = $1`, [banque]);
  await bd.query(
    `INSERT INTO compta_journaux (id, code, intitule, type, "compteNumero", "compteTresorerieId", "createdById", "updatedAt")
     VALUES (gen_random_uuid(), 'BQE', 'Banque d''essai (fictif)', 'tresorerie', '5211', $1, $2, now())`,
    [banque, auteur],
  );
  const pieces = [
    ['2026-11-04', 'Remise d’espèces de la caisse', null, [
      { compte: '5211', debit: 1500000 },
      { compte: '5711', credit: 1500000 },
    ]],
    ['2026-11-10', 'Chèque Senelec — électricité d’octobre', 'CHQ 0012', [
      { compte: '6052', section: 'STR', debit: 150000 },
      { compte: '5211', credit: 150000 },
    ]],
    ['2026-11-28', 'Remise d’espèces de la caisse', null, [
      { compte: '5211', debit: 200000 },
      { compte: '5711', credit: 200000 },
    ]],
  ];
  for (const [date, libelle, reference, lignes] of pieces)
    await ecrirePiece(bd, { journal: 'BQE', date, libelle, reference, lignes, valider: true, auteur });
  const releve = [
    ['2026-11-05', 'VERSEMENT ESPECES', null, 1500000],
    ['2026-11-13', 'CHEQUE 0012 PAYE', 'CHQ 0012', -150000],
    ['2026-11-25', 'FRAIS TENUE DE COMPTE', null, -5000],
    ['2026-11-30', 'AGIOS NOVEMBRE', null, -1750],
    ['2026-12-02', 'VERSEMENT ESPECES', null, 200000],
  ];
  for (const [i, [date, libelle, reference, montant]] of releve.entries())
    await bd.query(
      `INSERT INTO releve_lignes (id, "compteId", date, libelle, reference, montant, empreinte, "importeParId")
       VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7)`,
      [banque, date, libelle, reference, montant, `essai-rapprochement-${i}`, auteur],
    );
  return 'banque d’essai 5211 (journal BQE) : 3 écritures de novembre, relevé de 5 lignes ; solde du relevé au 30/11 : 1 493 250 F avec le loyer de novembre';
}

/**
 * Étape 13 : quelques pièces de novembre 2026 avec de la TVA et une retenue à la source, toutes fictives (taux et
 * comptes à confirmer par l'expert-comptable), pour sortir l'état de TVA du mois et le comparer à la balance.
 */
async function peuplerTva(bd, auteur) {
  if (!auteur) return null;
  const requis = ['4432', '4451', '4454', '4478', '2441', '6055', '6242', '7062', '7063', '5711', '4011'];
  const presents = (await bd.query('SELECT numero FROM compta_comptes WHERE numero = ANY($1)', [requis])).rowCount;
  if (presents < requis.length) return null;
  const dernier = Number(
    (await bd.query(`SELECT dernier FROM compta_compteurs_tiers WHERE type = 'fournisseur'`)).rows[0]?.dernier ?? 0,
  );
  const code = `FRS${String(dernier + 1).padStart(5, '0')}`;
  const fournisseur = (
    await bd.query(
      `INSERT INTO fournisseurs (id, nom, "createdById", "updatedAt")
       VALUES (gen_random_uuid(), 'Prestataire d''essai (fictif)', $1, now()) RETURNING id`,
      [auteur],
    )
  ).rows[0];
  await bd.query(
    `INSERT INTO compta_tiers (id, code, type, intitule, "fournisseurId", "updatedAt")
     VALUES (gen_random_uuid(), $1, 'fournisseur', 'Prestataire d''essai (fictif)', $2, now())`,
    [code, fournisseur.id],
  );
  await bd.query(
    `INSERT INTO compta_compteurs_tiers (type, dernier, "updatedAt") VALUES ('fournisseur', $1, now())
     ON CONFLICT (type) DO UPDATE SET dernier = EXCLUDED.dernier, "updatedAt" = now()`,
    [dernier + 1],
  );
  const pieces = [
    ['VT', '2026-11-06', 'Mission de bornage (fictif)', true, [
      { compte: '5711', debit: 236000 },
      { compte: '7063', section: 'DEM', credit: 200000 },
      { compte: '4432', credit: 36000 },
    ]],
    ['VT', '2026-11-14', 'Commission de vente (fictif)', true, [
      { compte: '5711', debit: 118000 },
      { compte: '7062', section: 'VEN', credit: 100000 },
      { compte: '4432', credit: 18000 },
    ]],
    ['HA', '2026-11-18', 'Fournitures de bureau (fictif)', true, [
      { compte: '6055', section: 'STR', debit: 50000 },
      { compte: '4454', debit: 9000 },
      { compte: '4011', tiers: code, credit: 59000 },
    ]],
    ['HA', '2026-11-22', 'Imprimante du bureau (fictif)', true, [
      { compte: '2441', debit: 100000 },
      { compte: '4451', debit: 18000 },
      { compte: '4011', tiers: code, credit: 118000 },
    ]],
    ['HA', '2026-11-25', 'Réparation de la climatisation, retenue à la source (fictif)', true, [
      { compte: '6242', section: 'STR', debit: 100000 },
      { compte: '4011', tiers: code, credit: 95000 },
      { compte: '4478', credit: 5000 },
    ]],
    ['VT', '2026-11-29', 'Mission pas encore validée (fictif)', false, [
      { compte: '5711', debit: 59000 },
      { compte: '7063', section: 'DEM', credit: 50000 },
      { compte: '4432', credit: 9000 },
    ]],
  ];
  for (const [journal, date, libelle, valider, lignes] of pieces)
    await ecrirePiece(bd, { journal, date, libelle, reference: null, lignes, valider, auteur });
  return 'novembre 2026 (fictif) : TVA collectée 56 700 avec le loyer de novembre, déductible 27 000 (dont 18 000 sur immobilisation), TVA due 29 700 ; retenue de 5 000 sur le prestataire d’essai ; 1 pièce au brouillard';
}

/**
 * Deux fiches d'immobilisation fictives : un véhicule de 14 500 000 F sur 5 ans, dont les dotations de mars à octobre
 * 2026 sont déjà dans les comptes (reprise, périodes clôturées) et celle de novembre reste à passer ; des ordinateurs
 * mis en service en novembre. Le véhicule est relié à un objet du patrimoine s'il y en a un qui ressemble à un véhicule.
 */
async function peuplerImmobilisations(bd, auteur) {
  const requis = ['2451', '2845', '6813', '2442', '2844'];
  const presents = (await bd.query('SELECT numero FROM compta_comptes WHERE numero = ANY($1)', [requis])).rowCount;
  if (presents < requis.length) return null;
  const vehicule = (
    await bd.query(
      `SELECT id, numero FROM materiels
       WHERE statut <> 'sorti' AND (designation ILIKE '%véhicule%' OR categorie ILIKE '%véhicule%' OR designation ILIKE '%voiture%')
       ORDER BY numero LIMIT 1`,
    )
  ).rows[0];
  const fiches = [
    [1, 'Véhicule de chantier (fictif)', '2451', '2845', 'STR', vehicule?.id ?? null, '2026-03-02', '2026-03-10', 14500000, 60, '2026-11-01'],
    [2, 'Ordinateurs du bureau (fictif)', '2442', '2844', 'STR', null, '2026-11-03', '2026-11-05', 600000, 36, '2026-11-01'],
  ];
  for (const [numero, designation, compte, amort, section, materielId, acquisition, service, valeur, duree, depuis] of fiches) {
    await bd.query(
      `INSERT INTO compta_immobilisations (id, numero, designation, "compteNumero", "compteAmortissementNumero",
         "compteDotationNumero", "sectionId", "materielId", "dateAcquisition", "dateMiseEnService", "valeurOrigine",
         "dureeMois", "comptabiliseDepuis", fournisseur, "createdById", "updatedAt")
       VALUES (gen_random_uuid(), $1, $2, $3, $4, '6813', (SELECT id FROM compta_sections WHERE code = $5), $6, $7, $8,
         $9, $10, $11, 'Fournisseur d''essai (fictif)', $12, now())`,
      [numero, designation, compte, amort, section, materielId, acquisition, service, valeur, duree, depuis, auteur],
    );
  }
  return `véhicule 14 500 000 F sur 5 ans (${vehicule ? 'relié à MTM ' + String(vehicule.numero).padStart(4, '0') : 'non relié'}), mars à octobre déjà dans les comptes ; ordinateurs 600 000 F sur 3 ans ; dotations de novembre à passer (fictif, comptes à confirmer par l’expert-comptable)`;
}

/**
 * Étape 16 : un peu d'activité fictive en 2025 (honoraires, TVA payée, loyer du bureau), décembre 2025 encore ouvert :
 * de quoi passer une régularisation, clôturer décembre puis l'exercice 2025, et voir ses à-nouveaux arriver en 2026.
 * Tant que 2025 est ouvert, les états de 2026 en reprennent des à-nouveaux provisoires.
 */
async function peuplerExercice2025(bd, auteur) {
  if (!auteur) return null;
  const requis = ['5711', '7061', '4432', '4441', '6222'];
  const presents = (await bd.query('SELECT numero FROM compta_comptes WHERE numero = ANY($1)', [requis])).rowCount;
  if (presents < requis.length) return null;
  const pieces = [
    ['VT', '2025-03-10', 'Honoraires de gestion encaissés (fictif)', [
      { compte: '5711', debit: 1180000 },
      { compte: '7061', section: 'LOC', credit: 1000000 },
      { compte: '4432', credit: 180000 },
    ]],
    ['OD', '2025-04-15', 'Liquidation de la TVA de mars 2025 (fictif)', [
      { compte: '4432', debit: 180000 },
      { compte: '4441', credit: 180000 },
    ]],
    ['CA1', '2025-04-20', 'Paiement de la TVA de mars 2025 (fictif)', [
      { compte: '4441', debit: 180000 },
      { compte: '5711', credit: 180000 },
    ]],
    ['HA', '2025-06-15', 'Loyer du bureau, premier semestre (fictif)', [
      { compte: '6222', section: 'STR', debit: 600000 },
      { compte: '5711', credit: 600000 },
    ]],
  ];
  for (const [journal, date, libelle, lignes] of pieces)
    await ecrirePiece(bd, { journal, date, libelle, reference: null, lignes, valider: true, auteur });
  return 'exercice 2025 (fictif) : honoraires 1 000 000, loyer du bureau 600 000, bénéfice 400 000 ; décembre 2025 ouvert, pour essayer la clôture de l’exercice dans Comptabilité › Clôture de l’exercice';
}

/**
 * Étape 15 : les loyers encaissés avant le branchement de la comptabilité (données de démonstration d'octobre et de
 * novembre 2026) n'ont pas d'écriture, et le contrôle des propriétaires le verrait. Ceux d'avant novembre entrent dans
 * une reprise fictive au 01/11 (journal AN, contrepartie caisse 5711) ; ceux de novembre passent sur la banque
 * d'essai (journal BQE), avec leur ligne de relevé. Mêmes honoraires et même TVA que le moteur.
 */
async function peuplerMandants(bd, auteur) {
  if (!auteur) return null;
  const requis = ['471100', '7061', '4432', '5711', '5211'];
  const presents = (await bd.query('SELECT numero FROM compta_comptes WHERE numero = ANY($1)', [requis])).rowCount;
  const banque = (await bd.query(`SELECT id FROM comptes_tresorerie WHERE code = 'BQ-ESSAI'`)).rows[0]?.id;
  if (presents < requis.length || !banque) return null;
  const reglage = (await bd.query(`SELECT value FROM system_settings WHERE key = 'finances.tauxGestionDefaut'`)).rows[0];
  const tauxDefaut = Number(String(reglage?.value ?? '10').replaceAll('"', '')) || 10;
  const paiements = (
    await bd.query(
      `SELECT p.id, to_char(p."datePaiement", 'YYYY-MM-DD') AS date, p.montant::float AS montant,
              bl."tauxGestion"::float AS taux, t.code AS tiers, b."referenceInterne" AS reference
         FROM paiements_loyer p
         JOIN baux_locatifs b ON b.id = p."bailLocatifId"
         JOIN biens_locatifs bl ON bl.id = b."bienLocatifId"
         JOIN compta_tiers t ON t."proprietaireId" = bl."proprietaireId"
        WHERE p.statut = 'valide' AND p."datePaiement" < '2026-12-01'
          AND NOT EXISTS (SELECT 1 FROM compta_evenements e WHERE e.source = 'paiement_loyer' AND e."sourceId" = p.id)
        ORDER BY p."datePaiement"`,
    )
  ).rows;
  const decoupe = (p) => {
    const ht = Math.round((p.montant * (p.taux ?? tauxDefaut)) / 100);
    const tva = Math.round((ht * 18) / 100);
    return { ht, tva, net: p.montant - ht - tva };
  };
  const avant = paiements.filter((p) => p.date < '2026-11-01');
  const novembre = paiements.filter((p) => p.date >= '2026-11-01');
  if (avant.length > 0) {
    const parTiers = new Map();
    for (const p of avant) parTiers.set(p.tiers, (parTiers.get(p.tiers) ?? 0) + decoupe(p).net);
    const total = [...parTiers.values()].reduce((t, n) => t + n, 0);
    await ecrirePiece(bd, {
      journal: 'AN',
      date: '2026-11-01',
      libelle: 'Reprise : loyers d’octobre dus aux propriétaires (fictif)',
      reference: null,
      lignes: [
        { compte: '5711', debit: total },
        ...[...parTiers].map(([tiers, net]) => ({ compte: '471100', tiers, credit: net })),
      ],
      valider: true,
      auteur,
    });
  }
  for (const [i, p] of novembre.entries()) {
    const { ht, tva, net } = decoupe(p);
    await ecrirePiece(bd, {
      journal: 'BQE',
      date: p.date,
      libelle: `Virement du loyer ${p.reference} (fictif)`,
      reference: p.reference,
      lignes: [
        { compte: '5211', debit: p.montant },
        { compte: '471100', tiers: p.tiers, credit: net },
        { compte: '7061', credit: ht },
        { compte: '4432', credit: tva },
      ],
      valider: true,
      auteur,
    });
    await bd.query(
      `INSERT INTO releve_lignes (id, "compteId", date, libelle, reference, montant, empreinte, "importeParId")
       VALUES (gen_random_uuid(), $1, $2, 'VIREMENT RECU LOYER', $3, $4, $5, $6)`,
      [banque, p.date, p.reference, p.montant, `essai-mandants-${i}`, auteur],
    );
  }
  return `${avant.length} loyer(s) d’avant novembre repris au 01/11 (AN, fictif) ; ${novembre.length} loyer(s) de novembre sur la banque d’essai, avec leur ligne de relevé`;
}

/** Ce que fait la validation dans l'API (deposerEvenement) : même clé, même contenu. */
async function deposer(bd, source, sourceId, type, date, libelle, montant) {
  await bd.query(
    `INSERT INTO compta_evenements (id, source, "sourceId", type, cle, date, libelle, montant, "updatedAt")
     VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, now())`,
    [source, sourceId, type, `${source}:${type}:${sourceId}`, date, libelle, montant],
  );
}

export async function peuplerComptabilite({ urlBase }) {
  const bd = await connecter(urlBase);
  try {
    // Les pièces d'abord (TRUNCATE passe outre la protection des écritures validées : base jetable seulement), puis
    // les paramètres : ils pointent vers les exercices et les comptes.
    await bd.query(
      'TRUNCATE compta_dotations_amortissement, compta_immobilisations, compta_liquidations_tva, compta_pointages_bancaires, compta_etats_rapprochement, compta_lignes_lettrees, compta_lettrages, compta_evenements, compta_regles, compta_lignes, compta_pieces, compta_modeles_saisie',
    );
    for (const table of [
      'compta_collectifs_tiers',
      'compta_compteurs_journaux',
      'compta_articles',
      'compta_rattachements_categories',
      'compta_journaux',
      'compta_taxes',
      'compta_sections',
    ]) {
      await bd.query(`DELETE FROM ${table}`);
    }
    await bd.query('UPDATE comptes_tresorerie SET "compteGeneralNumero" = NULL');
    await bd.query('DELETE FROM compta_exercices');

    const cloturePar = (await bd.query('SELECT id FROM users WHERE email = $1', [COMPTE_CLOTURE])).rows[0]?.id ?? null;
    await creerExercice(bd, 2025, 11, cloturePar);
    await creerExercice(bd, 2026, 10, cloturePar);

    // Rôle d'essai, base jetable seulement : les droits de la comptabilité sans double authentification.
    const role = await bd.query(
      `INSERT INTO roles (id, name, description, "updatedAt")
       VALUES (gen_random_uuid(), 'essai_comptabilite', 'Essai local de la comptabilité (base jetable)', now())
       ON CONFLICT (name) DO UPDATE SET description = EXCLUDED.description RETURNING id`,
    );
    const roleId = role.rows[0].id;
    await bd.query(
      `INSERT INTO role_permissions ("roleId", "permissionId")
       SELECT $1, id FROM permissions WHERE name = ANY($2) ON CONFLICT DO NOTHING`,
      [roleId, DROITS_ESSAI],
    );
    const awa = (await bd.query('SELECT id FROM users WHERE email = $1', [COMPTE_ESSAI])).rows[0]?.id;
    if (awa) {
      await bd.query(
        `INSERT INTO user_roles ("userId", "roleId") VALUES ($1, $2) ON CONFLICT DO NOTHING`,
        [awa, roleId],
      );
    }
    await peuplerParametres(bd, awa ?? null);
    await peuplerTiers(bd);
    const pieces = await peuplerPieces(bd, awa ?? null);
    const evenements = await peuplerComptabilisation(bd);
    const locatif = await peuplerGestionLocative(bd);
    const activites = await peuplerActivites(bd);
    const appels = await peuplerAppels(bd);
    const rapprochement = await peuplerRapprochement(bd, awa ?? null);
    const tva = await peuplerTva(bd, awa ?? null);
    const immobilisations = await peuplerImmobilisations(bd, awa ?? null);
    const mandants = await peuplerMandants(bd, awa ?? null);
    const exercice2025 = await peuplerExercice2025(bd, awa ?? null);
    const tiers = Number((await bd.query('SELECT count(*) FROM compta_tiers')).rows[0].count);
    const comptes = Number((await bd.query('SELECT count(*) FROM compta_comptes')).rows[0].count);
    return {
      exercices: '2025 (11 mois clôturés, décembre ouvert), 2026 (10 mois clôturés)',
      'plan comptable': `${comptes} comptes`,
      paramètres: 'journaux et sections usuels, TVA18 (exemple), caisse rattachée à 5711 (CA1)',
      'plan tiers': `${tiers} comptes`,
      pièces: pieces ? `${pieces} (2 validées en novembre, 1 au brouillard en décembre), modèle « Facture Senelec »` : 'aucune',
      'à comptabiliser': evenements
        ? `${evenements} opérations de Finances validées en décembre (2 deviendront des pièces, 2 restent en erreur)`
        : 'aucune (pas d’utilisateur ou de caisse)',
      'gestion locative': locatif?.loyer
        ? `loyer de décembre encaissé et validé (bail ${locatif.loyer}) ; collectifs 411100 / 471100, honoraires 7061 + TVA18, cautions 1651 ; reversement : demande et paiement par ${COMPTE_ESSAI}, accord par ${COMPTE_ACCORD}`
        : 'aucun bail en cours avec un loyer de décembre à encaisser',
      'ventes, démarches, chantiers': activites
        ? 'clients 411200, fournisseurs 401100 ; commission 7062 + TVA18, missions 7063 + TVA18 (journal VT), frais 6318, chantiers 6058, avances 4191 (exemples à confirmer)'
        : 'non réglés (pas de compte d’essai)',
      'appel des loyers': appels
        ? 'à partir des échéances du 01/11/2026, attente 471800 (exemple à confirmer), journal GL ; lettrage et balance âgée dans Comptabilité'
        : 'non réglé (pas de compte d’essai)',
      rapprochement: rapprochement ?? 'non préparé (compte 5211 ou compte d’essai absent)',
      tva: tva ?? 'non préparée (comptes ou compte d’essai absents)',
      immobilisations: immobilisations ?? 'non préparées (comptes 2451, 2845, 6813, 2442 ou 2844 absents)',
      propriétaires: mandants ?? 'non préparés (comptes ou banque d’essai absents)',
      'clôture du mois':
        'novembre 2026 refuse de se fermer (pièce au brouillard, dotations, TVA, banque à rapprocher) ; se ferme une fois les 7 contrôles au vert, dans Comptabilité › Clôture du mois',
      'clôture de l’exercice': exercice2025 ?? 'non préparée (comptes ou compte d’essai absents)',
      sage:
        'format d’export par défaut (à confirmer par l’expert-comptable) ; pour essayer la comparaison, exportez la balance de novembre puis rechargez-la sur novembre, dans Comptabilité › Échanges avec Sage',
      essai: awa ? COMPTE_ESSAI : 'compte d’essai absent',
    };
  } finally {
    await bd.end();
  }
}
