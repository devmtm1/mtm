process.env.LOGIN_RATE_LIMIT_MAX = '100';

import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createE2eApp, type E2eContext } from './helpers/e2e-app';
import { describeE2e } from './helpers/e2e-database';

/**
 * Comptabilité générale, étape 17 : les états financiers. L'exercice N (l'an dernier) : un apport en capital, un
 * véhicule et sa dotation, des honoraires avec leur TVA, un loyer de bureau. Le bilan s'équilibre, le résultat du
 * compte de résultat est celui du bilan, les flux retombent sur la trésorerie du bilan, et aucun compte mouvementé
 * n'est sans rubrique. N+1 reprend N en colonne précédente ; les états de N clôturé s'archivent une fois, avec leur
 * empreinte.
 */
describeE2e('Comptabilité — états financiers (e2e)', () => {
  let app: INestApplication;
  let context: E2eContext;
  let token: string;
  let od: string;
  let exerciceN: string;
  let exerciceN1: string;

  const PASSWORD = 'MotDePasse-Solide-2026';
  const annee = new Date().getUTCFullYear();
  const N = annee - 1;
  const n = (mmjj: string) => `${N}-${mmjj}`;

  const api = (methode: 'get' | 'post' | 'patch', chemin: string) =>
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
  };

  type Ligne = { code: string; montant: number; precedent: number | null };
  type Etats = {
    definitif: boolean;
    precedent: { code: string } | null;
    bilan: {
      actif: {
        code: string;
        brut: number;
        amortissements: number;
        net: number;
        precedent: number | null;
      }[];
      passif: Ligne[];
    };
    resultat: Ligne[];
    flux: Ligne[];
    notes: { immobilisations: { code: string; augmentations: number }[] };
    controles: {
      equilibre: { actif: number; passif: number; juste: boolean };
      resultat: {
        compteDeResultat: number;
        bilan: number;
        comptes: number;
        juste: boolean;
      };
      tresorerie: {
        flux: number;
        bilan: number;
        nonVentile: number;
        juste: boolean;
      };
      sansRubrique: unknown[];
    };
    archive: { empreinte: string; intacte: boolean } | null;
  };
  const etats = async (exerciceId: string, au?: string) =>
    (await ok(
      api(
        'get',
        `/comptabilite/etats-financiers?exerciceId=${exerciceId}${au ? `&au=${au}` : ''}`,
      ),
    )) as Etats;
  const ligne = (lignes: Ligne[], code: string) =>
    lignes.find((l) => l.code === code)!;
  const actif = (e: Etats, code: string) =>
    e.bilan.actif.find((l) => l.code === code)!;

  beforeAll(async () => {
    context = await createE2eApp();
    app = context.app;
    const { data } = context;
    const role = await data.seedRoleWithPermissions('comptable_compta17', [
      'comptabilite:consulter',
      'comptabilite:creer',
      'comptabilite:modifier',
      'comptabilite:valider',
      'comptabilite:administrer',
      'comptabilite:exporter',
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

    await piece(n('01-05'), 'Apport en capital', [
      { compteNumero: '5211', debit: '5000000', credit: '0' },
      { compteNumero: '1013', debit: '0', credit: '5000000' },
    ]);
    await piece(n('02-01'), 'Achat d’un véhicule', [
      { compteNumero: '2451', debit: '3000000', credit: '0' },
      { compteNumero: '5211', debit: '0', credit: '3000000' },
    ]);
    await piece(n('03-10'), 'Honoraires de gestion', [
      { compteNumero: '5211', debit: '1180000', credit: '0' },
      {
        compteNumero: '7061',
        sectionCode: 'LOC',
        debit: '0',
        credit: '1000000',
      },
      { compteNumero: '4431', debit: '0', credit: '180000' },
    ]);
    await piece(n('06-15'), 'Loyer du bureau', [
      {
        compteNumero: '6222',
        sectionCode: 'STR',
        debit: '300000',
        credit: '0',
      },
      { compteNumero: '5211', debit: '0', credit: '300000' },
    ]);
    await piece(n('12-31'), 'Dotation aux amortissements', [
      {
        compteNumero: '6813',
        sectionCode: 'STR',
        debit: '600000',
        credit: '0',
      },
      { compteNumero: '2845', debit: '0', credit: '600000' },
    ]);
  });

  afterAll(async () => {
    await context.close();
  });

  it('équilibre le bilan, porte le résultat du compte de résultat et retombe sur la trésorerie par les flux', async () => {
    const e = await etats(exerciceN);
    expect(e.definitif).toBe(false);
    expect(e.precedent).toBeNull();
    expect(e.controles.equilibre).toMatchObject({
      actif: 5_280_000,
      passif: 5_280_000,
      juste: true,
    });
    expect(e.controles.resultat).toMatchObject({
      compteDeResultat: 100_000,
      bilan: 100_000,
      comptes: 100_000,
      juste: true,
    });
    expect(e.controles.tresorerie).toMatchObject({
      flux: 2_880_000,
      bilan: 2_880_000,
      nonVentile: 0,
      juste: true,
    });
    expect(e.controles.sansRubrique).toEqual([]);

    expect(actif(e, 'AN')).toMatchObject({
      brut: 3_000_000,
      amortissements: 600_000,
      net: 2_400_000,
    });
    expect(actif(e, 'BS').net).toBe(2_880_000);
    expect(ligne(e.bilan.passif, 'CA').montant).toBe(5_000_000);
    expect(ligne(e.bilan.passif, 'CJ').montant).toBe(100_000);
    expect(ligne(e.bilan.passif, 'DK').montant).toBe(180_000);
    expect(ligne(e.resultat, 'XB').montant).toBe(1_000_000);
    expect(ligne(e.resultat, 'RH').montant).toBe(-300_000);
    expect(ligne(e.resultat, 'XD').montant).toBe(700_000);
    expect(ligne(e.resultat, 'RL').montant).toBe(-600_000);
    expect(ligne(e.resultat, 'XI').montant).toBe(100_000);
    expect(ligne(e.flux, 'FA').montant).toBe(700_000);
    expect(ligne(e.flux, 'FG').montant).toBe(-3_000_000);
    expect(ligne(e.flux, 'FK').montant).toBe(5_000_000);
    expect(ligne(e.flux, 'ZH').montant).toBe(2_880_000);
    expect(e.flux.find((l) => l.code === 'FZ')).toBeUndefined();
    expect(
      e.notes.immobilisations.find((l) => l.code === 'AN')?.augmentations,
    ).toBe(3_000_000);
  });

  it('arrête les états à une date de l’exercice', async () => {
    const e = await etats(exerciceN, n('06-30'));
    expect(ligne(e.resultat, 'XI').montant).toBe(700_000);
    expect(e.controles.equilibre.juste).toBe(true);
    expect(e.controles.tresorerie.juste).toBe(true);
  });

  it('suit la rubrique imposée par la fiche du compte, et refuse une rubrique de l’autre état', async () => {
    const refus = await api('patch', '/comptabilite/comptes/4431').send({
      rubrique: 'RH',
    });
    expect(refus.status).toBe(400);
    expect(refus.body.message).toMatch(/rubrique du bilan/);

    const fiche = await ok(
      api('patch', '/comptabilite/comptes/4431').send({ rubrique: 'bj/dm' }),
    );
    expect(fiche).toMatchObject({
      rubrique: 'BJ/DM',
      rubriqueReferentiel: 'BJ/DK',
    });
    const e = await etats(exerciceN);
    expect(ligne(e.bilan.passif, 'DM').montant).toBe(180_000);
    expect(ligne(e.bilan.passif, 'DK').montant).toBe(0);
    expect(e.controles.equilibre.juste).toBe(true);

    await ok(api('patch', '/comptabilite/comptes/4431').send({ rubrique: '' }));
    expect(ligne((await etats(exerciceN)).bilan.passif, 'DK').montant).toBe(
      180_000,
    );
  });

  it('montre N en colonne précédente de N+1, avec des à-nouveaux provisoires puis définitifs identiques', async () => {
    const provisoires = await etats(exerciceN1);
    expect(provisoires.precedent?.code).toBe(String(N));
    expect(ligne(provisoires.flux, 'ZA').montant).toBe(2_880_000);
    expect(actif(provisoires, 'AN')).toMatchObject({
      net: 2_400_000,
      precedent: 2_400_000,
    });
    expect(ligne(provisoires.bilan.passif, 'CJ')).toMatchObject({
      montant: 100_000,
      precedent: 100_000,
    });
    expect(provisoires.controles.equilibre.juste).toBe(true);

    await context.prisma.periodeComptable.updateMany({
      where: { exerciceId: exerciceN },
      data: { statut: 'cloturee' },
    });
    await ok(api('post', `/comptabilite/exercices/${exerciceN}/cloturer`));

    const definitifs = await etats(exerciceN1);
    expect(definitifs.bilan).toEqual(provisoires.bilan);
    expect(ligne(definitifs.flux, 'ZA').montant).toBe(2_880_000);
    expect(definitifs.controles.tresorerie.juste).toBe(true);
    // Le résultat de N reste dans CJ (131) tant qu'il n'est pas affecté ; celui de N+1 est nul.
    expect(definitifs.controles.resultat).toMatchObject({
      compteDeResultat: 0,
      juste: true,
    });
  });

  it('archive une fois les états définitifs de N clôturé, avec une empreinte vérifiée à chaque lecture', async () => {
    const ouvert = await api(
      'post',
      `/comptabilite/exercices/${exerciceN1}/etats-financiers/archiver`,
    );
    expect(ouvert.status).toBe(400);
    expect(ouvert.body.message).toMatch(/Clôturez d’abord/);

    const e = (await ok(
      api(
        'post',
        `/comptabilite/exercices/${exerciceN}/etats-financiers/archiver`,
      ),
    )) as Etats;
    expect(e.definitif).toBe(true);
    expect(e.archive?.empreinte).toMatch(/^[0-9a-f]{64}$/);
    expect(e.archive?.intacte).toBe(true);
    expect(ligne(e.resultat, 'XI').montant).toBe(100_000);

    const encore = await api(
      'post',
      `/comptabilite/exercices/${exerciceN}/etats-financiers/archiver`,
    );
    expect(encore.status).toBe(409);

    const x = await api(
      'get',
      `/comptabilite/etats-financiers/export?exerciceId=${exerciceN}`,
    )
      .buffer(true)
      .parse((r, fin) => {
        const morceaux: Buffer[] = [];
        r.on('data', (m: Buffer) => morceaux.push(m));
        r.on('end', () => fin(null, Buffer.concat(morceaux)));
      });
    expect(x.status).toBe(200);
    expect(x.headers['content-type']).toMatch(/spreadsheetml/);
    expect((x.body as Buffer).subarray(0, 2).toString()).toBe('PK');

    // Un contenu retouché en base ne correspond plus à son empreinte.
    await context.prisma.etatsFinanciersArchive.update({
      where: { exerciceId: exerciceN },
      data: {
        contenu: JSON.stringify({
          ...JSON.parse(JSON.stringify(e)),
          archive: undefined,
          definitif: true,
          x: 1,
        }),
      },
    });
    expect((await etats(exerciceN)).archive?.intacte).toBe(false);
  });
});
