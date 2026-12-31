process.env.LOGIN_RATE_LIMIT_MAX = '100';
process.env.CONTACT_RATE_LIMIT_MAX = '100';

import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createE2eApp, type E2eContext } from './helpers/e2e-app';
import { describeE2e } from './helpers/e2e-database';

/** Page « Coopérative d'habitat » : catalogue, réalisations, demandes et leur gestion (cahier des charges MTM). */
describeE2e('Coopérative d’habitat (e2e)', () => {
  let app: INestApplication;
  let context: E2eContext;
  let tokenEditeur = '';
  let tokenRedacteur = '';
  let tokenCommercial = '';
  let terrainId = '';
  let terrainSlug = '';

  const PASSWORD = 'MotDePasse-Solide-2026';
  const http = () => request(app.getHttpServer());
  const login = async (email: string) => {
    const r = await http()
      .post('/api/auth/login')
      .send({ email, password: PASSWORD });
    return r.body.accessToken as string;
  };

  const demande = {
    nomCooperative: 'Coopérative des enseignants',
    nomRepresentant: 'Awa Diop',
    fonction: 'Présidente',
    telephone: '+221 77 123 45 67',
    email: 'awa@exemple.sn',
    nombreMembres: 120,
    budgetParMembre: 4000000,
    typeTitre: 'bail',
    consentement: true,
  };

  beforeAll(async () => {
    context = await createE2eApp();
    app = context.app;
    const { data } = context;
    const comptes: [string, string, string[]][] = [
      [
        'editeur@mtm.test',
        'coop_editeur',
        [
          'content:consulter',
          'content:creer',
          'content:modifier',
          'content:publier',
          'content:supprimer',
        ],
      ],
      [
        'redacteur@mtm.test',
        'coop_redacteur',
        ['content:consulter', 'content:creer'],
      ],
      [
        'commercial@mtm.test',
        'coop_commercial',
        ['contact:consulter', 'contact:modifier'],
      ],
    ];
    for (const [email, role, permissions] of comptes) {
      const r = await data.seedRoleWithPermissions(role, permissions);
      const u = await data.seedUser({ email, password: PASSWORD });
      await data.linkUserRole(u.id, r.id);
    }
    tokenEditeur = await login('editeur@mtm.test');
    tokenRedacteur = await login('redacteur@mtm.test');
    tokenCommercial = await login('commercial@mtm.test');
  });

  afterAll(async () => {
    await context.close();
  });

  it('le catalogue public est vide au départ', async () => {
    const r = await http().get('/api/cooperative/terrains');
    expect(r.status).toBe(200);
    expect(r.body).toEqual([]);
  });

  it('refuse un terrain sous délibération : seuls Titre Foncier et Bail sont commercialisés', async () => {
    const r = await http()
      .post('/api/cooperative/admin/terrains')
      .set('Authorization', `Bearer ${tokenEditeur}`)
      .send({
        nom: 'Site X',
        region: 'Thiès',
        superficieParcelle: 300,
        typeDocument: 'deliberation',
      });
    expect(r.status).toBe(400);
  });

  it('crée, publie et montre un terrain ; un rédacteur sans droit de publication crée un brouillon', async () => {
    const cree = await http()
      .post('/api/cooperative/admin/terrains')
      .set('Authorization', `Bearer ${tokenEditeur}`)
      .send({
        nom: 'Ndayane – Petite Côte',
        region: 'Thiès',
        superficieParcelle: 300,
        typeDocument: 'titre_foncier',
        prixIndicatif: 5500000,
        nombreParcelles: 80,
        isActive: true,
      });
    expect(cree.status).toBe(201);
    terrainId = cree.body.id;
    terrainSlug = cree.body.slug;
    expect(terrainSlug).toBe('ndayane-petite-cote');

    const brouillon = await http()
      .post('/api/cooperative/admin/terrains')
      .set('Authorization', `Bearer ${tokenRedacteur}`)
      .send({
        nom: 'Diender',
        region: 'Thiès',
        superficieParcelle: 300,
        typeDocument: 'bail',
        isActive: true,
      });
    expect(brouillon.status).toBe(201);
    expect(brouillon.body.isActive).toBe(false);

    const publication = await http()
      .patch(`/api/cooperative/admin/terrains/${brouillon.body.id}/publication`)
      .set('Authorization', `Bearer ${tokenRedacteur}`)
      .send({ isActive: true });
    expect(publication.status).toBe(403);

    const liste = await http().get('/api/cooperative/terrains');
    expect(liste.body.map((t: { slug: string }) => t.slug)).toEqual([
      'ndayane-petite-cote',
    ]);
    expect(liste.body[0]).toMatchObject({
      prixIndicatif: 5500000,
      statut: 'disponible',
    });
    expect(liste.body[0]).not.toHaveProperty('isActive');
  });

  it('ajoute des photos, met à jour la disponibilité et sert la fiche PDF', async () => {
    const photos = await http()
      .post(`/api/cooperative/admin/terrains/${terrainId}/photos`)
      .set('Authorization', `Bearer ${tokenEditeur}`)
      .attach('files', Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10]), {
        filename: 'a.jpg',
        contentType: 'image/jpeg',
      })
      .attach('files', Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10]), {
        filename: 'b.jpg',
        contentType: 'image/jpeg',
      });
    expect(photos.status).toBe(201);
    expect(photos.body).toEqual({ ajoutees: 2 });

    const statut = await http()
      .patch(`/api/cooperative/admin/terrains/${terrainId}/statut`)
      .set('Authorization', `Bearer ${tokenEditeur}`)
      .send({ statut: 'option' });
    expect(statut.status).toBe(200);

    const fiche = await http().get(`/api/cooperative/terrains/${terrainSlug}`);
    expect(fiche.status).toBe(200);
    expect(fiche.body.statut).toBe('option');
    expect(fiche.body.photos).toHaveLength(2);

    const pdf = await http()
      .get(`/api/cooperative/terrains/${terrainSlug}/fiche.pdf`)
      .buffer(true)
      .parse((res, cb) => {
        const morceaux: Buffer[] = [];
        res.on('data', (m: Buffer) => morceaux.push(m));
        res.on('end', () => cb(null, Buffer.concat(morceaux)));
      });
    expect(pdf.status).toBe(200);
    expect(pdf.headers['content-type']).toContain('application/pdf');
    expect((pdf.body as Buffer).subarray(0, 5).toString('latin1')).toBe(
      '%PDF-',
    );
  });

  it('enregistre une demande rattachée au terrain, refuse sans consentement, ignore un robot', async () => {
    const sansAccord = await http()
      .post('/api/cooperative/demandes')
      .send({ ...demande, consentement: false });
    expect(sansAccord.status).toBe(400);

    const ok = await http()
      .post('/api/cooperative/demandes')
      .send({ ...demande, offerId: terrainId });
    expect(ok.status).toBe(201);
    expect(ok.body).toEqual({ success: true });

    const robot = await http()
      .post('/api/cooperative/demandes')
      .send({ ...demande, siteWeb: 'http://spam.test' });
    expect(robot.status).toBe(201);

    const enBase = await context.prisma.cooperativeRequest.findMany();
    expect(enBase).toHaveLength(1);
    expect(enBase[0]).toMatchObject({ offerId: terrainId, statut: 'nouvelle' });
  });

  it('réserve les demandes aux personnes autorisées, avec suivi et export CSV', async () => {
    const refus = await http()
      .get('/api/cooperative/admin/demandes')
      .set('Authorization', `Bearer ${tokenRedacteur}`);
    expect(refus.status).toBe(403);

    const liste = await http()
      .get('/api/cooperative/admin/demandes')
      .query({ offerId: terrainId })
      .set('Authorization', `Bearer ${tokenCommercial}`);
    expect(liste.status).toBe(200);
    expect(liste.body).toHaveLength(1);
    expect(liste.body[0].offer.nom).toBe('Ndayane – Petite Côte');

    const suivi = await http()
      .patch(`/api/cooperative/admin/demandes/${liste.body[0].id}`)
      .set('Authorization', `Bearer ${tokenCommercial}`)
      .send({ statut: 'en_cours', noteInterne: 'Rappelée le 31/12' });
    expect(suivi.status).toBe(200);
    expect(suivi.body.statut).toBe('en_cours');

    const csv = await http()
      .get('/api/cooperative/admin/demandes/export.csv')
      .set('Authorization', `Bearer ${tokenCommercial}`);
    expect(csv.status).toBe(200);
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.text).toContain('Coopérative des enseignants');
    expect(csv.text).toContain('En cours');
  });

  it('compte les clics WhatsApp dans la synthèse', async () => {
    const clic = await http()
      .post('/api/cooperative/clics-whatsapp')
      .send({ offerId: terrainId });
    expect(clic.status).toBe(204);
    const synthese = await http()
      .get('/api/cooperative/admin/synthese')
      .set('Authorization', `Bearer ${tokenEditeur}`);
    expect(synthese.body).toMatchObject({
      clicsWhatsappTotal: 1,
      demandesTotal: 1,
    });
  });

  it('une réalisation n’apparaît qu’une fois publiée', async () => {
    const cree = await http()
      .post('/api/cooperative/admin/realisations')
      .set('Authorization', `Bearer ${tokenEditeur}`)
      .send({
        nom: 'Amicale des agents',
        localisation: 'Kounoune',
        annee: 2022,
        nombreParcelles: 50,
        surfaceParcelle: '225 m²',
      });
    expect(cree.status).toBe(201);
    expect((await http().get('/api/cooperative/realisations')).body).toEqual(
      [],
    );

    await http()
      .patch(`/api/cooperative/admin/realisations/${cree.body.id}/publication`)
      .set('Authorization', `Bearer ${tokenEditeur}`)
      .send({ isActive: true });
    const publiques = await http().get('/api/cooperative/realisations');
    expect(publiques.body).toHaveLength(1);
    const fiche = await http().get(
      `/api/cooperative/realisations/${cree.body.slug}`,
    );
    expect(fiche.body).toMatchObject({
      nom: 'Amicale des agents',
      statut: 'livre',
    });
  });

  it('ne sert jamais l’adresse de notification au site public', async () => {
    await context.prisma.contentBlock.create({
      data: {
        key: 'cooperative.notification.email',
        title: 'E-mail',
        content: 'cooperatives@mtm.test',
        type: 'text',
        isActive: true,
      },
    });
    const blocs = await http().get('/api/content');
    expect(JSON.stringify(blocs.body)).not.toContain('cooperatives@mtm.test');
  });
});
