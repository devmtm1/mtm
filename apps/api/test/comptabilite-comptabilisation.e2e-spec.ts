process.env.LOGIN_RATE_LIMIT_MAX = '100';

import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { deposerEvenement } from '../src/modules/comptabilite/evenements.depot';
import { createE2eApp, type E2eContext } from './helpers/e2e-app';
import { describeE2e } from './helpers/e2e-database';

/**
 * Comptabilité générale, étape 7 : le moteur de comptabilisation. Une opération validée dans Finances devient une
 * pièce au brouillard, une seule fois ; une catégorie sans compte va en erreur au lieu d'être perdue ; une annulation
 * produit une contre-passation ; les pièces proposées se valident en lot.
 */
describeE2e('Comptabilité — moteur de comptabilisation (e2e)', () => {
  let app: INestApplication;
  let context: E2eContext;
  let tokenSaisie: string;
  let tokenCompta: string;
  let tokenDg: string;
  let tokenLecteur: string;
  let caisse: string;
  let banque: string;

  const PASSWORD = 'MotDePasse-Solide-2026';
  const aujourdhui = new Date().toISOString().slice(0, 10);
  const annee = aujourdhui.slice(0, 4);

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
    token: string,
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

  type Evenement = {
    id: string;
    statut: string;
    erreur: string | null;
    pieceId: string | null;
    source: { type: string; numero: string | null };
  };
  type Tableau = {
    compteurs: Record<string, number>;
    pieces: Array<{
      id: string;
      reference: string | null;
      contrePassation: boolean;
      source: { numero: string | null } | null;
    }>;
    evenements: Evenement[];
  };
  type Piece = {
    id: string;
    statut: string;
    origine?: string;
    journal: { code: string };
    contrePasseDe: { id: string } | null;
    lignes: Array<{
      compteNumero: string;
      debit: number;
      credit: number;
      section: { code: string } | null;
    }>;
  };

  /** Une opération saisie, validée par une autre personne ; renvoie son id. */
  const operationValidee = async (corps: Record<string, unknown>) => {
    const creee = await ok(
      api('post', '/finances/operations', tokenSaisie).send({
        activite: 'general',
        date: aujourdhui,
        modePaiement: 'especes',
        ...corps,
      }),
    );
    await ok(
      api('post', `/finances/operations/${creee.id}/valider`, tokenCompta),
    );
    return creee.id as string;
  };
  const traiter = () =>
    ok(api('post', '/comptabilite/a-comptabiliser/traiter', tokenCompta));
  const tableau = async () =>
    (await ok(
      api('get', '/comptabilite/a-comptabiliser', tokenLecteur),
    )) as Tableau;
  const evenementDe = (sourceId: string) =>
    context.prisma.evenementComptable.findFirstOrThrow({ where: { sourceId } });
  const piece = async (id: string) =>
    (await ok(api('get', `/comptabilite/pieces/${id}`, tokenLecteur))) as Piece;

  beforeAll(async () => {
    context = await createE2eApp();
    app = context.app;
    const { data } = context;
    const roles = {
      saisie: await data.seedRoleWithPermissions('saisie_compta7', [
        'finances:consulter',
        'finances:creer',
        'finances:modifier',
      ]),
      compta: await data.seedRoleWithPermissions('comptable_compta7', [
        'finances:consulter',
        'finances:valider',
        'comptabilite:consulter',
        'comptabilite:creer',
        'comptabilite:modifier',
        'comptabilite:valider',
        'comptabilite:administrer',
      ]),
      dg: await data.seedRoleWithPermissions('dg_compta7', [
        'finances:consulter',
        'finances:valider',
        'finances:autoriser',
        'finances:administrer',
      ]),
      lecteur: await data.seedRoleWithPermissions('lecteur_compta7', [
        'comptabilite:consulter',
      ]),
    };
    for (const [email, role] of [
      ['saisie@mtm.sn', roles.saisie],
      ['comptable@mtm.sn', roles.compta],
      ['dg@mtm.sn', roles.dg],
      ['lecteur@mtm.sn', roles.lecteur],
    ] as const) {
      const user = await data.seedUser({ email, password: PASSWORD });
      await data.linkUserRole(user.id, role.id);
    }
    tokenSaisie = await login('saisie@mtm.sn');
    tokenCompta = await login('comptable@mtm.sn');
    tokenDg = await login('dg@mtm.sn');
    tokenLecteur = await login('lecteur@mtm.sn');

    await context.prisma.systemSetting.upsert({
      where: { key: 'finances.justificatifObligatoire' },
      update: { value: false },
      create: { key: 'finances.justificatifObligatoire', value: false },
    });

    await ok(api('post', '/comptabilite/comptes/completer', tokenCompta));
    await ok(api('post', '/comptabilite/journaux/usuels', tokenCompta));
    await ok(api('post', '/comptabilite/sections/usuelles', tokenCompta));
    await ok(
      api('post', '/comptabilite/exercices', tokenCompta).send({
        debut: `${annee}-01-01`,
        fin: `${annee}-12-31`,
      }),
    );
    caisse = (
      await ok(
        api('post', '/finances/comptes', tokenDg).send({
          code: 'CAISSE',
          nom: 'Caisse siège',
          type: 'caisse',
          modes: ['especes'],
          dateSoldeInitial: '2020-01-01',
        }),
      )
    ).id;
    banque = (
      await ok(
        api('post', '/finances/comptes', tokenDg).send({
          code: 'BANQUE',
          nom: 'Banque CBAO',
          type: 'banque',
          modes: ['virement'],
          dateSoldeInitial: '2020-01-01',
        }),
      )
    ).id;
    // Les rattachements de l'étape 3 : chaque trésorerie à son compte de classe 5 (et son journal), une catégorie à
    // son compte de charge.
    await ok(
      api(
        'post',
        `/comptabilite/rattachements/tresorerie/${caisse}`,
        tokenCompta,
      ).send({
        compteNumero: '5711',
      }),
    );
    await ok(
      api(
        'post',
        `/comptabilite/rattachements/tresorerie/${banque}`,
        tokenCompta,
      ).send({
        compteNumero: '5211',
      }),
    );
    await ok(
      api('post', '/comptabilite/rattachements/categories', tokenCompta).send({
        sens: 'depense',
        categorie: 'transport',
        compteNumero: '6181',
      }),
    );
  });

  afterAll(async () => {
    await context.close();
  });

  let depenseTransport: string;
  let pieceTransport: string;

  it('fait d’une dépense validée une pièce au brouillard, une seule fois', async () => {
    depenseTransport = await operationValidee({
      sens: 'depense',
      categorie: 'transport',
      libelle: 'Taxi Plateau – Almadies',
      montant: 30_000,
    });
    // L'événement est né avec la validation, dans la même transaction.
    const e = await evenementDe(depenseTransport);
    expect(e).toMatchObject({
      source: 'operation_financiere',
      type: 'validation',
    });

    await traiter();
    const apres = await evenementDe(depenseTransport);
    expect(apres.statut).toBe('comptabilise');
    pieceTransport = apres.pieceId!;
    const p = await piece(pieceTransport);
    expect(p.statut).toBe('brouillard');
    expect(p.lignes).toEqual([
      expect.objectContaining({
        compteNumero: '6181',
        debit: 30_000,
        credit: 0,
        section: expect.objectContaining({ code: 'STR' }),
      }),
      expect.objectContaining({
        compteNumero: '5711',
        debit: 0,
        credit: 30_000,
        section: null,
      }),
    ]);
    const t = await tableau();
    expect(
      t.pieces.find((x) => x.id === pieceTransport)?.source?.numero,
    ).toMatch(/^OP-\d{4}-\d{6}$/);

    // Déposer encore le même événement, ou traiter encore : rien de plus.
    await context.prisma.$transaction((tx) =>
      deposerEvenement(tx, {
        source: 'operation_financiere',
        sourceId: depenseTransport,
        type: 'validation',
        date: new Date(`${aujourdhui}T00:00:00Z`),
        libelle: 'doublon',
        montant: 30_000,
      }),
    );
    await traiter();
    expect(
      await context.prisma.evenementComptable.count({
        where: { sourceId: depenseTransport },
      }),
    ).toBe(1);
    expect(
      await context.prisma.pieceComptable.count({
        where: { origine: 'evenement' },
      }),
    ).toBe(1);
    // La base refuse elle-même une deuxième clé identique.
    await expect(
      context.prisma.evenementComptable.create({
        data: {
          source: 'operation_financiere',
          sourceId: depenseTransport,
          type: 'validation',
          cle: e.cle,
          date: e.date,
          libelle: 'doublon',
          montant: 30_000,
        },
      }),
    ).rejects.toThrow();
  });

  it('met en erreur une catégorie sans compte, puis la retraite une fois rattachée', async () => {
    const id = await operationValidee({
      sens: 'depense',
      categorie: 'fournitures',
      libelle: 'Rames de papier',
      montant: 12_500,
    });
    await traiter();
    const e = await evenementDe(id);
    expect(e.statut).toBe('erreur');
    expect(e.erreur).toMatch(/catégorie « fournitures »/);
    expect((await tableau()).evenements.map((x) => x.id)).toContain(e.id);

    // Le lecteur ne retraite pas.
    expect(
      (
        await api(
          'post',
          `/comptabilite/evenements/${e.id}/retraiter`,
          tokenLecteur,
        )
      ).status,
    ).toBe(403);

    await ok(
      api('post', '/comptabilite/rattachements/categories', tokenCompta).send({
        sens: 'depense',
        categorie: 'fournitures',
        compteNumero: '6047',
      }),
    );
    const retraite = (await ok(
      api('post', `/comptabilite/evenements/${e.id}/retraiter`, tokenCompta),
    )) as Evenement;
    expect(retraite.statut).toBe('comptabilise');
    expect((await piece(retraite.pieceId!)).lignes[0].compteNumero).toBe(
      '6047',
    );
  });

  it('comptabilise les mouvements de fonds, et demande le compte d’une avance', async () => {
    const transfert = await ok(
      api('post', '/finances/mouvements-fonds', tokenSaisie).send({
        type: 'transfert',
        compteSourceId: caisse,
        compteDestinationId: banque,
        montant: 50_000,
        date: aujourdhui,
        motif: 'Dépôt de la recette en banque',
      }),
    );
    await ok(
      api(
        'post',
        `/finances/mouvements-fonds/${transfert.id}/confirmer`,
        tokenCompta,
      ),
    );
    const avance = await ok(
      api('post', '/finances/mouvements-fonds', tokenSaisie).send({
        type: 'avance',
        compteSourceId: caisse,
        montant: 20_000,
        date: aujourdhui,
        motif: 'Avance sur frais de mission',
      }),
    );
    await ok(
      api(
        'post',
        `/finances/mouvements-fonds/${avance.id}/confirmer`,
        tokenCompta,
      ),
    );
    await traiter();

    const t = await evenementDe(transfert.id);
    expect(t.statut).toBe('comptabilise');
    const p = await piece(t.pieceId!);
    expect(p.lignes.map((l) => [l.compteNumero, l.debit, l.credit])).toEqual([
      ['5211', 50_000, 0],
      ['5711', 0, 50_000],
    ]);

    const a = await evenementDe(avance.id);
    expect(a.statut).toBe('erreur');
    expect(a.erreur).toMatch(/règle « Avance/);

    // Seul un administrateur règle une règle ; la règle donne le compte de l'avance.
    expect(
      (
        await api(
          'put',
          '/comptabilite/regles-comptabilisation/avance',
          tokenLecteur,
        ).send({ compteNumero: '4711' })
      ).status,
    ).toBe(403);
    const regle = await ok(
      api(
        'put',
        '/comptabilite/regles-comptabilisation/avance',
        tokenCompta,
      ).send({ compteNumero: '4711' }),
    );
    expect(regle).toMatchObject({
      code: 'avance',
      compte: { numero: '4711' },
      incomplete: false,
    });
    const retraite = (await ok(
      api('post', `/comptabilite/evenements/${a.id}/retraiter`, tokenCompta),
    )) as Evenement;
    expect(retraite.statut).toBe('comptabilise');
    expect(
      (await piece(retraite.pieceId!)).lignes.map((l) => l.compteNumero),
    ).toEqual(['4711', '5711']);
  });

  it('valide les pièces proposées en lot, et dit pourquoi une pièce est refusée', async () => {
    const proposees = (await tableau()).pieces.map((p) => p.id);
    expect(proposees.length).toBeGreaterThanOrEqual(4);
    const lot = await ok(
      api('post', '/comptabilite/pieces/valider-lot', tokenCompta).send({
        ids: proposees,
      }),
    );
    expect(lot.refusees).toEqual([]);
    expect(
      lot.validees.map((v: { numero: string }) => v.numero),
    ).toContainEqual(
      expect.stringMatching(new RegExp(`^CA1-${annee}-\\d{5}$`)),
    );
    // Revalider une pièce déjà validée : refusée, avec son message, sans bloquer le lot.
    const encore = await ok(
      api('post', '/comptabilite/pieces/valider-lot', tokenCompta).send({
        ids: [pieceTransport],
      }),
    );
    expect(encore.validees).toEqual([]);
    expect(encore.refusees[0].message).toMatch(/validée/);
    expect((await tableau()).compteurs.proposees).toBe(0);
  });

  it('contre-passe la pièce d’une opération annulée dans Finances', async () => {
    const correction = await ok(
      api(
        'post',
        `/finances/operations/${depenseTransport}/corriger`,
        tokenSaisie,
      ).send({
        type: 'annulation',
        motif: 'Course payée deux fois',
      }),
    );
    await ok(
      api(
        'post',
        `/finances/operations/${correction.id}/autoriser`,
        tokenDg,
      ).send({}),
    );
    await ok(
      api('post', `/finances/operations/${correction.id}/valider`, tokenCompta),
    );
    await traiter();

    const e = await evenementDe(correction.id);
    expect(e.statut).toBe('comptabilise');
    const p = await piece(e.pieceId!);
    expect(p.contrePasseDe?.id).toBe(pieceTransport);
    expect(p.journal.code).toBe('CA1');
    expect(p.lignes.map((l) => [l.compteNumero, l.debit, l.credit])).toEqual([
      ['6181', 0, 30_000],
      ['5711', 30_000, 0],
    ]);
    expect(
      (await tableau()).pieces.find((x) => x.id === p.id)?.contrePassation,
    ).toBe(true);
  });

  it('garde l’événement d’une pièce proposée qu’on supprime, et peut le reproposer', async () => {
    const id = await operationValidee({
      sens: 'depense',
      categorie: 'transport',
      libelle: 'Carburant',
      montant: 15_000,
    });
    await traiter();
    const e = await evenementDe(id);
    await ok(api('delete', `/comptabilite/pieces/${e.pieceId}`, tokenCompta));
    const apres = await evenementDe(id);
    expect(apres).toMatchObject({ statut: 'ignore', pieceId: null });
    expect(apres.erreur).toMatch(/supprimée/);

    const retraite = (await ok(
      api('post', `/comptabilite/evenements/${e.id}/retraiter`, tokenCompta),
    )) as Evenement;
    expect(retraite.statut).toBe('comptabilise');

    // Ignorer demande un motif ; un événement comptabilisé ne s'ignore plus.
    expect(
      (
        await api(
          'post',
          `/comptabilite/evenements/${e.id}/ignorer`,
          tokenCompta,
        ).send({ motif: 'Doublon' })
      ).status,
    ).toBe(409);
  });
});
