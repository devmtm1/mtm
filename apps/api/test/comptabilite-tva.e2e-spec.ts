process.env.LOGIN_RATE_LIMIT_MAX = '100';

import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createE2eApp, type E2eContext } from './helpers/e2e-app';
import { describeE2e } from './helpers/e2e-database';

/**
 * Comptabilité générale, étape 13 : la TVA et les retenues à la source. L'état du mois se lit sur les comptes 443, 445
 * et 447 ; il doit dire exactement ce que la balance montre pour ces comptes. La liquidation solde la TVA du mois sur la
 * TVA due ou le crédit à reporter, une seule fois par mois.
 */
describeE2e('Comptabilité — TVA et retenues à la source (e2e)', () => {
  let app: INestApplication;
  let context: E2eContext;
  let tokenCompta: string;
  let tokenLecteur: string;
  let od: string;
  let fournisseur: string;

  const PASSWORD = 'MotDePasse-Solide-2026';
  const annee = new Date().getUTCFullYear();
  const MARS = `${annee}-03`;
  const AVRIL = `${annee}-04`;

  const login = async (email: string): Promise<string> => {
    const response = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email, password: PASSWORD });
    expect(response.status).toBe(201);
    return response.body.accessToken as string;
  };
  const api = (methode: 'get' | 'post', chemin: string, token = tokenCompta) =>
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

  type Ligne = {
    compteNumero: string;
    tiersCode?: string;
    sectionCode?: string;
    debit?: number;
    credit?: number;
  };
  /** Une pièce dans le journal OD, validée (ou laissée au brouillard). */
  const piece = async (
    date: string,
    libelle: string,
    lignes: Ligne[],
    valider = true,
  ) => {
    const p = await ok(
      api('post', '/comptabilite/pieces').send({
        journalId: od,
        date,
        libelle,
        reference: null,
        lignes: lignes.map((l) => ({
          compteNumero: l.compteNumero,
          tiersCode: l.tiersCode ?? null,
          sectionCode:
            l.sectionCode ?? (/^[67]/.test(l.compteNumero) ? 'STR' : null),
          debit: String(l.debit ?? 0),
          credit: String(l.credit ?? 0),
        })),
      }),
    );
    if (valider) await ok(api('post', `/comptabilite/pieces/${p.id}/valider`));
    return p.id as string;
  };

  type Etat = {
    comptes: { numero: string; famille: string; tva: number; base: number }[];
    detail: {
      piece: string;
      compteNumero: string;
      base: number;
      tva: number;
    }[];
    synthese: {
      tvaCollectee: number;
      tvaDeductible: number;
      creditAnterieur: number;
      tvaDue: number;
      creditAReporter: number;
    };
    declaration: Record<string, number>;
    retenues: {
      totalRetenu: number;
      totalVerse: number;
      natures: {
        compteNumero: string;
        retenu: number;
        verse: number;
        beneficiaires: {
          tiers: { code: string } | null;
          retenu: number;
          verse: number;
        }[];
      }[];
    };
    brouillard: number;
    precedentLiquide: boolean;
    liquidation: {
      pieceId: string;
      piece: string;
      tvaDue: number;
      creditAReporter: number;
      annulee: boolean;
      aJour: boolean;
    } | null;
    parametres: {
      journalId: string | null;
      compteDue: string | null;
      compteCredit: string | null;
    };
  };
  const etat = (mois: string): Promise<Etat> =>
    ok(api('get', `/comptabilite/tva?mois=${mois}`));

  type Balance = {
    lignes: { cle: string; mouvements: { debit: number; credit: number } }[];
  };
  /** Les mouvements du mois d'un compte, d'après la balance générale. */
  const mouvements = async (mois: string, compte: string) => {
    const [a, m] = mois.split('-').map(Number);
    const fin = new Date(Date.UTC(a, m, 0)).getUTCDate();
    const b = (await ok(
      api('get', `/comptabilite/etats/balance?du=${mois}-01&au=${mois}-${fin}`),
    )) as Balance;
    return (
      b.lignes.find((l) => l.cle === compte)?.mouvements ?? {
        debit: 0,
        credit: 0,
      }
    );
  };

  const liquider = (mois: string, token = tokenCompta, date?: string) =>
    api('post', '/comptabilite/tva/liquidation', token).send({
      mois,
      journalId: od,
      compteDue: '4441',
      compteCredit: '4449',
      ...(date ? { date } : {}),
    });

  beforeAll(async () => {
    context = await createE2eApp();
    app = context.app;
    const { data } = context;
    const roles = {
      compta: await data.seedRoleWithPermissions('comptable_compta13', [
        'comptabilite:consulter',
        'comptabilite:creer',
        'comptabilite:modifier',
        'comptabilite:valider',
        'comptabilite:exporter',
        'comptabilite:administrer',
      ]),
      lecteur: await data.seedRoleWithPermissions('lecteur_compta13', [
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
    fournisseur = (
      await ok(
        api('post', '/comptabilite/tiers/fournisseurs').send({
          nom: 'Plomberie Diallo',
        }),
      )
    ).code;

    // Mars : deux prestations facturées avec TVA, un achat et une immobilisation avec TVA récupérable, une facture
    // de prestataire avec une retenue à la source, et une pièce au brouillard (qui ne compte pas).
    await piece(`${MARS}-05`, 'Mission cadastre', [
      { compteNumero: '5211', debit: 118000 },
      { compteNumero: '7063', credit: 100000 },
      { compteNumero: '4432', credit: 18000 },
    ]);
    await piece(`${MARS}-12`, 'Honoraires de conseil', [
      { compteNumero: '5211', debit: 59000 },
      { compteNumero: '7062', credit: 50000 },
      { compteNumero: '4432', credit: 9000 },
    ]);
    await piece(`${MARS}-15`, 'Facture électricité', [
      { compteNumero: '6052', debit: 50000 },
      { compteNumero: '4454', debit: 9000 },
      { compteNumero: '4011', tiersCode: fournisseur, credit: 59000 },
    ]);
    await piece(`${MARS}-18`, 'Ordinateurs du bureau', [
      { compteNumero: '2441', debit: 200000 },
      { compteNumero: '4451', debit: 36000 },
      { compteNumero: '4011', tiersCode: fournisseur, credit: 236000 },
    ]);
    await piece(`${MARS}-20`, 'Réparation plomberie, retenue à la source', [
      { compteNumero: '6052', debit: 100000 },
      { compteNumero: '4011', tiersCode: fournisseur, credit: 95000 },
      { compteNumero: '4478', credit: 5000 },
    ]);
    await piece(
      `${MARS}-25`,
      'Facture pas encore validée',
      [
        { compteNumero: '5211', debit: 11800 },
        { compteNumero: '7063', credit: 10000 },
        { compteNumero: '4432', credit: 1800 },
      ],
      false,
    );
  });

  afterAll(async () => {
    await context.close();
  });

  it('donne la TVA du mois égale aux mouvements des comptes 443 et 445 de la balance', async () => {
    const e = await etat(MARS);
    expect(e.synthese).toEqual({
      tvaCollectee: 27000,
      tvaDeductible: 45000,
      creditAnterieur: 0,
      tvaDue: 0,
      creditAReporter: 18000,
    });
    for (const c of e.comptes) {
      const m = await mouvements(MARS, c.numero);
      expect(c.tva).toBe(
        c.famille === 'collectee' ? m.credit - m.debit : m.debit - m.credit,
      );
    }
    expect(e.comptes.map((c) => [c.numero, c.tva, c.base])).toEqual([
      ['4432', 27000, 150000],
      ['4451', 36000, 200000],
      ['4454', 9000, 50000],
    ]);
    expect(e.declaration).toMatchObject({
      baseCollectee: 150000,
      tvaCollectee: 27000,
      deductibleImmobilisations: 36000,
      deductibleAutres: 9000,
      creditAReporter: 18000,
    });
    // La pièce au brouillard est signalée, pas comptée.
    expect(e.brouillard).toBe(1);
    expect(e.liquidation).toBeNull();
    expect(e.parametres).toMatchObject({
      journalId: od,
      compteDue: '4441',
      compteCredit: '4449',
    });
  });

  it('regroupe les retenues par nature et par bénéficiaire', async () => {
    const e = await etat(MARS);
    expect(e.retenues.totalRetenu).toBe(5000);
    expect(e.retenues.natures).toEqual([
      expect.objectContaining({
        compteNumero: '4478',
        retenu: 5000,
        verse: 0,
        beneficiaires: [
          expect.objectContaining({
            tiers: expect.objectContaining({ code: fournisseur }),
            retenu: 5000,
          }),
        ],
      }),
    ]);
  });

  it('liquide la TVA une seule fois, dans le mois, avec les bons droits', async () => {
    expect((await liquider(MARS, tokenLecteur)).status).toBe(403);
    expect((await liquider(MARS, tokenCompta, `${AVRIL}-01`)).status).toBe(400);

    const l = await ok(liquider(MARS));
    expect(l).toMatchObject({ tvaDue: 0, creditAReporter: 18000 });
    const lignes = await context.prisma.ligneEcriture.findMany({
      where: { pieceId: l.pieceId },
      orderBy: { ordre: 'asc' },
    });
    expect(
      lignes.map((x) => [x.compteNumero, Number(x.debit), Number(x.credit)]),
    ).toEqual([
      ['4432', 27000, 0],
      ['4451', 0, 36000],
      ['4454', 0, 9000],
      ['4449', 18000, 0],
    ]);
    const p = await context.prisma.pieceComptable.findUniqueOrThrow({
      where: { id: l.pieceId },
    });
    expect(p).toMatchObject({ statut: 'validee', origine: 'liquidation_tva' });

    // La liquidation solde les comptes du mois, mais l'état du mois ne change pas.
    expect(await mouvements(MARS, '4432')).toEqual({
      debit: 27000,
      credit: 27000,
    });
    const e = await etat(MARS);
    expect(e.synthese.tvaCollectee).toBe(27000);
    expect(e.liquidation).toMatchObject({
      piece: l.numero,
      creditAReporter: 18000,
      annulee: false,
      aJour: true,
    });

    expect((await liquider(MARS)).status).toBe(409);
  });

  it('impute le crédit du mois précédent et compte les retenues versées', async () => {
    await piece(`${AVRIL}-08`, 'Mission bornage', [
      { compteNumero: '5211', debit: 236000 },
      { compteNumero: '7063', credit: 200000 },
      { compteNumero: '4432', credit: 36000 },
    ]);
    await piece(`${AVRIL}-15`, 'Versement de la retenue de mars', [
      { compteNumero: '4478', debit: 5000 },
      { compteNumero: '5211', credit: 5000 },
    ]);
    const e = await etat(AVRIL);
    expect(e.synthese).toEqual({
      tvaCollectee: 36000,
      tvaDeductible: 0,
      creditAnterieur: 18000,
      tvaDue: 18000,
      creditAReporter: 0,
    });
    expect(e.precedentLiquide).toBe(true);
    expect(e.retenues).toMatchObject({ totalRetenu: 0, totalVerse: 5000 });
    expect(e.retenues.natures[0].beneficiaires[0].tiers).toBeNull();
  });

  it('signale une pièce passée après la liquidation, et se refait après contre-passation', async () => {
    await piece(`${MARS}-28`, 'Facture oubliée', [
      { compteNumero: '5211', debit: 11800 },
      { compteNumero: '7063', credit: 10000 },
      { compteNumero: '4432', credit: 1800 },
    ]);
    const avant = await etat(MARS);
    expect(avant.synthese.tvaCollectee).toBe(28800);
    expect(avant.liquidation?.aJour).toBe(false);

    await ok(
      api(
        'post',
        `/comptabilite/pieces/${avant.liquidation!.pieceId}/contre-passer`,
      ).send({
        date: `${MARS}-31`,
        motif: 'Facture oubliée à reprendre',
      }),
    );
    const annulee = await etat(MARS);
    expect(annulee.liquidation).toMatchObject({ annulee: true });
    // La contre-passation ne compte pas non plus dans la TVA du mois.
    expect(annulee.synthese.tvaCollectee).toBe(28800);

    const refaite = await ok(liquider(MARS));
    expect(refaite).toMatchObject({ tvaDue: 0, creditAReporter: 16200 });
    expect((await etat(MARS)).liquidation).toMatchObject({
      annulee: false,
      aJour: true,
    });
    expect(await context.prisma.liquidationTva.count()).toBe(1);

    // Le crédit reporté sur avril suit : 18 000 − 18 000 + 16 200.
    expect((await etat(AVRIL)).synthese).toMatchObject({
      creditAnterieur: 16200,
      tvaDue: 19800,
    });
  });

  it('édite l’état en PDF et en Excel, pour qui a le droit d’exporter', async () => {
    const pdf = await api('get', `/comptabilite/tva/pdf?mois=${MARS}`);
    expect(pdf.status).toBe(200);
    expect(pdf.headers['content-type']).toContain('application/pdf');
    const excel = await api('get', `/comptabilite/tva/excel?mois=${MARS}`);
    expect(excel.status).toBe(200);
    expect(excel.headers['content-type']).toContain('spreadsheetml');
    expect(
      (await api('get', `/comptabilite/tva/pdf?mois=${MARS}`, tokenLecteur))
        .status,
    ).toBe(403);
    expect((await api('get', '/comptabilite/tva?mois=2026-13')).status).toBe(
      400,
    );
  });
});
