// Plusieurs comptes se connectent à la suite : on relève la limite de connexions.
process.env.LOGIN_RATE_LIMIT_MAX = '100';

import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createE2eApp, type E2eContext } from './helpers/e2e-app';
import { describeE2e } from './helpers/e2e-database';
import { ReferentielsService } from '../src/modules/comptabilite/referentiels.service';

/**
 * Comptabilité générale, étape 3 : journaux (et leurs compteurs de pièces), codes taxes, sections analytiques, articles,
 * et rattachement au plan des comptes de trésorerie et des catégories de Finances.
 */
describeE2e('Comptabilité — journaux, taxes, analytique (e2e)', () => {
  let app: INestApplication;
  let context: E2eContext;
  let tokenComptable: string;
  let tokenLecteur: string;
  let banqueId: string;
  let waveId: string;

  const PASSWORD = 'MotDePasse-Solide-2026';

  const login = async (email: string): Promise<string> => {
    const response = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email, password: PASSWORD });
    expect(response.status).toBe(201);
    return response.body.accessToken as string;
  };
  const get = (token: string, chemin: string) =>
    request(app.getHttpServer())
      .get(`/api/comptabilite${chemin}`)
      .set('Authorization', `Bearer ${token}`);
  const post = (token: string, chemin: string, corps: object = {}) =>
    request(app.getHttpServer())
      .post(`/api/comptabilite${chemin}`)
      .set('Authorization', `Bearer ${token}`)
      .send(corps);
  const patch = (token: string, chemin: string, corps: object) =>
    request(app.getHttpServer())
      .patch(`/api/comptabilite${chemin}`)
      .set('Authorization', `Bearer ${token}`)
      .send(corps);
  const del = (token: string, chemin: string) =>
    request(app.getHttpServer())
      .delete(`/api/comptabilite${chemin}`)
      .set('Authorization', `Bearer ${token}`);

  beforeAll(async () => {
    context = await createE2eApp();
    app = context.app;
    const { data, prisma } = context;
    const comptable = await data.seedRoleWithPermissions('tenue_comptable', [
      'comptabilite:consulter',
      'comptabilite:administrer',
    ]);
    const lecteur = await data.seedRoleWithPermissions('lecteur_compta', [
      'comptabilite:consulter',
    ]);
    for (const [email, role] of [
      ['comptable@mtm.sn', comptable],
      ['lecteur@mtm.sn', lecteur],
    ] as const) {
      const user = await data.seedUser({ email, password: PASSWORD });
      await data.linkUserRole(user.id, role.id);
    }
    tokenComptable = await login('comptable@mtm.sn');
    tokenLecteur = await login('lecteur@mtm.sn');

    // Les comptes de trésorerie de l'ERP, comme le seed les crée.
    banqueId = (
      await prisma.compteTresorerie.create({
        data: {
          code: 'BANQUE',
          nom: 'Compte bancaire',
          type: 'banque',
          modes: ['virement'],
        },
      })
    ).id;
    waveId = (
      await prisma.compteTresorerie.create({
        data: { code: 'WAVE', nom: 'Wave', type: 'wave', modes: ['wave'] },
      })
    ).id;
    expect((await post(tokenComptable, '/comptes/completer')).status).toBe(201);
  });

  afterAll(async () => {
    await context.close();
  });

  it('seule la comptabilité modifie les paramètres', async () => {
    expect((await get(tokenLecteur, '/journaux')).status).toBe(200);
    expect((await post(tokenLecteur, '/journaux/usuels')).status).toBe(403);
    expect(
      (
        await post(tokenLecteur, '/taxes', {
          code: 'TVA18',
          intitule: 'TVA',
          type: 'tva_collectee',
          taux: 18,
          compteNumero: '4432',
        })
      ).status,
    ).toBe(403);
  });

  it('crée les journaux usuels une seule fois', async () => {
    const premier = await post(tokenComptable, '/journaux/usuels');
    expect(premier.status).toBe(201);
    expect(premier.body.crees).toBe(5);
    expect((await post(tokenComptable, '/journaux/usuels')).body.crees).toBe(0);
    const journaux = await get(tokenLecteur, '/journaux');
    expect(journaux.body.map((j: { code: string }) => j.code)).toEqual([
      'AN',
      'GL',
      'HA',
      'OD',
      'VT',
    ]);
  });

  it('un journal de trésorerie a forcément un compte de classe 5', async () => {
    const sansCompte = await post(tokenComptable, '/journaux', {
      code: 'bq9',
      intitule: 'Banque de test',
      type: 'tresorerie',
    });
    expect(sansCompte.status).toBe(400);
    expect(sansCompte.body.message).toMatch(/classe 5/);

    const classe4 = await post(tokenComptable, '/journaux', {
      code: 'BQ9',
      intitule: 'Banque de test',
      type: 'tresorerie',
      compteNumero: '4011',
    });
    expect(classe4.status).toBe(400);

    const total = await post(tokenComptable, '/journaux', {
      code: 'BQ9',
      intitule: 'Banque de test',
      type: 'tresorerie',
      compteNumero: '521',
    });
    expect(total.status).toBe(400);
    expect(total.body.message).toMatch(/sous-comptes/);

    const bon = await post(tokenComptable, '/journaux', {
      code: 'bq9',
      intitule: 'Banque de test',
      type: 'tresorerie',
      compteNumero: '5211',
    });
    expect(bon.status).toBe(201);
    expect(bon.body).toMatchObject({
      code: 'BQ9',
      libelleType: 'Trésorerie',
      compte: { numero: '5211' },
    });

    const doublon = await post(tokenComptable, '/journaux', {
      code: 'BQ9',
      intitule: 'Autre',
      type: 'operations_diverses',
    });
    expect(doublon.status).toBe(409);

    const endormi = await patch(tokenComptable, `/journaux/${bon.body.id}`, {
      statut: 'sommeil',
    });
    expect(endormi.body.statut).toBe('sommeil');
  });

  it('numérote les pièces sans trou, même en validations simultanées', async () => {
    const exercice = await context.prisma.exerciceComptable.create({
      data: {
        code: '2026',
        libelle: 'Exercice 2026',
        debut: new Date('2026-01-01'),
        fin: new Date('2026-12-31'),
      },
    });
    const autre = await context.prisma.exerciceComptable.create({
      data: {
        code: '2027',
        libelle: 'Exercice 2027',
        debut: new Date('2027-01-01'),
        fin: new Date('2027-12-31'),
      },
    });
    const journal = await context.prisma.journalComptable.findUniqueOrThrow({
      where: { code: 'VT' },
    });
    const service = app.get(ReferentielsService);
    const numeros = await Promise.all(
      Array.from({ length: 20 }, () =>
        service.prochainNumero(journal.id, exercice.id),
      ),
    );
    expect([...numeros].sort((a, b) => a - b)).toEqual(
      Array.from({ length: 20 }, (_, i) => i + 1),
    );
    // Chaque exercice repart de 1.
    expect(await service.prochainNumero(journal.id, autre.id)).toBe(1);
    expect(await service.prochainNumero(journal.id, exercice.id)).toBe(21);
  });

  it('une taxe a forcément un compte de classe 4', async () => {
    const mauvaise = await post(tokenComptable, '/taxes', {
      code: 'TVA18',
      intitule: 'TVA sur prestations',
      type: 'tva_collectee',
      taux: 18,
      compteNumero: '7061',
    });
    expect(mauvaise.status).toBe(400);
    expect(mauvaise.body.message).toMatch(/classe 4/);

    const taxe = await post(tokenComptable, '/taxes', {
      code: 'tva18',
      intitule: 'TVA sur prestations',
      type: 'tva_collectee',
      taux: 18,
      compteNumero: '4432',
    });
    expect(taxe.status).toBe(201);
    expect(taxe.body).toMatchObject({
      code: 'TVA18',
      taux: 18,
      libelleType: 'TVA collectée',
      compte: { numero: '4432' },
    });

    const taux = await patch(tokenComptable, `/taxes/${taxe.body.id}`, {
      taux: 2.5,
    });
    expect(taux.body.taux).toBe(2.5);
    expect(
      (await patch(tokenComptable, `/taxes/${taxe.body.id}`, { taux: 120 }))
        .status,
    ).toBe(400);
    await patch(tokenComptable, `/taxes/${taxe.body.id}`, { taux: 18 });
  });

  it('crée les sections usuelles, puis un article qui s’en sert', async () => {
    expect((await post(tokenComptable, '/sections/usuelles')).body.crees).toBe(
      7,
    );
    expect((await post(tokenComptable, '/sections/usuelles')).body.crees).toBe(
      0,
    );
    const sections = await get(tokenLecteur, '/sections');
    const loc = sections.body.find((s: { code: string }) => s.code === 'LOC');
    expect(loc).toMatchObject({ libelleActivite: 'Gestion locative' });

    const taxes = await get(tokenLecteur, '/taxes');
    const tva = taxes.body[0];

    const enClasse6 = await post(tokenComptable, '/articles', {
      code: 'HONGES',
      intitule: 'Honoraires de gestion',
      compteNumero: '6222',
    });
    expect(enClasse6.status).toBe(400);

    const article = await post(tokenComptable, '/articles', {
      code: 'HONGES',
      intitule: 'Honoraires de gestion',
      compteNumero: '7061',
      taxeId: tva.id,
      sectionId: loc.id,
    });
    expect(article.status).toBe(201);
    expect(article.body).toMatchObject({
      compte: { numero: '7061' },
      taxe: { code: 'TVA18', taux: 18 },
      section: { code: 'LOC' },
    });
    expect((await get(tokenLecteur, '/taxes')).body[0].articles).toBe(1);
  });

  it('rattache les comptes de trésorerie et crée leur journal', async () => {
    const avant = await get(tokenLecteur, '/rattachements');
    expect(avant.status).toBe(200);
    const banque = avant.body.tresorerie.find(
      (t: { code: string }) => t.code === 'BANQUE',
    );
    expect(banque).toMatchObject({
      etat: 'a_rattacher',
      journal: null,
      proposition: { numero: '5211' },
    });
    const salaires = avant.body.categories.find(
      (c: { categorie: string }) => c.categorie === 'salaires',
    );
    expect(salaires).toMatchObject({
      sens: 'depense',
      libelle: 'Salaires',
      etat: 'a_rattacher',
      proposition: { numero: '6611' },
    });
    const aRattacher = avant.body.aRattacher as number;
    expect(aRattacher).toBe(
      avant.body.tresorerie.length +
        avant.body.categories.length +
        avant.body.collectifs.length,
    );

    const classe4 = await post(
      tokenComptable,
      `/rattachements/tresorerie/${banqueId}`,
      { compteNumero: '4011' },
    );
    expect(classe4.status).toBe(400);

    const fait = await post(
      tokenComptable,
      `/rattachements/tresorerie/${banqueId}`,
      { compteNumero: '5211' },
    );
    expect(fait.status).toBe(201);
    const ligne = fait.body.tresorerie.find(
      (t: { code: string }) => t.code === 'BANQUE',
    );
    // BQ9 existe déjà (créé plus haut) : le journal de la banque prend BQ1.
    expect(ligne).toMatchObject({
      etat: 'ok',
      compte: { numero: '5211' },
      journal: { code: 'BQ1' },
    });
    expect(fait.body.aRattacher).toBe(aRattacher - 1);

    // Un compte comptable ne suit qu'un seul compte de trésorerie.
    const deuxFois = await post(
      tokenComptable,
      `/rattachements/tresorerie/${waveId}`,
      { compteNumero: '5211' },
    );
    expect(deuxFois.status).toBe(409);
    expect(deuxFois.body.message).toMatch(/sous-compte/);

    const wave = await post(
      tokenComptable,
      `/rattachements/tresorerie/${waveId}`,
      { compteNumero: '552' },
    );
    expect(
      wave.body.tresorerie.find((t: { code: string }) => t.code === 'WAVE'),
    ).toMatchObject({ journal: { code: 'MM1' }, compte: { numero: '552' } });

    // Changer le compte de la banque met à jour son journal, sans en créer un second.
    await post(tokenComptable, '/comptes', {
      numero: '521100',
      intitule: 'Banque principale',
    });
    const change = await post(
      tokenComptable,
      `/rattachements/tresorerie/${banqueId}`,
      { compteNumero: '521100' },
    );
    expect(
      change.body.tresorerie.find((t: { code: string }) => t.code === 'BANQUE'),
    ).toMatchObject({ journal: { code: 'BQ1' }, compte: { numero: '521100' } });
    const bq1 = (await get(tokenLecteur, '/journaux')).body.find(
      (j: { code: string }) => j.code === 'BQ1',
    );
    expect(bq1).toMatchObject({
      compte: { numero: '521100' },
      compteTresorerie: { code: 'BANQUE' },
    });
  });

  it('rattache une catégorie dans la bonne classe, et signale un compte endormi', async () => {
    const mauvaise = await post(tokenComptable, '/rattachements/categories', {
      sens: 'recette',
      categorie: 'honoraires_divers',
      compteNumero: '6222',
    });
    expect(mauvaise.status).toBe(400);
    expect(mauvaise.body.message).toMatch(/classe 7/);

    const inconnue = await post(tokenComptable, '/rattachements/categories', {
      sens: 'depense',
      categorie: 'inexistante',
      compteNumero: '6222',
    });
    expect(inconnue.status).toBe(400);

    const sections = (await get(tokenLecteur, '/sections')).body;
    const str = sections.find((s: { code: string }) => s.code === 'STR');
    const fait = await post(tokenComptable, '/rattachements/categories', {
      sens: 'depense',
      categorie: 'loyer_bureaux',
      compteNumero: '6222',
      sectionId: str.id,
    });
    expect(fait.status).toBe(201);
    const loyer = fait.body.categories.find(
      (c: { categorie: string }) => c.categorie === 'loyer_bureaux',
    );
    expect(loyer).toMatchObject({
      etat: 'ok',
      compte: { numero: '6222' },
      section: { code: 'STR' },
    });

    // Le compte s'endort : le rattachement redevient à revoir.
    await post(tokenComptable, '/comptes/6222/statut', { statut: 'sommeil' });
    const apres = await get(tokenLecteur, '/rattachements');
    expect(
      apres.body.categories.find(
        (c: { categorie: string }) => c.categorie === 'loyer_bureaux',
      ).etat,
    ).toBe('compte_en_sommeil');
    await post(tokenComptable, '/comptes/6222/statut', { statut: 'actif' });
  });

  it('un compte qui sert dans les paramètres ne se supprime pas', async () => {
    const refus = await del(tokenComptable, '/comptes/521100');
    expect(refus.status).toBe(400);
    expect(refus.body.message).toMatch(/journal BQ1/);
  });

  it('trace chaque changement dans l’historique', async () => {
    const actions = await context.prisma.auditLog.findMany({
      where: { action: { startsWith: 'comptabilite.' } },
      select: { action: true },
    });
    const noms = new Set(actions.map((a) => a.action));
    for (const action of [
      'comptabilite.journaux.usuels',
      'comptabilite.journal.created',
      'comptabilite.journal.updated',
      'comptabilite.taxe.created',
      'comptabilite.taxe.updated',
      'comptabilite.sections.usuelles',
      'comptabilite.article.created',
      'comptabilite.tresorerie.rattachee',
      'comptabilite.categorie.rattachee',
    ]) {
      expect(noms).toContain(action);
    }
  });
});
