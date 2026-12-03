/**
 * Comptabilité de démonstration (environnement local jetable de `npm run dev:local`).
 *
 * Étape 1 : deux exercices, 2025 (tous les mois clôturés) et 2026 (janvier à octobre clôturés, novembre prêt à l'être,
 * décembre en cours). Étape 2 : le plan SYSCOHADA de référence est chargé par le seed ; on vérifie seulement qu'il est là.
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

export async function peuplerComptabilite({ urlBase }) {
  const bd = await connecter(urlBase);
  try {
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
    const comptes = Number((await bd.query('SELECT count(*) FROM compta_comptes')).rows[0].count);
    return {
      exercices: '2025 (12 mois clôturés), 2026 (10 mois clôturés)',
      'plan comptable': `${comptes} comptes`,
      essai: awa ? COMPTE_ESSAI : 'compte d’essai absent',
    };
  } finally {
    await bd.end();
  }
}
