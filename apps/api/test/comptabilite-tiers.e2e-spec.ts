// Plusieurs comptes se connectent à la suite : on relève la limite de connexions.
process.env.LOGIN_RATE_LIMIT_MAX = '100';

import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createE2eApp, type E2eContext } from './helpers/e2e-app';
import { describeE2e } from './helpers/e2e-database';
import { TiersService } from '../src/modules/comptabilite/tiers.service';

/**
 * Comptabilité générale, étape 4 : le plan tiers. Un code unique et stable par fiche ; créer un locataire ou un
 * propriétaire crée son compte ; une fiche n'a qu'un code ; les fiches existantes se rattrapent ; les fournisseurs ont
 * leur référentiel ; le compte collectif vient du type, sauf réglage propre au tiers.
 */
describeE2e('Comptabilité — plan tiers (e2e)', () => {
  let app: INestApplication;
  let context: E2eContext;
  let tokenComptable: string;
  let tokenLecteur: string;
  let locataireAncienId: string;

  const PASSWORD = 'MotDePasse-Solide-2026';

  const login = async (email: string): Promise<string> => {
    const response = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email, password: PASSWORD });
    expect(response.status).toBe(201);
    return response.body.accessToken as string;
  };
  const appel = (
    methode: 'get' | 'post' | 'patch' | 'delete',
    token: string,
    chemin: string,
    corps?: object,
  ) => {
    const r = request(app.getHttpServer())
      [methode](`/api${chemin}`)
      .set('Authorization', `Bearer ${token}`);
    return corps ? r.send(corps) : r;
  };

  beforeAll(async () => {
    context = await createE2eApp();
    app = context.app;
    const { data, prisma } = context;
    const comptable = await data.seedRoleWithPermissions('tenue_comptable', [
      'comptabilite:consulter',
      'comptabilite:creer',
      'comptabilite:modifier',
      'comptabilite:administrer',
      'locatif:creer',
      'locatif:consulter',
      'proprietaires:creer',
      'proprietaires:consulter',
    ]);
    const lecteur = await data.seedRoleWithPermissions('lecteur_compta', [
      'comptabilite:consulter',
    ]);
    const roleClient = await data.seedRole('client', true);
    for (const [email, role, prenom, nom] of [
      ['comptable@mtm.sn', comptable, 'Awa', 'Ndiaye'],
      ['lecteur@mtm.sn', lecteur, 'Ibrahima', 'Sow'],
    ] as const) {
      const user = await data.seedUser({
        email,
        password: PASSWORD,
        firstName: prenom,
        lastName: nom,
      });
      await data.linkUserRole(user.id, role.id);
    }
    // Un espace client n'est pas un salarié.
    const client = await data.seedUser({
      email: 'client@exemple.sn',
      password: PASSWORD,
    });
    await data.linkUserRole(client.id, roleClient.id);

    tokenComptable = await login('comptable@mtm.sn');
    tokenLecteur = await login('lecteur@mtm.sn');

    // Des fiches d'avant le plan tiers.
    await data.seedProprietaire({ firstName: 'Ousmane', lastName: 'Gueye' });
    locataireAncienId = (
      await prisma.locataire.create({
        data: { firstName: 'Aminata', lastName: 'Diallo' },
      })
    ).id;
    const acheteuse = await prisma.prospect.create({
      data: { nom: 'Thiam', prenom: 'Sokhna' },
    });
    await prisma.dossierVente.create({ data: { prospectId: acheteuse.id } });
    // Un simple prospect, sans dossier ni mission, n'est pas encore un client.
    await prisma.prospect.create({
      data: { nom: 'Curieux', prenom: 'Simple' },
    });
    // Deux prestataires de chantier saisis avant le plan tiers : le même électricien (même téléphone) sur deux lignes.
    const projet = await prisma.projetConstruction.create({
      data: {
        referenceInterne: 'CH-2026-0001',
        clientId: acheteuse.id,
        intitule: 'Villa Ngor',
        typeProjet: 'villa',
      },
    });
    await prisma.intervenantChantier.createMany({
      data: [
        {
          projetId: projet.id,
          nom: 'Électricité Faye',
          metier: 'electricite',
          telephone: '+221 77 555 44 33',
        },
        {
          projetId: projet.id,
          nom: 'Faye électricien',
          metier: 'electricite',
          telephone: '775554433',
        },
      ],
    });

    expect(
      (await appel('post', tokenComptable, '/comptabilite/comptes/completer'))
        .status,
    ).toBe(201);
  });

  afterAll(async () => {
    await context.close();
  });

  it('crée les comptes des fiches existantes, une seule fois', async () => {
    expect(
      (await appel('post', tokenLecteur, '/comptabilite/tiers/synchroniser'))
        .status,
    ).toBe(403);
    const premier = await appel(
      'post',
      tokenComptable,
      '/comptabilite/tiers/synchroniser',
    );
    expect(premier.status).toBe(201);
    expect(premier.body.crees).toEqual({
      client: 1,
      locataire: 1,
      proprietaire: 1,
      fournisseur: 1,
      salarie: 2,
    });
    const prestataires = await context.prisma.intervenantChantier.findMany({
      select: { fournisseurId: true },
    });
    expect(new Set(prestataires.map((p) => p.fournisseurId)).size).toBe(1);
    expect(prestataires[0].fournisseurId).not.toBeNull();
    const second = await appel(
      'post',
      tokenComptable,
      '/comptabilite/tiers/synchroniser',
    );
    expect(second.body.total).toBe(0);

    const liste = await appel('get', tokenLecteur, '/comptabilite/tiers');
    expect(liste.body.total).toBe(6);
    expect(
      liste.body.elements.map((t: { code: string; intitule: string }) => [
        t.code,
        t.intitule,
      ]),
    ).toEqual([
      ['CLI00001', 'Sokhna Thiam'],
      ['FRS00001', 'Électricité Faye'],
      ['LOC00001', 'Aminata Diallo'],
      ['PRO00001', 'Ousmane Gueye'],
      ['SAL00001', 'Awa Ndiaye'],
      ['SAL00002', 'Ibrahima Sow'],
    ]);
    expect(liste.body.parType).toMatchObject({ salarie: 2, client: 1 });
  });

  it('créer un locataire ou un propriétaire crée son compte', async () => {
    const locataire = await appel(
      'post',
      tokenComptable,
      '/locatif/locataires',
      { firstName: 'Moussa', lastName: 'Fall' },
    );
    expect(locataire.status).toBe(201);
    const proprietaire = await appel('post', tokenComptable, '/proprietaires', {
      firstName: 'Cheikh',
      lastName: 'Mbaye',
    });
    expect(proprietaire.status).toBe(201);

    const locataires = await appel(
      'get',
      tokenLecteur,
      '/comptabilite/tiers?type=locataire',
    );
    expect(
      locataires.body.elements.find(
        (t: { intitule: string }) => t.intitule === 'Moussa Fall',
      ),
    ).toMatchObject({ code: 'LOC00002', fiche: { type: 'locataire' } });

    const recherche = await appel(
      'get',
      tokenLecteur,
      '/comptabilite/tiers?q=mbaye',
    );
    expect(recherche.body.elements).toHaveLength(1);
    expect(recherche.body.elements[0]).toMatchObject({
      code: 'PRO00002',
      libelleType: 'Propriétaire',
    });
  });

  it('une même fiche n’a qu’un code, même en créations simultanées', async () => {
    const fiche = await context.data.seedProprietaire({
      firstName: 'Mariama',
      lastName: 'Sarr',
    });
    const service = app.get(TiersService);
    const codes = await Promise.all(
      Array.from({ length: 5 }, () =>
        service.assurer('proprietaire', fiche.id),
      ),
    );
    expect(new Set(codes).size).toBe(1);
    expect(
      await context.prisma.compteTiers.count({
        where: { proprietaireId: fiche.id },
      }),
    ).toBe(1);
  });

  it('suit le nom de la fiche, et le code ne change jamais', async () => {
    await context.prisma.locataire.update({
      where: { id: locataireAncienId },
      data: { lastName: 'Diallo-Ba' },
    });
    // La fiche affiche tout de suite le nouveau nom…
    const fiche = await appel(
      'get',
      tokenLecteur,
      '/comptabilite/tiers/loc00001',
    );
    expect(fiche.body).toMatchObject({
      code: 'LOC00001',
      intitule: 'Aminata Diallo-Ba',
    });
    // … et la synchronisation met la recherche à jour.
    const sync = await appel(
      'post',
      tokenComptable,
      '/comptabilite/tiers/synchroniser',
    );
    expect(sync.body.renommes).toBe(1);
    const recherche = await appel(
      'get',
      tokenLecteur,
      '/comptabilite/tiers?q=Diallo-Ba',
    );
    expect(recherche.body.elements[0].code).toBe('LOC00001');
  });

  it('enregistre un fournisseur et son compte FRS', async () => {
    expect(
      (
        await appel('post', tokenLecteur, '/comptabilite/tiers/fournisseurs', {
          nom: 'SARL Bâtir',
        })
      ).status,
    ).toBe(403);
    const mauvais = await appel(
      'post',
      tokenComptable,
      '/comptabilite/tiers/fournisseurs',
      { nom: 'SARL Bâtir', ninea: '12/3' },
    );
    expect(mauvais.status).toBe(400);

    const cree = await appel(
      'post',
      tokenComptable,
      '/comptabilite/tiers/fournisseurs',
      {
        nom: 'SARL Bâtir',
        ninea: '0045 678.2G3',
        telephone: '+221 33 800 00 00',
        delaiReglementJours: 30,
        modeReglement: 'virement',
      },
    );
    expect(cree.status).toBe(201);
    expect(cree.body).toMatchObject({
      code: 'FRS00002',
      type: 'fournisseur',
      intitule: 'SARL Bâtir',
      delaiReglementJours: 30,
      libelleModeReglement: 'Virement',
      fournisseur: { ninea: '00456782G3' },
    });

    // Un NINEA désigne une seule entreprise, même écrit autrement.
    const doublon = await appel(
      'post',
      tokenComptable,
      '/comptabilite/tiers/fournisseurs',
      { nom: 'Bâtir bis', ninea: '00456782g3' },
    );
    expect(doublon.status).toBe(409);
    expect(doublon.body.message).toContain('FRS00002');
    // Le garder sur sa propre fiche reste possible.
    expect(
      (
        await appel(
          'patch',
          tokenComptable,
          '/comptabilite/tiers/FRS00002/fournisseur',
          { ninea: '0045 678 2G3' },
        )
      ).status,
    ).toBe(200);

    const renomme = await appel(
      'patch',
      tokenComptable,
      '/comptabilite/tiers/FRS00002/fournisseur',
      { nom: 'SARL Bâtir Sénégal', email: '' },
    );
    expect(renomme.status).toBe(200);
    expect(renomme.body.intitule).toBe('SARL Bâtir Sénégal');
    expect(
      (await appel('get', tokenLecteur, '/comptabilite/tiers?q=bâtir')).body
        .elements[0].code,
    ).toBe('FRS00002');
  });

  it('prend le compte collectif du type, sauf réglage propre au tiers', async () => {
    const avant = await appel(
      'get',
      tokenLecteur,
      '/comptabilite/rattachements',
    );
    expect(
      avant.body.collectifs.find(
        (c: { type: string }) => c.type === 'proprietaire',
      ),
    ).toMatchObject({ etat: 'a_rattacher', proposition: { numero: '4731' } });

    const mauvais = await appel(
      'post',
      tokenComptable,
      '/comptabilite/rattachements/collectifs/proprietaire',
      { compteNumero: '5211' },
    );
    expect(mauvais.status).toBe(400);
    expect(
      (
        await appel(
          'post',
          tokenComptable,
          '/comptabilite/rattachements/collectifs/inconnu',
          { compteNumero: '4731' },
        )
      ).status,
    ).toBe(400);
    const fait = await appel(
      'post',
      tokenComptable,
      '/comptabilite/rattachements/collectifs/proprietaire',
      { compteNumero: '4731' },
    );
    expect(fait.status).toBe(201);

    const pro = await appel(
      'get',
      tokenLecteur,
      '/comptabilite/tiers/PRO00001',
    );
    expect(pro.body).toMatchObject({
      collectif: { numero: '4731' },
      collectifPropre: false,
    });

    const classe5 = await appel(
      'patch',
      tokenComptable,
      '/comptabilite/tiers/PRO00001',
      { compteCollectifNumero: '5211' },
    );
    expect(classe5.status).toBe(400);
    const propre = await appel(
      'patch',
      tokenComptable,
      '/comptabilite/tiers/PRO00001',
      { compteCollectifNumero: '4711', modeReglement: 'wave' },
    );
    expect(propre.body).toMatchObject({
      collectif: { numero: '4711' },
      collectifPropre: true,
      libelleModeReglement: 'Wave',
    });
    expect(
      (
        await appel('patch', tokenComptable, '/comptabilite/tiers/PRO00001', {
          delaiReglementJours: 400,
        })
      ).status,
    ).toBe(400);
    const retour = await appel(
      'patch',
      tokenComptable,
      '/comptabilite/tiers/PRO00001',
      { compteCollectifNumero: null },
    );
    expect(retour.body).toMatchObject({
      collectif: { numero: '4731' },
      collectifPropre: false,
    });

    // Le compte collectif d'un type ne se supprime pas du plan.
    const suppression = await appel(
      'delete',
      tokenComptable,
      '/comptabilite/comptes/4731',
    );
    expect(suppression.status).toBe(400);
  });

  it('trace chaque changement dans l’historique', async () => {
    const actions = await context.prisma.auditLog.findMany({
      where: { action: { startsWith: 'comptabilite.' } },
      select: { action: true },
    });
    const noms = new Set(actions.map((a) => a.action));
    for (const action of [
      'comptabilite.tiers.synchronises',
      'comptabilite.fournisseur.created',
      'comptabilite.fournisseur.updated',
      'comptabilite.tiers.updated',
      'comptabilite.collectif.rattache',
    ]) {
      expect(noms).toContain(action);
    }
  });
});
