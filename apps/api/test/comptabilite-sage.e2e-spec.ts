process.env.LOGIN_RATE_LIMIT_MAX = '100';

import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createE2eApp, type E2eContext } from './helpers/e2e-app';
import { describeE2e } from './helpers/e2e-database';

/**
 * Comptabilité générale, étape 19 : les échanges avec Sage 100. Le format du fichier se règle et se contrôle ; le
 * fichier d'écritures ne prend que les pièces validées de la période, reste équilibré, et chaque export est gardé ; la
 * balance exportée, relue comme une balance de Sage, concorde ; une balance de Sage différente montre ses écarts, et le
 * nombre de mois concordants d'affilée en tient compte.
 */
describeE2e('Comptabilité — échanges avec Sage (e2e)', () => {
  let app: INestApplication;
  let context: E2eContext;
  let token: string;
  let od: string;
  let exercice: string;

  const PASSWORD = 'MotDePasse-Solide-2026';
  const annee = new Date().getUTCFullYear();
  const j = (mmjj: string) => `${annee}-${mmjj}`;

  const auth = (r: request.Test) => r.set('Authorization', `Bearer ${token}`);
  const api = (chemin: string) =>
    auth(request(app.getHttpServer()).get(`/api${chemin}`));
  const ok = async (r: request.Test) => {
    const reponse = await r;
    if (![200, 201].includes(reponse.status)) {
      throw new Error(`${reponse.status} ${JSON.stringify(reponse.body)}`);
    }
    return reponse.body;
  };
  const poster = (chemin: string, corps: object = {}) =>
    auth(request(app.getHttpServer()).post(`/api${chemin}`)).send(corps);
  /** Un fichier texte téléchargé : son contenu, lu octet par octet (Windows-1252 ou UTF-8). */
  const fichier = async (chemin: string) => {
    const r = await api(chemin)
      .buffer(true)
      .parse((res, fin) => {
        const morceaux: Buffer[] = [];
        res.on('data', (m: Buffer) => morceaux.push(m));
        res.on('end', () => fin(null, Buffer.concat(morceaux)));
      });
    if (r.status !== 200) throw new Error(`${r.status} ${String(r.body)}`);
    return {
      octets: r.body as Buffer,
      type: r.headers['content-type'],
    };
  };
  const piece = async (
    date: string,
    libelle: string,
    lignes: Array<Record<string, string>>,
    valider = true,
  ) => {
    const p = await ok(
      poster('/comptabilite/pieces', {
        journalId: od,
        date,
        libelle,
        reference: 'REF-1',
        lignes,
      }),
    );
    if (valider) await ok(poster(`/comptabilite/pieces/${p.id}/valider`));
  };
  const comparer = (mois: string, contenu: string) =>
    auth(
      request(app.getHttpServer()).post('/api/comptabilite/sage/comparaisons'),
    )
      .field('exerciceId', exercice)
      .field('mois', mois)
      .attach('file', Buffer.from(contenu, 'utf-8'), 'balance-sage.csv');

  beforeAll(async () => {
    context = await createE2eApp();
    app = context.app;
    const { data } = context;
    const role = await data.seedRoleWithPermissions('comptable_sage19', [
      'comptabilite:consulter',
      'comptabilite:creer',
      'comptabilite:modifier',
      'comptabilite:valider',
      'comptabilite:exporter',
      'comptabilite:administrer',
    ]);
    const user = await data.seedUser({
      email: 'comptable@mtm.sn',
      password: PASSWORD,
    });
    await data.linkUserRole(user.id, role.id);
    const login = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: 'comptable@mtm.sn', password: PASSWORD });
    token = login.body.accessToken as string;

    await ok(poster('/comptabilite/comptes/completer'));
    await ok(poster('/comptabilite/journaux/usuels'));
    await ok(poster('/comptabilite/sections/usuelles'));
    await ok(
      poster('/comptabilite/exercices', { debut: j('01-01'), fin: j('12-31') }),
    );
    exercice = (await context.prisma.exerciceComptable.findFirstOrThrow()).id;
    od = (
      await context.prisma.journalComptable.findUniqueOrThrow({
        where: { code: 'OD' },
      })
    ).id;

    await piece(j('01-15'), 'Honoraires de gestion', [
      { compteNumero: '5211', debit: '1000000', credit: '0' },
      {
        compteNumero: '7061',
        sectionCode: 'LOC',
        debit: '0',
        credit: '1000000',
      },
    ]);
    await piece(j('02-10'), 'Commission de vente ; lot A-02', [
      { compteNumero: '5211', debit: '600000.50', credit: '0' },
      {
        compteNumero: '7062',
        sectionCode: 'VEN',
        debit: '0',
        credit: '600000.50',
      },
    ]);
    await piece(
      j('02-25'),
      'Pas encore validée',
      [
        {
          compteNumero: '6222',
          sectionCode: 'STR',
          debit: '50000',
          credit: '0',
        },
        { compteNumero: '5211', debit: '0', credit: '50000' },
      ],
      false,
    );
  });

  afterAll(async () => {
    await context.close();
  });

  it('règle le format du fichier, et refuse un format que Sage ne saurait pas lire', async () => {
    const lu = await ok(api('/comptabilite/sage/format'));
    expect(lu.parDefaut).toBe(true);
    expect(lu.format.separateur).toBe(';');

    const mauvais = await auth(
      request(app.getHttpServer()).put('/api/comptabilite/sage/format'),
    ).send({
      ...lu.format,
      colonnes: ['journal', 'date', 'compte', 'debit'],
    });
    expect(mauvais.status).toBe(400);
    expect(JSON.stringify(mauvais.body)).toMatch(/montants/);

    const enregistre = await ok(
      auth(
        request(app.getHttpServer()).put('/api/comptabilite/sage/format'),
      ).send({
        ...lu.format,
        longueurCompte: 8,
      }),
    );
    expect(enregistre.parDefaut).toBe(false);
    expect(enregistre.format.longueurCompte).toBe(8);
  });

  it('exporte les écritures validées de la période, équilibrées, et garde la trace de l’export', async () => {
    const { octets, type } = await fichier(
      `/comptabilite/sage/ecritures/export?exerciceId=${exercice}&du=${j('01-01')}&au=${j('02-28')}`,
    );
    expect(type).toMatch(/text\/plain; charset=windows-1252/);
    const lignes = octets
      .toString('latin1')
      .trim()
      .split('\r\n')
      .map((l) => l.split(';'));
    // Deux pièces validées de deux lignes ; la pièce au brouillard n'y est pas.
    expect(lignes).toHaveLength(4);
    expect(lignes[0].slice(0, 5)).toEqual([
      'OD',
      `15/01/${annee}`,
      `OD-${annee}-00001`,
      'REF-1',
      '52110000',
    ]);
    expect(lignes[3][6]).toBe('Commission de vente lot A-02');
    expect(lignes[3][8]).toBe('600000,50');
    expect(lignes[3][10]).toBe('VEN');
    const somme = (i: number) =>
      lignes.reduce((t, l) => t + Number((l[i] || '0').replace(',', '.')), 0);
    expect(somme(7)).toBeCloseTo(1_600_000.5, 2);
    expect(somme(8)).toBeCloseTo(1_600_000.5, 2);

    const t = await ok(api(`/comptabilite/sage?exerciceId=${exercice}`));
    expect(t.exports).toHaveLength(1);
    expect(t.exports[0]).toMatchObject({
      du: j('01-01'),
      au: j('02-28'),
      nombrePieces: 2,
      nombreLignes: 4,
      totalDebit: 1_600_000.5,
      totalCredit: 1_600_000.5,
    });
    expect(t.exports[0].empreinte).toMatch(/^[0-9a-f]{64}$/);

    // Un journal sans écriture : rien à exporter.
    const vide = await api(
      `/comptabilite/sage/ecritures/export?exerciceId=${exercice}&journaux=VT`,
    );
    expect(vide.status).toBe(400);
  });

  it('la balance exportée, relue comme celle de Sage, concorde ; une balance différente montre ses écarts', async () => {
    const { octets } = await fichier(
      `/comptabilite/sage/balance/export?exerciceId=${exercice}&au=${j('02-28')}`,
    );
    const balance = octets.toString('latin1');
    expect(balance.split('\r\n')[0]).toBe(
      'N° compte;Intitulé;Solde débiteur;Solde créditeur',
    );

    const concordante = await ok(comparer(`${annee}-02`, balance));
    expect(concordante).toMatchObject({
      concordante: true,
      ecarts: [],
      comptesCompares: 3,
      longueurFixe: 8,
    });
    let t = await ok(api(`/comptabilite/sage?exerciceId=${exercice}`));
    expect(t.mois[1].derniere).toMatchObject({ ecarts: 0 });
    expect(t.mois[0].derniere).toBeNull();
    expect(t.concordantsDeSuite).toBe(1);

    // Dans Sage, la commission a été saisie pour 600 000 F.
    const sage = [
      'N° compte;Intitulé;Débit;Crédit',
      '52110000;Banque;1600000;',
      '70610000;Honoraires;;1000000',
      '70620000;Commissions;;600000',
      ';Total général;1600000;1600000',
    ].join('\n');
    const ecart = await ok(comparer(`${annee}-02`, sage));
    expect(ecart.concordante).toBe(false);
    expect(ecart.ecarts).toEqual([
      {
        compte: '5211',
        intitule: expect.any(String),
        erp: 1_600_000.5,
        sage: 1_600_000,
        ecart: 0.5,
      },
      {
        compte: '7062',
        intitule: expect.any(String),
        erp: -600_000.5,
        sage: -600_000,
        ecart: -0.5,
      },
    ]);
    expect(ecart.totalEcart).toBe(1);

    t = await ok(api(`/comptabilite/sage?exerciceId=${exercice}`));
    expect(t.mois[1]).toMatchObject({ essais: 2, derniere: { ecarts: 2 } });
    expect(t.concordantsDeSuite).toBe(0);

    const horsExercice = await comparer(`${annee + 1}-01`, sage);
    expect(horsExercice.status).toBe(400);
  });

  it('laisse les à-nouveaux de côté, même saisis à la main, sauf sur demande', async () => {
    const an = (
      await context.prisma.journalComptable.findUniqueOrThrow({
        where: { code: 'AN' },
      })
    ).id;
    const p = await ok(
      poster('/comptabilite/pieces', {
        journalId: an,
        date: j('01-01'),
        libelle: 'Ouverture',
        lignes: [
          { compteNumero: '5211', debit: '1000', credit: '0' },
          { compteNumero: '1013', debit: '0', credit: '1000' },
        ],
      }),
    );
    await ok(poster(`/comptabilite/pieces/${p.id}/valider`));
    const janvier = `/comptabilite/sage/ecritures/export?exerciceId=${exercice}&du=${j('01-01')}&au=${j('01-31')}`;
    const lignes = async (chemin: string) =>
      (await fichier(chemin)).octets.toString('latin1').trim().split('\r\n');
    const sans = await lignes(janvier);
    expect(sans).toHaveLength(2);
    expect(sans.every((l) => l.startsWith('OD;'))).toBe(true);
    const avec = await lignes(`${janvier}&aNouveaux=true`);
    expect(avec).toHaveLength(4);
    expect(avec.filter((l) => l.startsWith('AN;'))).toHaveLength(2);
  });
});
