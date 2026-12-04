/**
 * Comptabilité de démonstration (environnement local jetable de `npm run dev:local`).
 *
 * Étape 1 : deux exercices, 2025 (tous les mois clôturés) et 2026 (janvier à octobre clôturés, novembre prêt à l'être,
 * décembre en cours). Étape 2 : le plan SYSCOHADA de référence est chargé par le seed ; on vérifie seulement qu'il est là.
 * Étape 3 : les journaux et sections usuels, un code taxe d'exemple (TVA à 18 %, à confirmer par l'expert-comptable), la
 * caisse rattachée à 5711 avec son journal CA1. Le reste (banque, Wave, Orange Money, catégories) est laissé à rattacher,
 * pour essayer l'écran « À rattacher ».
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
];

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

export async function peuplerComptabilite({ urlBase }) {
  const bd = await connecter(urlBase);
  try {
    // Les paramètres d'abord : ils pointent vers les exercices et les comptes.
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
    await creerExercice(bd, 2025, 12, cloturePar);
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
    const tiers = Number((await bd.query('SELECT count(*) FROM compta_tiers')).rows[0].count);
    const comptes = Number((await bd.query('SELECT count(*) FROM compta_comptes')).rows[0].count);
    return {
      exercices: '2025 (12 mois clôturés), 2026 (10 mois clôturés)',
      'plan comptable': `${comptes} comptes`,
      paramètres: 'journaux et sections usuels, TVA18 (exemple), caisse rattachée à 5711 (CA1)',
      'plan tiers': `${tiers} comptes`,
      essai: awa ? COMPTE_ESSAI : 'compte d’essai absent',
    };
  } finally {
    await bd.end();
  }
}
