process.env.LOGIN_RATE_LIMIT_MAX = '100';

import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createE2eApp, type E2eContext } from './helpers/e2e-app';
import { describeE2e } from './helpers/e2e-database';

/**
 * Lotissement ou programme : le lotissement (terrains d'un site à vendre) se montre sur le site public ; le programme
 * (groupe d'inscrits, chacun son terrain) reste interne et ne se publie jamais.
 */
describeE2e('Lotissements et programmes (e2e)', () => {
  let app: INestApplication;
  let context: E2eContext;
  let token: string;
  const PASSWORD = 'MotDePasse-Solide-2026';
  const base = {
    statutJuridique: 'Titre foncier',
    niveauVerification: 'Non vérifié',
  };

  const api = (methode: 'get' | 'post' | 'patch', chemin: string) =>
    request(app.getHttpServer())[methode](`/api/programmes${chemin}`);
  const authentifie = (methode: 'get' | 'post' | 'patch', chemin: string) =>
    api(methode, chemin).set('Authorization', `Bearer ${token}`);

  beforeAll(async () => {
    context = await createE2eApp();
    app = context.app;
    const { data } = context;
    const role = await data.seedRoleWithPermissions('gestion_programmes', [
      'terrains:consulter',
      'terrains:creer',
      'terrains:modifier',
      'terrains:publier',
      'terrains:administrer',
    ]);
    const user = await data.seedUser({
      email: 'prog@mtm.sn',
      password: PASSWORD,
      firstName: 'Prog',
      lastName: 'Test',
    });
    await data.linkUserRole(user.id, role.id);
    const reponse = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: 'prog@mtm.sn', password: PASSWORD });
    token = reponse.body.accessToken as string;
  });

  afterAll(async () => {
    await context.close();
  });

  const creer = async (corps: Record<string, unknown>) => {
    const r = await authentifie('post', '').send({ ...base, ...corps });
    expect(r.status).toBe(201);
    return r.body as { id: string; type: string; publie: boolean };
  };

  it('crée un lotissement par défaut, visible sur le site', async () => {
    const lot = await creer({ nom: 'Lotissement Les Filaos' });
    expect(lot.type).toBe('lotissement');
    expect(lot.publie).toBe(true);
  });

  it('crée un programme interne : jamais publié, même si on le demande à la création', async () => {
    const prog = await creer({ nom: 'Programme des 50', type: 'programme' });
    expect(prog.type).toBe('programme');
    expect(prog.publie).toBe(false);
  });

  it('refuse de publier un programme, et accepte de le faire une fois passé en lotissement', async () => {
    const prog = await creer({ nom: 'Programme à publier', type: 'programme' });
    const refus = await authentifie('patch', `/${prog.id}`).send({
      publie: true,
    });
    expect(refus.status).toBe(400);
    const passage = await authentifie('patch', `/${prog.id}`).send({
      type: 'lotissement',
    });
    expect(passage.status).toBe(200);
    expect(passage.body.publie).toBe(false); // rien n'est annoncé tant qu'on ne le décide pas
    const annonce = await authentifie('patch', `/${prog.id}`).send({
      publie: true,
    });
    expect(annonce.status).toBe(200);
    expect(annonce.body.publie).toBe(true);
  });

  it('retire l’annonce d’un lotissement publié qu’on repasse en programme', async () => {
    const lot = await creer({ nom: 'Ex-lotissement' });
    const r = await authentifie('patch', `/${lot.id}`).send({
      type: 'programme',
    });
    expect(r.status).toBe(200);
    expect(r.body.publie).toBe(false);
  });

  it('refuse un type inconnu', async () => {
    const r = await authentifie('post', '').send({
      ...base,
      nom: 'X',
      type: 'autre',
    });
    expect(r.status).toBe(400);
  });

  it('filtre la liste du back-office par type', async () => {
    const programmes = await authentifie('get', '?type=programme');
    const lotissements = await authentifie('get', '?type=lotissement');
    expect(programmes.status).toBe(200);
    expect(
      (programmes.body as { type: string }[]).every(
        (p) => p.type === 'programme',
      ),
    ).toBe(true);
    expect(
      (lotissements.body as { type: string }[]).every(
        (p) => p.type === 'lotissement',
      ),
    ).toBe(true);
    const tous = await authentifie('get', '');
    expect((tous.body as unknown[]).length).toBe(
      (programmes.body as unknown[]).length +
        (lotissements.body as unknown[]).length,
    );
  });

  it('n’expose jamais un programme sur le site public, lots compris', async () => {
    const { prisma } = context;
    const prog = await creer({ nom: 'Programme secret', type: 'programme' });
    const lotiss = await creer({ nom: 'Lotissement visible' });
    for (const [groupe, ref] of [
      [prog.id, 'TR-PROG'],
      [lotiss.id, 'TR-LOTI'],
    ] as const) {
      await prisma.terrain.create({
        data: {
          referenceInterne: ref,
          nom: `Lot ${ref}`,
          ...base,
          statutCommercial: 'Disponible',
          programmeId: groupe,
          numeroLot: '01',
          prixPublic: 1000000,
        },
      });
    }
    const publics = await api('get', '/public');
    expect(publics.status).toBe(200);
    const noms = (publics.body as { nom: string }[]).map((p) => p.nom);
    expect(noms).toContain('Lotissement visible');
    expect(noms).not.toContain('Programme secret');
    expect(
      (await api('get', `/public/${prog.id}`)).status,
    ).toBe(404);
    expect((await api('get', `/public/${lotiss.id}`)).status).toBe(200);

    // La fiche publique d'un lot de programme interne n'existe pas non plus ; celle d'un lot de lotissement oui.
    const lots = await context.prisma.terrain.findMany({
      where: { referenceInterne: { in: ['TR-PROG', 'TR-LOTI'] } },
    });
    const idDe = (ref: string) => lots.find((l) => l.referenceInterne === ref)!.id;
    expect(
      (await request(app.getHttpServer()).get(`/api/terrains/public/${idDe('TR-PROG')}`)).status,
    ).toBe(404);
    expect(
      (await request(app.getHttpServer()).get(`/api/terrains/public/${idDe('TR-LOTI')}`)).status,
    ).toBe(200);
  });
});
