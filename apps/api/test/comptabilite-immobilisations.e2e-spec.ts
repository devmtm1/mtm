process.env.LOGIN_RATE_LIMIT_MAX = '100';

import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createE2eApp, type E2eContext } from './helpers/e2e-app';
import { describeE2e } from './helpers/e2e-database';

/**
 * Comptabilité générale, étape 14 : les immobilisations et leurs amortissements. Un véhicule de 14 500 000 F amorti sur
 * 5 ans, relié à l'objet « MTM 0003 » du patrimoine ; les dotations passées par mois, jamais deux fois ; la cession qui
 * sort la valeur nette et les amortissements.
 */
describeE2e('Comptabilité — immobilisations et amortissements (e2e)', () => {
  let app: INestApplication;
  let context: E2eContext;
  let tokenCompta: string;
  let tokenLecteur: string;
  let od: string;
  let materielId: string;
  let vehicule: string;
  let ordinateur: string;

  const PASSWORD = 'MotDePasse-Solide-2026';
  const annee = new Date().getUTCFullYear();
  const m = (mm: string) => `${annee}-${mm}`;

  const login = async (email: string): Promise<string> => {
    const response = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email, password: PASSWORD });
    expect(response.status).toBe(201);
    return response.body.accessToken as string;
  };
  const api = (
    methode: 'get' | 'post' | 'put' | 'delete',
    chemin: string,
    token = tokenCompta,
  ) =>
    request(app.getHttpServer())
      [methode](`/api${chemin}`)
      .set('Authorization', `Bearer ${token}`);
  const ok = async (r: request.Test) => {
    const reponse = await r;
    if (![200, 201].includes(reponse.status)) {
      throw new Error(`${reponse.status} ${JSON.stringify(reponse.body)}`);
    }
    return reponse.body;
  };

  type Balance = {
    lignes: {
      cle: string;
      mouvements: { debit: number; credit: number };
      solde: { debit: number; credit: number };
    }[];
  };
  const solde = async (compte: string) => {
    const b = (await ok(
      api(
        'get',
        `/comptabilite/etats/balance?du=${annee}-01-01&au=${annee}-12-31`,
      ),
    )) as Balance;
    const l = b.lignes.find((x) => x.cle === compte);
    return l ? l.solde.debit - l.solde.credit : 0;
  };
  const lignesPiece = async (pieceId: string) =>
    (
      await context.prisma.ligneEcriture.findMany({
        where: { pieceId },
        orderBy: { ordre: 'asc' },
      })
    ).map((l) => [l.compteNumero, Number(l.debit), Number(l.credit)]);

  const fiche = (champs: Record<string, unknown> = {}) => ({
    designation: 'Toyota Hilux',
    compteNumero: '2451',
    compteAmortissementNumero: '2845',
    compteDotationNumero: '6813',
    sectionCode: 'STR',
    materielId,
    dateAcquisition: m('03-02'),
    dateMiseEnService: m('03-10'),
    valeurOrigine: 14500000,
    dureeMois: 60,
    fournisseur: 'Garage d’essai',
    reference: 'FA-2026-031',
    ...champs,
  });

  beforeAll(async () => {
    context = await createE2eApp();
    app = context.app;
    const { data } = context;
    const roles = {
      compta: await data.seedRoleWithPermissions('comptable_compta14', [
        'comptabilite:consulter',
        'comptabilite:creer',
        'comptabilite:modifier',
        'comptabilite:valider',
        'comptabilite:exporter',
        'comptabilite:administrer',
      ]),
      lecteur: await data.seedRoleWithPermissions('lecteur_compta14', [
        'comptabilite:consulter',
      ]),
    };
    for (const [email, role] of [
      ['comptable@mtm.sn', roles.compta],
      ['lecteur@mtm.sn', roles.lecteur],
    ] as const) {
      const user = await data.seedUser({ email, password: PASSWORD });
      await data.linkUserRole(user.id, role.id);
    }
    tokenCompta = await login('comptable@mtm.sn');
    tokenLecteur = await login('lecteur@mtm.sn');

    await ok(api('post', '/comptabilite/comptes/completer'));
    await ok(api('post', '/comptabilite/journaux/usuels'));
    await ok(api('post', '/comptabilite/sections/usuelles'));
    await ok(
      api('post', '/comptabilite/exercices').send({
        debut: `${annee}-01-01`,
        fin: `${annee}-12-31`,
      }),
    );
    od = (
      await context.prisma.journalComptable.findUniqueOrThrow({
        where: { code: 'OD' },
      })
    ).id;
    materielId = (
      await context.prisma.materiel.create({
        data: {
          numero: 3,
          designation: 'Toyota Hilux',
          categorie: 'vehicule',
        },
      })
    ).id;
    // L'achat du véhicule, saisi comme d'habitude : il porte le compte 2451.
    const achat = await ok(
      api('post', '/comptabilite/pieces').send({
        journalId: od,
        date: m('03-02'),
        libelle: 'Achat Toyota Hilux',
        reference: 'FA-2026-031',
        lignes: [
          { compteNumero: '2451', debit: '14500000', credit: '0' },
          { compteNumero: '5211', debit: '0', credit: '14500000' },
        ],
      }),
    );
    await ok(api('post', `/comptabilite/pieces/${achat.id}/valider`));
  });

  afterAll(async () => {
    await context.close();
  });

  it('propose les comptes et les objets du patrimoine à immobiliser', async () => {
    const p = await ok(
      api('get', '/comptabilite/immobilisations/propositions?compte=2451'),
    );
    expect(p).toMatchObject({
      amortissement: { numero: '2845' },
      dotation: { numero: '6813' },
      valeurSortie: { numero: '812' },
      produitCession: { numero: '822' },
      creanceCession: { numero: '4852' },
    });
    const libres = await ok(
      api('get', '/comptabilite/immobilisations/materiels?q=MTM 0003'),
    );
    expect(libres).toEqual([
      expect.objectContaining({ id: materielId, numero: 3 }),
    ]);
  });

  it('crée la fiche : 241 667 F par mois, la somme des dotations égale la valeur amortissable', async () => {
    expect(
      (
        await api('post', '/comptabilite/immobilisations', tokenLecteur).send(
          fiche(),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await api('post', '/comptabilite/immobilisations').send(
          fiche({ compteNumero: '6052' }),
        )
      ).status,
    ).toBe(400);
    const d = await ok(
      api('post', '/comptabilite/immobilisations').send(fiche()),
    );
    vehicule = d.id;
    expect(d).toMatchObject({
      code: 'IMM-0001',
      dotationMensuelle: 241667,
      finPlan: `${annee + 5}-02`,
      materiel: { numero: 3 },
      section: { code: 'STR' },
    });
    expect(d.plan).toHaveLength(60);
    expect(d.plan[0]).toMatchObject({
      mois: m('03'),
      dotation: 241667,
      etat: 'a_passer',
    });
    expect(d.plan[59]).toMatchObject({ dotation: 241647, vnc: 0 });
    expect(
      d.plan.reduce((t: number, l: { dotation: number }) => t + l.dotation, 0),
    ).toBe(14500000);
    expect(d.parAnnee[0]).toMatchObject({
      annee: String(annee),
      mois: 10,
      dotation: 2416670,
    });
    // L'objet a maintenant sa fiche.
    expect(
      await ok(api('get', '/comptabilite/immobilisations/materiels')),
    ).toEqual([]);
    expect(
      (
        await api('post', '/comptabilite/immobilisations').send(
          fiche({ designation: 'Doublon' }),
        )
      ).status,
    ).toBe(409);
  });

  it('passe les dotations une seule fois, et les repasse après contre-passation', async () => {
    const prevision = await ok(
      api('get', `/comptabilite/immobilisations/dotations?jusqua=${m('05')}`),
    );
    expect(prevision).toMatchObject({ total: 725001, bloquees: 0 });
    expect(prevision.lignes[0].mois).toEqual([m('03'), m('04'), m('05')]);

    expect(
      (
        await api(
          'post',
          '/comptabilite/immobilisations/dotations',
          tokenLecteur,
        ).send({ jusqua: m('05'), journalId: od })
      ).status,
    ).toBe(403);
    const p = await ok(
      api('post', '/comptabilite/immobilisations/dotations').send({
        jusqua: m('05'),
        journalId: od,
      }),
    );
    expect(p).toMatchObject({ fiches: 1, total: 725001 });
    expect(await lignesPiece(p.pieceId)).toEqual([
      ['6813', 725001, 0],
      ['2845', 0, 725001],
    ]);
    expect(await solde('2845')).toBe(-725001);
    expect(
      (
        await api('post', '/comptabilite/immobilisations/dotations').send({
          jusqua: m('05'),
          journalId: od,
        })
      ).status,
    ).toBe(400);

    // Des dotations passées : la valeur et la durée ne bougent plus ; la désignation, si.
    expect(
      (
        await api('put', `/comptabilite/immobilisations/${vehicule}`).send(
          fiche({ dureeMois: 48 }),
        )
      ).status,
    ).toBe(409);
    const renomme = await ok(
      api('put', `/comptabilite/immobilisations/${vehicule}`).send(
        fiche({ designation: 'Toyota Hilux 4x4' }),
      ),
    );
    expect(renomme).toMatchObject({
      designation: 'Toyota Hilux 4x4',
      amortissements: 725001,
      verrouillee: true,
    });

    await ok(
      api('post', `/comptabilite/pieces/${p.pieceId}/contre-passer`).send({
        date: m('05-31'),
        motif: 'Dotations à reprendre',
      }),
    );
    const apres = await ok(
      api('get', `/comptabilite/immobilisations/${vehicule}`),
    );
    expect(apres).toMatchObject({ amortissements: 0, verrouillee: false });
    const repasse = await ok(
      api('post', '/comptabilite/immobilisations/dotations').send({
        jusqua: m('05'),
        journalId: od,
      }),
    );
    expect(repasse.total).toBe(725001);
    expect(await solde('2845')).toBe(-725001);
  });

  it('reprend un bien déjà amorti en partie : seuls les mois suivis ici se passent', async () => {
    const d = await ok(
      api('post', '/comptabilite/immobilisations').send({
        designation: 'Ordinateurs du bureau',
        compteNumero: '2442',
        compteAmortissementNumero: '2844',
        compteDotationNumero: '6813',
        dateAcquisition: m('01-05'),
        dateMiseEnService: m('01-05'),
        valeurOrigine: 600000,
        dureeMois: 36,
        comptabiliseDepuis: m('04'),
      }),
    );
    ordinateur = d.id;
    expect(d.plan.slice(0, 4).map((l: { etat: string }) => l.etat)).toEqual([
      'avant',
      'avant',
      'avant',
      'a_passer',
    ]);
    const prevision = await ok(
      api('get', `/comptabilite/immobilisations/dotations?jusqua=${m('05')}`),
    );
    expect(prevision.lignes).toEqual([
      expect.objectContaining({
        numero: 'IMM-0002',
        mois: [m('04'), m('05')],
        montant: 33334,
      }),
    ]);
    await ok(
      api('post', '/comptabilite/immobilisations/dotations').send({
        jusqua: m('05'),
        journalId: od,
      }),
    );
    // Les trois premiers mois sont dans les comptes depuis la reprise : 5 mois amortis en tout.
    expect(
      (await ok(api('get', `/comptabilite/immobilisations/${ordinateur}`)))
        .amortissements,
    ).toBe(83335);
  });

  it('cède le véhicule : les dotations jusqu’au mois de la cession, puis la valeur nette et les amortissements sortent', async () => {
    const s = await ok(
      api('post', `/comptabilite/immobilisations/${vehicule}/sortie`).send({
        type: 'cession',
        date: m('08-15'),
        prix: 12000000,
        journalId: od,
        motif: 'Vendu à un particulier',
      }),
    );
    // Six mois amortis (mars à août) : 1 450 002 ; valeur nette 13 049 998.
    expect(s).toMatchObject({ vnc: 13049998, materielASortir: 3 });
    expect(await lignesPiece(s.pieceId)).toEqual([
      ['6813', 725001, 0],
      ['2845', 0, 725001],
      ['2845', 1450002, 0],
      ['812', 13049998, 0],
      ['2451', 0, 14500000],
      ['4852', 12000000, 0],
      ['822', 0, 12000000],
    ]);
    expect(await solde('2451')).toBe(0);
    expect(await solde('2845')).toBe(0);
    expect(await solde('812')).toBe(13049998);

    const d = await ok(api('get', `/comptabilite/immobilisations/${vehicule}`));
    expect(d).toMatchObject({
      statut: 'cedee',
      amortissements: 0,
      vnc: 0,
      sortie: { date: m('08-15'), prix: 12000000 },
    });
    expect(
      (
        await api(
          'post',
          `/comptabilite/immobilisations/${vehicule}/sortie`,
        ).send({
          type: 'rebut',
          date: m('09-01'),
          journalId: od,
          motif: 'Encore',
        })
      ).status,
    ).toBe(409);
    // Plus rien à passer pour le véhicule.
    const prevision = await ok(
      api('get', `/comptabilite/immobilisations/dotations?jusqua=${m('09')}`),
    );
    expect(prevision.lignes.map((l: { numero: string }) => l.numero)).toEqual([
      'IMM-0002',
    ]);
  });

  it('supprime une fiche sans écriture, pas une fiche amortie', async () => {
    const terrain = await ok(
      api('post', '/comptabilite/immobilisations').send({
        designation: 'Terrain saisi par erreur',
        compteNumero: '2211',
        dateAcquisition: m('02-01'),
        dateMiseEnService: m('02-01'),
        valeurOrigine: 5000000,
        dureeMois: null,
      }),
    );
    expect(terrain.plan).toEqual([]);
    expect(
      (await api('delete', `/comptabilite/immobilisations/${ordinateur}`))
        .status,
    ).toBe(409);
    await ok(api('delete', `/comptabilite/immobilisations/${terrain.id}`));
  });

  it('édite le tableau d’amortissement et l’état des immobilisations', async () => {
    const liste = await ok(
      api('get', `/comptabilite/immobilisations?au=${m('09-30')}`),
    );
    expect(
      liste.immobilisations.map((i: { code: string; statut: string }) => [
        i.code,
        i.statut,
      ]),
    ).toEqual([
      ['IMM-0001', 'cedee'],
      ['IMM-0002', 'en_service'],
    ]);
    expect(liste.immobilisations[1]).toMatchObject({
      moisEnRetard: 4,
      amortissements: 83335,
    });
    const tableau = await api(
      'get',
      `/comptabilite/immobilisations/${vehicule}/pdf`,
    );
    expect(tableau.status).toBe(200);
    expect(tableau.headers['content-type']).toContain('application/pdf');
    expect(
      (
        await api(
          'get',
          `/comptabilite/immobilisations/etat/pdf?au=${m('09-30')}`,
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await api(
          'get',
          `/comptabilite/immobilisations/${vehicule}/pdf`,
          tokenLecteur,
        )
      ).status,
    ).toBe(403);
  });
});
