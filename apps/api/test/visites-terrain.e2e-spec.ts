// Plusieurs comptes se connectent à la suite : on relève la limite de connexions.
process.env.LOGIN_RATE_LIMIT_MAX = '100';

import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createE2eApp, type E2eContext } from './helpers/e2e-app';
import { createStockageDeTest } from './helpers/cloudinary-mock';
import { describeE2e } from './helpers/e2e-database';

/**
 * Visites de terrain : l'équipe enregistre au retour ses constats, ses photos, ses vidéos courtes et ses rapports. Chaque
 * commercial ne voit que ses visites et celles de ses terrains ; l'encadrement voit tout.
 */
describeE2e('Visites de terrain (e2e)', () => {
  let app: INestApplication;
  let context: E2eContext;
  let tokenA: string;
  let tokenB: string;
  let tokenEncadrement: string;
  let tokenLecteur: string;
  let tokenSansDroit: string;
  let idValideur: string;
  let idA: string;
  let terrainA: string;
  let terrainB: string;

  const PASSWORD = 'MotDePasse-Solide-2026';
  const droits = [
    'visites:consulter',
    'visites:creer',
    'visites:modifier',
    'terrains:consulter',
  ];
  const JPEG = Buffer.from([
    0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1,
  ]);
  const MP4 = Buffer.concat([
    Buffer.from([0, 0, 0, 0x18]),
    Buffer.from('ftypmp42'),
    Buffer.alloc(16),
  ]);
  const PDF = Buffer.from(
    '%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n',
  );

  const login = async (email: string): Promise<string> => {
    const response = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email, password: PASSWORD });
    expect(response.status).toBe(201);
    return response.body.accessToken as string;
  };
  const get = (token: string, chemin: string) =>
    request(app.getHttpServer())
      .get(`/api/visites-terrain${chemin}`)
      .set('Authorization', `Bearer ${token}`);
  const post = (token: string, chemin: string, corps: object = {}) =>
    request(app.getHttpServer())
      .post(`/api/visites-terrain${chemin}`)
      .set('Authorization', `Bearer ${token}`)
      .send(corps);
  const patch = (token: string, chemin: string, corps: object) =>
    request(app.getHttpServer())
      .patch(`/api/visites-terrain${chemin}`)
      .set('Authorization', `Bearer ${token}`)
      .send(corps);
  const joindre = (
    token: string,
    id: string,
    contenu: Buffer,
    nom: string,
    type: string,
  ) =>
    request(app.getHttpServer())
      .post(`/api/visites-terrain/${id}/fichiers`)
      .set('Authorization', `Bearer ${token}`)
      .attach('file', contenu, { filename: nom, contentType: type });
  const aujourdhui = () => new Date().toISOString().slice(0, 10);
  const creer = async (token: string, corps: Record<string, unknown>) => {
    const reponse = await post(token, '', {
      dateVisite: aujourdhui(),
      ...corps,
    });
    expect(reponse.status).toBe(201);
    return reponse.body as { id: string; reference: string };
  };

  beforeAll(async () => {
    context = await createE2eApp({ cloudinary: createStockageDeTest() });
    app = context.app;
    const { data, prisma } = context;
    const equipe = await data.seedRoleWithPermissions(
      'commercial_visites',
      droits,
    );
    // L'encadrement voit tout : le droit « administrer » les terrains en fait un rôle de supervision.
    const encadrement = await data.seedRoleWithPermissions(
      'encadrement_visites',
      [...droits, 'visites:exporter', 'terrains:administrer'],
    );
    const lecteur = await data.seedRoleWithPermissions('lecteur_visites', [
      'visites:consulter',
      'terrains:administrer',
    ]);
    const sansDroit = await data.seedRoleWithPermissions('stagiaire', [
      'contact:consulter',
    ]);
    const valideur = await data.seedRoleWithPermissions('valideur_terrains', [
      'terrains:valider',
      'terrains:consulter',
    ]);
    const ids: Record<string, string> = {};
    for (const [email, role] of [
      ['a@mtm.sn', equipe],
      ['b@mtm.sn', equipe],
      ['chef@mtm.sn', encadrement],
      ['lecteur@mtm.sn', lecteur],
      ['stagiaire@mtm.sn', sansDroit],
      ['valideur@mtm.sn', valideur],
    ] as const) {
      const user = await data.seedUser({
        email,
        password: PASSWORD,
        firstName: email[0].toUpperCase(),
        lastName: 'Test',
      });
      await data.linkUserRole(user.id, role.id);
      ids[email] = user.id;
    }
    idValideur = ids['valideur@mtm.sn'];
    idA = ids['a@mtm.sn'];
    const terrain = (reference: string, responsable: string) =>
      prisma.terrain.create({
        data: {
          referenceInterne: reference,
          nom: `Terrain ${reference}`,
          statutJuridique: 'Titre foncier',
          niveauVerification: 'Non vérifié',
          statutCommercial: 'Disponible',
          commercialResponsableId: responsable,
        },
      });
    terrainA = (await terrain('TR-VT-A', ids['a@mtm.sn'])).id;
    terrainB = (await terrain('TR-VT-B', ids['b@mtm.sn'])).id;
    tokenA = await login('a@mtm.sn');
    tokenB = await login('b@mtm.sn');
    tokenEncadrement = await login('chef@mtm.sn');
    tokenLecteur = await login('lecteur@mtm.sn');
    tokenSansDroit = await login('stagiaire@mtm.sn');
  });

  afterAll(async () => {
    await context.close();
  });

  it('refuse l’accès à qui n’a pas la permission', async () => {
    expect((await get(tokenSansDroit, '')).status).toBe(403);
    expect(
      (await post(tokenLecteur, '', { dateVisite: aujourdhui(), lieu: 'X' }))
        .status,
    ).toBe(403);
  });

  it('enregistre une visite d’un terrain du catalogue, avec un numéro propre à l’année', async () => {
    const premiere = await creer(tokenA, {
      terrainId: terrainA,
      motif: 'premiere',
      equipe: 'A et un collègue',
      acces: 'Piste praticable',
      conclusion: 'a_surveiller',
      suite: 'Revenir avec le géomètre',
    });
    expect(premiere.reference).toMatch(/^VT-\d{4}-0001$/);
    const seconde = await creer(tokenA, {
      terrainId: terrainA,
      motif: 'suivi',
    });
    expect(seconde.reference).toMatch(/^VT-\d{4}-0002$/);
    const detail = await get(tokenA, `/${premiere.id}`);
    expect(detail.body).toMatchObject({
      conclusion: 'a_surveiller',
      libelleMotif: 'Première visite',
      acces: 'Piste praticable',
      peutModifier: true,
    });
    expect(detail.body.terrain).toMatchObject({ referenceInterne: 'TR-VT-A' });
  });

  it('accepte un lieu hors catalogue, mais pas une visite sans terrain ni lieu', async () => {
    const libre = await creer(tokenA, {
      lieu: 'Espace repéré près du marché de Saly',
      commune: 'Saly',
    });
    const detail = await get(tokenA, `/${libre.id}`);
    expect(detail.body.terrain).toBeNull();
    expect(detail.body.libelleLieu).toContain('marché de Saly');
    expect((await post(tokenA, '', { dateVisite: aujourdhui() })).status).toBe(
      400,
    );
  });

  it('refuse une visite datée du futur et un terrain hors de sa portée', async () => {
    const demain = new Date(Date.now() + 10 * 86_400_000)
      .toISOString()
      .slice(0, 10);
    expect(
      (await post(tokenA, '', { dateVisite: demain, lieu: 'X' })).status,
    ).toBe(400);
    // Le terrain B n'est pas visible du commercial A : on ne rattache pas une visite à un bien qu'on ne voit pas.
    expect(
      (
        await post(tokenA, '', {
          dateVisite: aujourdhui(),
          terrainId: terrainB,
        })
      ).status,
    ).toBe(404);
  });

  it('ne montre à chaque commercial que ses visites et celles de ses terrains ; l’encadrement voit tout', async () => {
    const deB = await creer(tokenB, {
      terrainId: terrainB,
      observations: 'Visite de B',
    });
    const listeA = await get(tokenA, '');
    expect(listeA.body.items.map((v: { id: string }) => v.id)).not.toContain(
      deB.id,
    );
    expect((await get(tokenA, `/${deB.id}`)).status).toBe(404);
    const listeB = await get(tokenB, '');
    expect(listeB.body.items.map((v: { id: string }) => v.id)).toContain(
      deB.id,
    );
    const tout = await get(tokenEncadrement, '?pageSize=100');
    expect(tout.body.total).toBeGreaterThanOrEqual(4);
    expect((await get(tokenEncadrement, `/${deB.id}`)).status).toBe(200);
  });

  it('retrouve les visites par terrain, conclusion et recherche', async () => {
    const parTerrain = await get(tokenA, `?terrainId=${terrainA}`);
    expect(
      parTerrain.body.items.every(
        (v: { terrain: { id: string } | null }) => v.terrain?.id === terrainA,
      ),
    ).toBe(true);
    const aSurveiller = await get(tokenA, '?conclusion=a_surveiller');
    expect(aSurveiller.body.items).toHaveLength(1);
    const recherche = await get(tokenA, '?q=Saly');
    expect(
      recherche.body.items
        .map((v: { libelleLieu: string }) => v.libelleLieu)
        .join(),
    ).toContain('Saly');
  });

  it('range photo, vidéo courte et rapport PDF sous la visite, et les retire vraiment', async () => {
    const visite = await creer(tokenA, {
      terrainId: terrainA,
      conclusion: 'rien_a_signaler',
    });
    expect(
      (await joindre(tokenA, visite.id, JPEG, 'entree.jpg', 'image/jpeg')).body
        .role,
    ).toBe('photo');
    expect(
      (await joindre(tokenA, visite.id, MP4, 'tour.mp4', 'video/mp4')).body
        .role,
    ).toBe('video');
    const pdf = await joindre(
      tokenA,
      visite.id,
      PDF,
      'rapport-visite.pdf',
      'application/pdf',
    );
    expect(pdf.body.role).toBe('document');
    const detail = await get(tokenA, `/${visite.id}`);
    expect(
      detail.body.fichiers.map((f: { role: string }) => f.role).sort(),
    ).toEqual(['document', 'photo', 'video']);
    expect(detail.body.nombreFichiers).toBe(3);
    // Un fichier dont le contenu ne correspond pas à son type est refusé.
    expect(
      (
        await joindre(
          tokenA,
          visite.id,
          Buffer.from('pas une image'),
          'faux.jpg',
          'image/jpeg',
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await joindre(
          tokenA,
          visite.id,
          Buffer.from('MZ'),
          'virus.exe',
          'application/x-msdownload',
        )
      ).status,
    ).toBe(400);
    // Retirer un fichier le supprime de la fiche.
    const retrait = await request(app.getHttpServer())
      .delete(`/api/visites-terrain/${visite.id}/fichiers/${pdf.body.id}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(retrait.status).toBe(200);
    expect((await get(tokenA, `/${visite.id}`)).body.nombreFichiers).toBe(2);
  });

  it('réserve la modification à l’auteur et à l’encadrement', async () => {
    const visite = await creer(tokenA, { terrainId: terrainA });
    // B ne voit pas cette visite : 404, pas 403.
    expect(
      (await patch(tokenB, `/${visite.id}`, { observations: 'x' })).status,
    ).toBe(404);
    expect(
      (await joindre(tokenB, visite.id, JPEG, 'x.jpg', 'image/jpeg')).status,
    ).toBe(404);
    expect(
      (
        await patch(tokenA, `/${visite.id}`, {
          observations: 'Corrigé par l’auteur',
        })
      ).status,
    ).toBe(200);
    const parChef = await patch(tokenEncadrement, `/${visite.id}`, {
      conclusion: 'a_traiter',
      suite: 'Voir avec le propriétaire',
    });
    expect(parChef.status).toBe(200);
    expect(parChef.body.conclusion).toBe('a_traiter');
    expect(parChef.body.observations).toBe('Corrigé par l’auteur');
    // Le lecteur (consulter seulement) voit mais ne modifie pas.
    expect(
      (await patch(tokenLecteur, `/${visite.id}`, { observations: 'x' }))
        .status,
    ).toBe(403);
  });

  it('prévient les responsables quand une visite est « à traiter »', async () => {
    const { prisma } = context;
    const visite = await creer(tokenA, {
      terrainId: terrainA,
      conclusion: 'a_traiter',
      suite: 'Litige de bornage à régler',
    });
    const notifications = await prisma.notification.findMany({
      where: { entityId: visite.id, type: 'visite_a_traiter' },
    });
    // Le responsable qui valide les terrains est prévenu ; l'auteur ne l'est pas de sa propre visite.
    expect(notifications.map((n) => n.userId)).toContain(idValideur);
    expect(notifications.map((n) => n.userId)).not.toContain(idA);
    // Une visite « rien à signaler » ne prévient personne.
    const calme = await creer(tokenA, {
      terrainId: terrainA,
      conclusion: 'rien_a_signaler',
    });
    expect(
      await prisma.notification.count({
        where: { entityId: calme.id, type: 'visite_a_traiter' },
      }),
    ).toBe(0);
  });

  it('génère le compte rendu PDF et trace sa consultation', async () => {
    const visite = await creer(tokenA, {
      terrainId: terrainA,
      acces: 'Piste en latérite',
      conclusion: 'a_surveiller',
      suite: 'Revenir avec le géomètre',
    });
    await joindre(tokenA, visite.id, JPEG, 'entree.jpg', 'image/jpeg');
    const rapport = await request(app.getHttpServer())
      .get(`/api/visites-terrain/${visite.id}/rapport`)
      .set('Authorization', `Bearer ${tokenA}`)
      .buffer(true)
      .parse((res, fin) => {
        const morceaux: Buffer[] = [];
        res.on('data', (m: Buffer) => morceaux.push(m));
        res.on('end', () => fin(null, Buffer.concat(morceaux)));
      });
    expect(rapport.status).toBe(200);
    expect(rapport.headers['content-type']).toContain('application/pdf');
    expect(rapport.headers['content-disposition']).toContain(
      `compte-rendu-${visite.reference}.pdf`,
    );
    const pdf = rapport.body as Buffer;
    expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
    expect(pdf.toString('latin1')).toContain('Piste en lat');
    const audit = await context.prisma.auditLog.findMany({
      where: { entityId: visite.id, action: 'visite_terrain.report_generated' },
    });
    expect(audit).toHaveLength(1);
    // Un autre commercial ne peut pas obtenir le compte rendu d'une visite qu'il ne voit pas.
    const refus = await request(app.getHttpServer())
      .get(`/api/visites-terrain/${visite.id}/rapport`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(refus.status).toBe(404);
  });

  it('résume les visites dans le tableau de bord', async () => {
    const tableau = (await get(tokenEncadrement, '/tableau')).body;
    expect(tableau.total).toBeGreaterThanOrEqual(6);
    expect(tableau.aTraiter).toBeGreaterThanOrEqual(2);
    expect(tableau.recentes).toBeGreaterThanOrEqual(6);
  });
});
