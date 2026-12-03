// Plusieurs comptes se connectent à la suite : on relève la limite de connexions.
process.env.LOGIN_RATE_LIMIT_MAX = '100';

import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createE2eApp, type E2eContext } from './helpers/e2e-app';
import { describeE2e } from './helpers/e2e-database';
import { PLAN_DE_REFERENCE } from '../src/modules/comptabilite/plan-reference';

/**
 * Comptabilité générale, étape 2 : le plan comptable SYSCOHADA. Le plan de référence se charge sans écraser l'existant ; un
 * sous-compte se range dans sa classe ; un compte se met en sommeil ; le plan du cabinet s'importe, et un second import du
 * même fichier ne crée rien.
 */
describeE2e('Comptabilité — plan comptable (e2e)', () => {
  let app: INestApplication;
  let context: E2eContext;
  let tokenComptable: string;
  let tokenLecteur: string;
  let tokenSansDroit: string;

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
  const importer = (
    fichier: Buffer,
    nom: string,
    champs: Record<string, string> = {},
  ) => {
    let requete = request(app.getHttpServer())
      .post('/api/comptabilite/comptes/import')
      .set('Authorization', `Bearer ${tokenComptable}`);
    for (const [cle, valeur] of Object.entries(champs))
      requete = requete.field(cle, valeur);
    return requete.attach('file', fichier, nom);
  };

  beforeAll(async () => {
    context = await createE2eApp();
    app = context.app;
    const { data } = context;
    // Rôles de test sans nom « sensible » : la double authentification n'est pas l'objet de ce test.
    const comptable = await data.seedRoleWithPermissions('tenue_comptable', [
      'comptabilite:consulter',
      'comptabilite:administrer',
    ]);
    const lecteur = await data.seedRoleWithPermissions('lecteur_compta', [
      'comptabilite:consulter',
    ]);
    const sansDroit = await data.seedRoleWithPermissions('stagiaire', [
      'contact:consulter',
    ]);
    for (const [email, role] of [
      ['comptable@mtm.sn', comptable],
      ['lecteur@mtm.sn', lecteur],
      ['stagiaire@mtm.sn', sansDroit],
    ] as const) {
      const user = await data.seedUser({ email, password: PASSWORD });
      await data.linkUserRole(user.id, role.id);
    }
    tokenComptable = await login('comptable@mtm.sn');
    tokenLecteur = await login('lecteur@mtm.sn');
    tokenSansDroit = await login('stagiaire@mtm.sn');
  });

  afterAll(async () => {
    await context.close();
  });

  it('refuse l’accès à qui n’a pas la permission', async () => {
    expect((await get(tokenSansDroit, '/comptes/classes')).status).toBe(403);
    expect((await post(tokenLecteur, '/comptes/completer')).status).toBe(403);
    expect(
      (
        await post(tokenLecteur, '/comptes', {
          numero: '473110',
          intitule: 'Essai',
        })
      ).status,
    ).toBe(403);
  });

  it('charge le plan de référence, puis ne rajoute rien la seconde fois', async () => {
    const premier = await post(tokenComptable, '/comptes/completer');
    expect(premier.status).toBe(201);
    expect(premier.body.ajoutes).toBe(PLAN_DE_REFERENCE.length);
    expect(
      (await post(tokenComptable, '/comptes/completer')).body.ajoutes,
    ).toBe(0);

    const classes = await get(tokenLecteur, '/comptes/classes');
    expect(classes.body).toHaveLength(9);
    expect(classes.body.every((c: { comptes: number }) => c.comptes > 0)).toBe(
      true,
    );

    const classe4 = await get(tokenLecteur, '/comptes?classe=4');
    const mandants = classe4.body.find(
      (c: { numero: string }) => c.numero === '4731',
    );
    expect(mandants).toMatchObject({
      intitule: 'Mandants',
      type: 'detail',
      collectif: true,
    });
    expect(
      classe4.body.find((c: { numero: string }) => c.numero === '473'),
    ).toMatchObject({ type: 'total' });
  });

  it('crée un sous-compte dans sa classe et refuse les numéros invalides', async () => {
    const cree = await post(tokenComptable, '/comptes', {
      numero: '473 110',
      intitule: 'Mandants — loyers à reverser',
    });
    expect(cree.status).toBe(201);
    expect(cree.body).toMatchObject({
      numero: '473110',
      classe: 4,
      type: 'detail',
      collectif: true,
      lettrable: true,
      reportANouveau: 'detail',
      origine: 'saisie',
    });
    expect(cree.body.chemin.map((c: { numero: string }) => c.numero)).toEqual([
      '4',
      '47',
      '473',
      '4731',
    ]);

    // Le compte parent devient un compte de total.
    const parent = await get(tokenLecteur, '/comptes/4731');
    expect(parent.body.type).toBe('total');
    expect(
      parent.body.sousComptes.map((c: { numero: string }) => c.numero),
    ).toEqual(['473110']);

    expect(
      (
        await post(tokenComptable, '/comptes', {
          numero: '473110',
          intitule: 'Doublon',
        })
      ).status,
    ).toBe(409);
    expect(
      (
        await post(tokenComptable, '/comptes', {
          numero: '47A',
          intitule: 'Lettres',
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await post(tokenComptable, '/comptes', {
          numero: '0471',
          intitule: 'Classe 0',
        })
      ).status,
    ).toBe(400);
    expect(
      (await get(tokenLecteur, '/comptes?q=loyers à reverser')).body.map(
        (c: { numero: string }) => c.numero,
      ),
    ).toEqual(['473110']);
  });

  it('met un compte en sommeil, le cache de la liste et trace le changement', async () => {
    const sommeil = await patch(tokenComptable, '/comptes/473110', {
      statut: 'sommeil',
    });
    expect(sommeil.status).toBe(200);
    expect(sommeil.body.statut).toBe('sommeil');
    const actifs = await get(tokenLecteur, '/comptes?q=4731');
    expect(actifs.body.map((c: { numero: string }) => c.numero)).toEqual([
      '4731',
    ]);
    const tous = await get(tokenLecteur, '/comptes?q=4731&sommeil=true');
    expect(tous.body.map((c: { numero: string }) => c.numero)).toEqual([
      '4731',
      '473110',
    ]);

    expect(
      (await patch(tokenComptable, '/comptes/4', { statut: 'sommeil' })).status,
    ).toBe(400);
    const trace = await context.prisma.auditLog.findFirst({
      where: { action: 'comptabilite.compte.updated', entityId: '473110' },
    });
    expect(trace?.newValue).toEqual({ statut: 'sommeil' });
  });

  it('supprime un compte sans sous-compte, jamais un compte de total', async () => {
    const del = (numero: string) =>
      request(app.getHttpServer())
        .delete(`/api/comptabilite/comptes/${numero}`)
        .set('Authorization', `Bearer ${tokenComptable}`);
    expect((await del('4731')).status).toBe(400);
    expect((await del('473110')).status).toBe(200);
    expect((await get(tokenLecteur, '/comptes/473110')).status).toBe(404);
  });

  it('importe le plan du cabinet : aperçu, application, puis rien de plus au second passage', async () => {
    // Un export Sage en ANSI (Windows-1252), séparé par des points-virgules.
    const texte = [
      'N° compte;Intitulé',
      '401100;Fournisseurs locaux',
      '521100;Banque CBAO',
      '521200;Banque Wave',
      '571100;Caisse siège',
      '4731;Mandants (propriétaires)',
      '4111;Clients',
      'XYZ;Pas un compte',
      '471100;Débiteurs et créditeurs divers — attente',
    ].join('\r\n');
    const fichier = Buffer.from(texte, 'latin1');

    // Le back-office envoie « false » en texte : l'aperçu ne doit rien écrire pour autant.
    const apercu = await importer(fichier, 'plan-sage.txt', {
      appliquer: 'false',
      remplacerIntitules: 'false',
    });
    expect(apercu.status).toBe(201);
    expect(apercu.body.aCreer.map((c: { numero: string }) => c.numero)).toEqual(
      ['401100', '521100', '521200', '571100', '471100'],
    );
    expect(apercu.body.aCreer[0].intitule).toBe('Fournisseurs locaux');
    expect(apercu.body.identiques).toBe(1);
    expect(apercu.body.intitulesDifferents).toEqual([
      {
        numero: '4731',
        actuel: 'Mandants',
        fichier: 'Mandants (propriétaires)',
      },
    ]);
    expect(apercu.body.rejets).toEqual([
      expect.objectContaining({ ligne: 8, valeur: 'XYZ' }),
    ]);
    // L'aperçu n'écrit rien.
    expect((await get(tokenLecteur, '/comptes/401100')).status).toBe(404);

    const applique = await importer(fichier, 'plan-sage.txt', {
      appliquer: 'true',
    });
    expect(applique.body).toMatchObject({ crees: 5, intitulesRemplaces: 0 });
    expect((await get(tokenLecteur, '/comptes/571100')).body).toMatchObject({
      intitule: 'Caisse siège',
      nature: 'caisse',
      origine: 'import',
    });
    expect((await get(tokenLecteur, '/comptes/4731')).body.intitule).toBe(
      'Mandants',
    );

    const encore = await importer(fichier, 'plan-sage.txt', {
      appliquer: 'true',
      remplacerIntitules: 'true',
    });
    expect(encore.body).toMatchObject({ crees: 0, intitulesRemplaces: 1 });
    expect((await get(tokenLecteur, '/comptes/4731')).body.intitule).toBe(
      'Mandants (propriétaires)',
    );
  });

  it('lit un export Sage à 8 chiffres sous les comptes de référence', async () => {
    const texte = [
      'Compte;Intitulé',
      '10000000;Capital',
      '10100000;Capital social',
      '40110000;Fournisseurs',
      '40811000;Fournisseurs de travaux',
      '41100001;Client Diallo',
      '49000000;Dépréciations des comptes fournisseurs',
      '49000000;Dépréciations des comptes fournisseurs (bis)',
    ].join('\r\n');
    const apercu = await importer(
      Buffer.from(texte, 'utf-8'),
      'plan-sage.csv',
      {
        appliquer: 'false',
      },
    );
    expect(apercu.status).toBe(201);
    expect(apercu.body.longueurFixe).toBe(8);
    // 10, 101 et 490 sont reconnus ; 40110000 retrouve 401100, créé par l'import précédent (le plus long compte
    // existant l'emporte) ; 40811 et 41100001 sont nouveaux.
    expect(apercu.body.identiques).toBe(3);
    expect(apercu.body.intitulesDifferents).toEqual([
      {
        numero: '401100',
        actuel: 'Fournisseurs locaux',
        fichier: 'Fournisseurs',
        ecrit: '40110000',
      },
    ]);
    expect(apercu.body.aCreer).toEqual([
      {
        numero: '40811',
        intitule: 'Fournisseurs de travaux',
        ecrit: '40811000',
      },
      { numero: '41100001', intitule: 'Client Diallo' },
    ]);
    expect(apercu.body.rejets).toEqual([
      expect.objectContaining({
        ligne: 8,
        raison: expect.stringMatching(/490/),
      }),
    ]);
  });

  it('met en sommeil une branche entière, puis réveille un compte et ceux au-dessus', async () => {
    const statut = (token: string, numero: string, valeur: string) =>
      post(token, `/comptes/${numero}/statut`, { statut: valeur });
    const branche24 = PLAN_DE_REFERENCE.filter(([n]) =>
      n.startsWith('24'),
    ).length;

    expect((await statut(tokenLecteur, '24', 'sommeil')).status).toBe(403);
    expect((await statut(tokenComptable, '24', 'ailleurs')).status).toBe(400);
    expect((await statut(tokenComptable, '24999', 'sommeil')).status).toBe(404);

    const endormie = await statut(tokenComptable, '24', 'sommeil');
    expect(endormie.status).toBe(201);
    expect(endormie.body.modifies).toBe(branche24);
    const actifs = await get(tokenLecteur, '/comptes?q=24');
    expect(actifs.body).toEqual([]);

    // Réveiller 2411 réveille 24 et 241, pas 2412.
    const reveil = await statut(tokenComptable, '2411', 'actif');
    expect(reveil.body.modifies).toBe(3);
    expect(
      (await get(tokenLecteur, '/comptes?q=24')).body.map(
        (c: { numero: string }) => c.numero,
      ),
    ).toEqual(['24', '241', '2411']);

    // Une classe reste active : seuls ses comptes s'endorment.
    await statut(tokenComptable, '8', 'sommeil');
    const classes = await get(tokenLecteur, '/comptes/classes');
    const huit = classes.body.find((c: { numero: number }) => c.numero === 8);
    expect(huit.enSommeil).toBe(huit.comptes - 1);
    expect((await get(tokenLecteur, '/comptes/8')).body.statut).toBe('actif');

    const trace = await context.prisma.auditLog.findFirst({
      where: { action: 'comptabilite.branche.sommeil', entityId: '24' },
    });
    expect(trace?.newValue).toEqual({
      numero: '24',
      statut: 'sommeil',
      comptes: branche24,
    });
  });
});
