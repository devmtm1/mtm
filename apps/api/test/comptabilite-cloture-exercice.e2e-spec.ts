process.env.LOGIN_RATE_LIMIT_MAX = '100';

import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createE2eApp, type E2eContext } from './helpers/e2e-app';
import { describeE2e } from './helpers/e2e-database';

/**
 * Comptabilité générale, étape 16 : la clôture de l'exercice. L'exercice N (l'an dernier) a des honoraires, deux
 * factures d'électricité (l'une réglée et lettrée, l'autre non) et deux régularisations (une charge à payer, un produit
 * constaté d'avance). Tant qu'il est ouvert, N+1 tourne avec des à-nouveaux provisoires. La clôture est refusée tant
 * qu'un mois est ouvert ; une fois faite, les à-nouveaux de N+1 égalent le bilan de clôture de N, les régularisations
 * sont extournées au 1er janvier, et N refuse toute écriture. Le résultat s'affecte ensuite, une seule fois.
 */
describeE2e('Comptabilité — clôture de l’exercice (e2e)', () => {
  let app: INestApplication;
  let context: E2eContext;
  let token: string;
  let od: string;
  let exerciceN: string;
  let exerciceN1: string;
  let frs: string;

  const PASSWORD = 'MotDePasse-Solide-2026';
  const annee = new Date().getUTCFullYear();
  const N = annee - 1;
  const n = (mmjj: string) => `${N}-${mmjj}`;
  const n1 = (mmjj: string) => `${annee}-${mmjj}`;

  const api = (methode: 'get' | 'post', chemin: string) =>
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
  const piece = async (
    date: string,
    libelle: string,
    lignes: Array<Record<string, string>>,
  ) => {
    const p = await ok(
      api('post', '/comptabilite/pieces').send({
        journalId: od,
        date,
        libelle,
        lignes,
      }),
    );
    await ok(api('post', `/comptabilite/pieces/${p.id}/valider`));
    return p.id as string;
  };
  type Sens = { debit: number; credit: number };
  type Balance = {
    periode: { aNouveauxProvisoires: { code: string } | null };
    lignes: { cle: string; ouverture: Sens; solde: Sens }[];
  };
  const balance = async (du: string, au: string, exerciceId?: string) =>
    (await ok(
      api(
        'get',
        `/comptabilite/etats/balance?du=${du}&au=${au}${exerciceId ? `&exerciceId=${exerciceId}` : ''}`,
      ),
    )) as Balance;
  const ouverture = (b: Balance, compte: string) => {
    const l = b.lignes.find((x) => x.cle === compte);
    return l ? l.ouverture.debit - l.ouverture.credit : 0;
  };

  beforeAll(async () => {
    context = await createE2eApp();
    app = context.app;
    const { data } = context;
    const role = await data.seedRoleWithPermissions('comptable_compta16', [
      'comptabilite:consulter',
      'comptabilite:creer',
      'comptabilite:modifier',
      'comptabilite:valider',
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

    await ok(api('post', '/comptabilite/comptes/completer'));
    await ok(api('post', '/comptabilite/journaux/usuels'));
    await ok(api('post', '/comptabilite/sections/usuelles'));
    for (const a of [N, annee])
      await ok(
        api('post', '/comptabilite/exercices').send({
          debut: `${a}-01-01`,
          fin: `${a}-12-31`,
        }),
      );
    const exercices = await context.prisma.exerciceComptable.findMany({
      orderBy: { debut: 'asc' },
    });
    [exerciceN, exerciceN1] = exercices.map((e) => e.id);
    od = (
      await context.prisma.journalComptable.findUniqueOrThrow({
        where: { code: 'OD' },
      })
    ).id;
    await ok(
      api('post', '/comptabilite/tiers/fournisseurs').send({ nom: 'Senelec' }),
    );
    frs = (
      await context.prisma.compteTiers.findFirstOrThrow({
        where: { type: 'fournisseur' },
      })
    ).code;

    // L'exercice N : 1 000 000 d'honoraires encaissés, deux factures d'électricité, la première réglée.
    await piece(n('03-10'), 'Honoraires de gestion', [
      { compteNumero: '5211', debit: '1000000', credit: '0' },
      {
        compteNumero: '7061',
        sectionCode: 'LOC',
        debit: '0',
        credit: '1000000',
      },
    ]);
    const facture = await piece(n('05-20'), 'Senelec — mai', [
      {
        compteNumero: '6052',
        sectionCode: 'STR',
        debit: '200000',
        credit: '0',
      },
      { compteNumero: '4011', tiersCode: frs, debit: '0', credit: '200000' },
    ]);
    const reglement = await piece(n('06-05'), 'Règlement Senelec', [
      { compteNumero: '4011', tiersCode: frs, debit: '200000', credit: '0' },
      { compteNumero: '5211', debit: '0', credit: '200000' },
    ]);
    await piece(n('11-20'), 'Senelec — novembre', [
      {
        compteNumero: '6052',
        sectionCode: 'STR',
        debit: '150000',
        credit: '0',
      },
      { compteNumero: '4011', tiersCode: frs, debit: '0', credit: '150000' },
    ]);
    const lignes = await context.prisma.ligneEcriture.findMany({
      where: { pieceId: { in: [facture, reglement] }, compteNumero: '4011' },
    });
    await ok(
      api('post', '/comptabilite/lettrage').send({
        ligneIds: lignes.map((l) => l.id),
      }),
    );
  });

  afterAll(async () => {
    await context.close();
  });

  it('écrit les régularisations au brouillard au dernier jour, et refuse un compte de la mauvaise classe', async () => {
    expect(
      (
        await api(
          'post',
          '/comptabilite/cloture-exercice/regularisations',
        ).send({
          exerciceId: exerciceN,
          type: 'charge_a_payer',
          journalId: od,
          compteGestion: '7061',
          montant: '50000',
          libelle: 'Erreur de compte',
        })
      ).body.message,
    ).toMatch(/classe 6/);

    const cap = await ok(
      api('post', '/comptabilite/cloture-exercice/regularisations').send({
        exerciceId: exerciceN,
        type: 'charge_a_payer',
        journalId: od,
        compteGestion: '6052',
        montant: '50000',
        libelle: 'Électricité de décembre',
        tiersCode: frs,
        sectionCode: 'STR',
      }),
    );
    const pca = await ok(
      api('post', '/comptabilite/cloture-exercice/regularisations').send({
        exerciceId: exerciceN,
        type: 'produit_constate_avance',
        journalId: od,
        compteGestion: '7061',
        montant: '100000',
        libelle: 'Honoraires de janvier perçus en décembre',
        sectionCode: 'LOC',
      }),
    );
    const p = await context.prisma.pieceComptable.findUniqueOrThrow({
      where: { id: cap.id },
      include: { lignes: { orderBy: { ordre: 'asc' } } },
    });
    expect(p).toMatchObject({
      statut: 'brouillard',
      origine: 'regularisation',
      aExtourner: true,
    });
    expect(p.date.toISOString().slice(0, 10)).toBe(n('12-31'));
    expect(
      p.lignes.map((l) => [l.compteNumero, Number(l.debit), Number(l.credit)]),
    ).toEqual([
      ['6052', 50000, 0],
      ['4081', 0, 50000],
    ]);
    for (const id of [cap.id, pca.id])
      await ok(api('post', `/comptabilite/pieces/${id}/valider`));
  });

  it('fait tourner N+1 avec des à-nouveaux provisoires, résultat compris', async () => {
    const b = await balance(n1('01-01'), n1('01-31'));
    expect(b.periode.aNouveauxProvisoires?.code).toBe(String(N));
    expect(ouverture(b, '5211')).toBe(800000);
    expect(ouverture(b, '4011')).toBe(-150000);
    expect(ouverture(b, '4081')).toBe(-50000);
    expect(ouverture(b, '477')).toBe(-100000);
    // Produits 900 000, charges 400 000 : un bénéfice de 500 000.
    expect(ouverture(b, '131')).toBe(-500000);
    expect(ouverture(b, '6052')).toBe(0);
  });

  it('refuse de clôturer tant qu’un mois est ouvert', async () => {
    const s = await ok(api('get', '/comptabilite/cloture-exercice'));
    expect(s.exercice.id).toBe(exerciceN);
    expect(s.resultat).toMatchObject({
      charges: 400000,
      produits: 900000,
      resultat: 500000,
      definitif: false,
    });
    expect(
      Object.fromEntries(
        s.controles.map((c: { code: string; etat: string }) => [
          c.code,
          c.etat,
        ]),
      ),
    ).toEqual({
      precedent: 'ok',
      mois: 'bloquant',
      brouillard: 'ok',
      reports: 'ok',
      suivant: 'ok',
    });
    expect(s.peutCloturer).toBe(false);
    expect(s.regularisations).toHaveLength(2);

    const refus = await api(
      'post',
      `/comptabilite/exercices/${exerciceN}/cloturer`,
    );
    expect(refus.status).toBe(400);
    expect(refus.body.message).toBe(
      `Clôturez d’abord les mois de janvier ${N}, février ${N}, mars ${N}, avril ${N}, mai ${N}, juin ${N}, juillet ${N}, août ${N}, septembre ${N}, octobre ${N}, novembre ${N} et décembre ${N}.`,
    );
  });

  it('clôture N : à-nouveaux de N+1 égaux au bilan de clôture, extournes au 1er janvier, soldes de janvier recalculés', async () => {
    // Les mois de N (leurs contrôles sont ceux de l'étape 15), et janvier N+1 déjà clôturé avec ses soldes gardés.
    await context.prisma.periodeComptable.updateMany({
      where: { exerciceId: exerciceN },
      data: { statut: 'cloturee' },
    });
    await context.prisma.periodeComptable.updateMany({
      where: { exerciceId: exerciceN1, numero: 1 },
      data: { statut: 'cloturee', soldesGardesLe: new Date() },
    });
    const avant = await balance(n1('01-01'), n1('01-31'));

    const s = await ok(api('get', '/comptabilite/cloture-exercice'));
    expect(s.peutCloturer).toBe(true);
    const r = await ok(
      api('post', `/comptabilite/exercices/${exerciceN}/cloturer`),
    );
    expect(r).toMatchObject({ resultat: 500000, extournes: 2 });
    expect(r.message).toMatch(/bénéfice de 500 000 F/);

    const an = await context.prisma.pieceComptable.findFirstOrThrow({
      where: { exerciceId: exerciceN1, origine: 'a_nouveaux' },
      include: {
        lignes: { orderBy: { ordre: 'asc' }, include: { tiers: true } },
      },
    });
    expect(an.statut).toBe('validee');
    expect(an.date.toISOString().slice(0, 10)).toBe(n1('01-01'));
    expect(
      an.lignes.map((l) => [
        l.compteNumero,
        l.tiers?.code ?? null,
        Number(l.debit),
        Number(l.credit),
      ]),
    ).toEqual([
      ['477', null, 0, 100000],
      ['5211', null, 800000, 0],
      ['4011', frs, 0, 150000],
      ['4081', frs, 0, 50000],
      ['131', null, 0, 500000],
    ]);
    // La facture lettrée et son règlement ne passent pas ; la facture ouverte passe seule, avec son libellé.
    expect(an.lignes[2].libelle).toBe('Senelec — novembre');

    const extournes = await context.prisma.pieceComptable.findMany({
      where: { exerciceId: exerciceN1, origine: 'extourne' },
      include: { lignes: { orderBy: { ordre: 'asc' } } },
    });
    expect(extournes).toHaveLength(2);
    expect(
      extournes
        .flatMap((p) => p.lignes)
        .map((l) => [l.compteNumero, Number(l.debit), Number(l.credit)])
        .sort(),
    ).toEqual(
      [
        ['4081', 50000, 0],
        ['6052', 0, 50000],
        ['477', 100000, 0],
        ['7061', 0, 100000],
      ].sort(),
    );

    const exercice = await context.prisma.exerciceComptable.findUniqueOrThrow({
      where: { id: exerciceN },
    });
    expect(exercice.statut).toBe('cloture');
    expect(Number(exercice.resultat)).toBe(500000);
    expect(exercice.aNouveauxPieceId).toBe(an.id);

    // Les à-nouveaux écrits égalent les provisoires ; les extournes du 1er janvier soldent 4081 et 477.
    const apres = await balance(n1('01-02'), n1('01-31'));
    expect(apres.periode.aNouveauxProvisoires).toBeNull();
    for (const compte of ['5211', '4011', '131'])
      expect(ouverture(apres, compte)).toBe(ouverture(avant, compte));
    expect(ouverture(apres, '4081')).toBe(0);
    expect(ouverture(apres, '477')).toBe(0);

    // Février part des soldes gardés de janvier, recalculés avec les à-nouveaux et les extournes.
    const fevrier = await balance(n1('02-01'), n1('02-28'));
    expect(ouverture(fevrier, '5211')).toBe(800000);
    expect(ouverture(fevrier, '131')).toBe(-500000);
    expect(ouverture(fevrier, '4081')).toBe(0);
    expect(ouverture(fevrier, '6052')).toBe(-50000);
  });

  it('un exercice clôturé refuse toute écriture et ne se clôture pas deux fois', async () => {
    const refus = await api('post', '/comptabilite/pieces').send({
      journalId: od,
      date: n('12-15'),
      libelle: 'Trop tard',
      lignes: [
        {
          compteNumero: '6052',
          sectionCode: 'STR',
          debit: '1000',
          credit: '0',
        },
        { compteNumero: '5211', debit: '0', credit: '1000' },
      ],
    });
    expect(refus.status).toBe(400);
    expect(refus.body.message).toMatch(/clôturé/);
    expect(
      (
        await api(
          'post',
          '/comptabilite/cloture-exercice/regularisations',
        ).send({
          exerciceId: exerciceN,
          type: 'charge_a_payer',
          journalId: od,
          compteGestion: '6052',
          montant: '1000',
          libelle: 'Trop tard',
          tiersCode: frs,
        })
      ).status,
    ).toBe(400);
    const deux = await api(
      'post',
      `/comptabilite/exercices/${exerciceN}/cloturer`,
    );
    expect(deux.status).toBe(400);
    expect(deux.body.message).toBe(`L’exercice ${N} est déjà clôturé.`);
  });

  it('affecte le résultat une seule fois, pour son montant exact', async () => {
    const faux = await api(
      'post',
      `/comptabilite/exercices/${exerciceN}/affectation`,
    ).send({
      journalId: od,
      date: n1('03-15'),
      lignes: [{ compteNumero: '121', montant: '400000' }],
    });
    expect(faux.status).toBe(400);
    expect(faux.body.message).toBe(
      'L’affectation (400 000 F) doit égaler le résultat (500 000 F).',
    );

    const aff = await ok(
      api('post', `/comptabilite/exercices/${exerciceN}/affectation`).send({
        journalId: od,
        date: n1('03-15'),
        lignes: [
          { compteNumero: '111', montant: '50000' },
          { compteNumero: '121', montant: '450000' },
        ],
      }),
    );
    expect(aff.numero).toMatch(/^OD-/);
    const b = await balance(n1('03-16'), n1('03-31'));
    expect(ouverture(b, '131')).toBe(0);
    expect(ouverture(b, '111')).toBe(-50000);
    expect(ouverture(b, '121')).toBe(-450000);

    const encore = await api(
      'post',
      `/comptabilite/exercices/${exerciceN}/affectation`,
    ).send({
      journalId: od,
      date: n1('03-15'),
      lignes: [{ compteNumero: '121', montant: '500000' }],
    });
    expect(encore.status).toBe(400);
    expect(encore.body.message).toMatch(/déjà affecté/);

    const s = await ok(
      api('get', `/comptabilite/cloture-exercice?exerciceId=${exerciceN}`),
    );
    expect(s.exercice.statut).toBe('cloture');
    expect(s.resultat).toMatchObject({ resultat: 500000, definitif: true });
    expect(s.aNouveaux.numero).toMatch(/^AN-/);
    expect(s.affectation.numero).toBe(aff.numero);
    expect(s.peutAffecter).toBe(false);
    expect(s.controles).toEqual([]);
  });

  it('l’exercice d’après reçoit à son tour les à-nouveaux provisoires de N+1', async () => {
    const n2 = await ok(
      api('post', '/comptabilite/exercices').send({
        debut: `${annee + 1}-01-01`,
        fin: `${annee + 1}-12-31`,
      }),
    );
    const b = await balance(
      `${annee + 1}-01-01`,
      `${annee + 1}-01-31`,
      n2.id as string,
    );
    expect(b.periode.aNouveauxProvisoires?.code).toBe(String(annee));
    expect(ouverture(b, '5211')).toBe(800000);
    // Le résultat de N+1 : les extournes (+50 000 sur la charge, +100 000 sur le produit).
    expect(ouverture(b, '131')).toBe(-150000);
    expect(ouverture(b, '121')).toBe(-450000);
  });
});
