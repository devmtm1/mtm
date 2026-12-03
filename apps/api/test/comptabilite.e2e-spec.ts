// Plusieurs comptes se connectent à la suite : on relève la limite de connexions.
process.env.LOGIN_RATE_LIMIT_MAX = '100';

import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createE2eApp, type E2eContext } from './helpers/e2e-app';
import { describeE2e } from './helpers/e2e-database';

/**
 * Comptabilité générale, étape 1 : un exercice se crée avec ses douze mois ouverts ; les mois se clôturent dans l'ordre
 * une fois terminés ; seule la Direction rouvre un mois, avec un motif.
 */
describeE2e('Comptabilité — exercices et périodes (e2e)', () => {
  let app: INestApplication;
  let context: E2eContext;
  let tokenComptable: string;
  let tokenDirection: string;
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

  type Periode = {
    id: string;
    numero: number;
    libelle: string;
    statut: string;
    peutEtreCloturee: boolean;
    peutEtreRouverte: boolean;
  };

  beforeAll(async () => {
    context = await createE2eApp();
    app = context.app;
    const { data } = context;
    // Rôles de test sans nom « sensible » : la double authentification n'est pas l'objet de ce test.
    const comptable = await data.seedRoleWithPermissions('tenue_comptable', [
      'comptabilite:consulter',
      'comptabilite:valider',
      'comptabilite:administrer',
    ]);
    const direction = await data.seedRoleWithPermissions('controle_compta', [
      'comptabilite:consulter',
      'comptabilite:valider',
      'comptabilite:administrer',
      'comptabilite:rouvrir',
    ]);
    const lecteur = await data.seedRoleWithPermissions('lecteur_compta', [
      'comptabilite:consulter',
    ]);
    const sansDroit = await data.seedRoleWithPermissions('stagiaire', [
      'contact:consulter',
    ]);
    for (const [email, role] of [
      ['comptable@mtm.sn', comptable],
      ['direction@mtm.sn', direction],
      ['lecteur@mtm.sn', lecteur],
      ['stagiaire@mtm.sn', sansDroit],
    ] as const) {
      const user = await data.seedUser({ email, password: PASSWORD });
      await data.linkUserRole(user.id, role.id);
    }
    tokenComptable = await login('comptable@mtm.sn');
    tokenDirection = await login('direction@mtm.sn');
    tokenLecteur = await login('lecteur@mtm.sn');
    tokenSansDroit = await login('stagiaire@mtm.sn');
  });

  afterAll(async () => {
    await context.close();
  });

  it('refuse l’accès à qui n’a pas la permission', async () => {
    expect((await get(tokenSansDroit, '/exercices')).status).toBe(403);
    expect(
      (
        await post(tokenLecteur, '/exercices', {
          debut: '2025-01-01',
          fin: '2025-12-31',
        })
      ).status,
    ).toBe(403);
  });

  it('crée un exercice avec ses douze mois ouverts', async () => {
    const reponse = await post(tokenComptable, '/exercices', {
      debut: '2025-01-01',
      fin: '2025-12-31',
    });
    expect(reponse.status).toBe(201);
    expect(reponse.body).toMatchObject({
      code: '2025',
      statut: 'ouvert',
      libelle: 'Exercice 2025',
    });
    const periodes = reponse.body.periodes as Periode[];
    expect(periodes).toHaveLength(12);
    expect(periodes[0].libelle).toBe('Janvier 2025');
    expect(periodes[11].libelle).toBe('Décembre 2025');
    expect(periodes.every((p) => p.statut === 'ouverte')).toBe(true);
    // Seul janvier peut être clôturé : les mois se clôturent dans l'ordre.
    expect(
      periodes.filter((p) => p.peutEtreCloturee).map((p) => p.numero),
    ).toEqual([1]);

    const liste = await get(tokenLecteur, '/exercices');
    expect(liste.body).toEqual([
      expect.objectContaining({
        code: '2025',
        nombreMois: 12,
        moisClotures: 0,
      }),
    ]);
  });

  it('propose l’exercice suivant, sans trou', async () => {
    const reponse = await get(tokenComptable, '/exercices/proposition');
    expect(reponse.body).toEqual({
      debut: '2026-01-01',
      fin: '2026-12-31',
      code: '2026',
    });
  });

  it('refuse des dates invalides ou qui recouvrent un exercice existant', async () => {
    const milieu = await post(tokenComptable, '/exercices', {
      debut: '2026-01-15',
      fin: '2026-12-31',
    });
    expect(milieu.status).toBe(400);
    const faux = await post(tokenComptable, '/exercices', {
      debut: '2026-02-30',
      fin: '2026-12-31',
    });
    expect(faux.status).toBe(400);
    const chevauche = await post(tokenComptable, '/exercices', {
      debut: '2025-07-01',
      fin: '2026-06-30',
    });
    expect(chevauche.status).toBe(409);
    expect(chevauche.body.message).toContain('2025');
  });

  it('clôture les mois dans l’ordre, et seule la Direction rouvre le dernier', async () => {
    const exercice = (await get(tokenComptable, '/exercices')).body[0] as {
      id: string;
    };
    const detail = await get(tokenComptable, `/exercices/${exercice.id}`);
    const [janvier, fevrier] = detail.body.periodes as Periode[];

    expect(
      (await post(tokenComptable, `/periodes/${fevrier.id}/cloturer`)).status,
    ).toBe(400);
    expect(
      (await post(tokenLecteur, `/periodes/${janvier.id}/cloturer`)).status,
    ).toBe(403);

    const apresJanvier = await post(
      tokenComptable,
      `/periodes/${janvier.id}/cloturer`,
    );
    expect(apresJanvier.status).toBe(201);
    expect(apresJanvier.body.periodes[0]).toMatchObject({
      statut: 'cloturee',
      peutEtreRouverte: true,
    });
    expect(apresJanvier.body.periodes[0].clotureePar).toBeTruthy();
    expect(
      (await post(tokenComptable, `/periodes/${janvier.id}/cloturer`)).status,
    ).toBe(400);
    expect(
      (await post(tokenComptable, `/periodes/${fevrier.id}/cloturer`)).status,
    ).toBe(201);

    // Janvier n'est plus le dernier mois clôturé : il ne se rouvre pas avant février.
    expect(
      (
        await post(tokenDirection, `/periodes/${janvier.id}/rouvrir`, {
          motif: 'Facture oubliée',
        })
      ).status,
    ).toBe(400);
    // Le comptable ne rouvre pas ; un motif est obligatoire.
    expect(
      (
        await post(tokenComptable, `/periodes/${fevrier.id}/rouvrir`, {
          motif: 'Facture oubliée',
        })
      ).status,
    ).toBe(403);
    expect(
      (await post(tokenDirection, `/periodes/${fevrier.id}/rouvrir`, {}))
        .status,
    ).toBe(400);

    const rouvert = await post(
      tokenDirection,
      `/periodes/${fevrier.id}/rouvrir`,
      {
        motif: 'Facture fournisseur reçue en retard',
      },
    );
    expect(rouvert.status).toBe(201);
    expect(rouvert.body.periodes[1]).toMatchObject({
      statut: 'ouverte',
      motifReouverture: 'Facture fournisseur reçue en retard',
    });

    const historique = await context.prisma.auditLog.findMany({
      where: { action: { startsWith: 'comptabilite.' } },
      select: { action: true },
    });
    expect(historique.map((h) => h.action)).toEqual(
      expect.arrayContaining([
        'comptabilite.exercice.created',
        'comptabilite.periode.closed',
        'comptabilite.periode.reopened',
      ]),
    );
  });
});
