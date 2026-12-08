process.env.LOGIN_RATE_LIMIT_MAX = '100';

import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createE2eApp, type E2eContext } from './helpers/e2e-app';
import { describeE2e } from './helpers/e2e-database';

/**
 * Comptabilité générale, étape 5 : la saisie des pièces. Une pièce s'écrit au brouillard ; validée, elle reçoit son
 * numéro sans trou et ne se modifie plus (la base le refuse, même en SQL direct) ; une erreur se corrige par une
 * contre-passation ; un mois clôturé refuse toute écriture.
 */
describeE2e('Comptabilité — saisie des pièces (e2e)', () => {
  let app: INestApplication;
  let context: E2eContext;
  let tokenComptable: string;
  let tokenSaisie: string;
  let tokenLecteur: string;
  let journalHA: string;
  let journalBQ: string;
  let journalOD: string;
  let exerciceId: string;
  let periodes: { id: string; numero: number }[];

  const PASSWORD = 'MotDePasse-Solide-2026';

  const login = async (email: string): Promise<string> => {
    const response = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email, password: PASSWORD });
    expect(response.status).toBe(201);
    return response.body.accessToken as string;
  };
  const appel = (
    methode: 'get' | 'post' | 'put' | 'patch' | 'delete',
    token: string,
    chemin: string,
    corps?: object,
  ) => {
    const r = request(app.getHttpServer())
      [methode](`/api${chemin}`)
      .set('Authorization', `Bearer ${token}`);
    return corps ? r.send(corps) : r;
  };

  /** Une facture d'électricité : 6052 au débit (section STR), le fournisseur FRS00001 au crédit. */
  const facture = (
    montant = '118000',
    journalId = journalHA,
    date = '2026-11-15',
  ) => ({
    journalId,
    date,
    libelle: 'Facture électricité novembre',
    reference: 'SEN-2026-11',
    lignes: [
      { compteNumero: '6052', sectionCode: 'STR', debit: montant },
      {
        compteNumero: '4011',
        tiersCode: 'FRS00001',
        credit: montant,
        echeance: '2026-12-15',
      },
    ],
  });

  beforeAll(async () => {
    context = await createE2eApp();
    app = context.app;
    const { data } = context;
    const comptable = await data.seedRoleWithPermissions('tenue_comptable', [
      'comptabilite:consulter',
      'comptabilite:creer',
      'comptabilite:modifier',
      'comptabilite:valider',
      'comptabilite:administrer',
    ]);
    const saisie = await data.seedRoleWithPermissions('aide_comptable', [
      'comptabilite:consulter',
      'comptabilite:creer',
      'comptabilite:modifier',
    ]);
    const lecteur = await data.seedRoleWithPermissions('lecteur_compta', [
      'comptabilite:consulter',
    ]);
    for (const [email, role] of [
      ['comptable@mtm.sn', comptable],
      ['saisie@mtm.sn', saisie],
      ['lecteur@mtm.sn', lecteur],
    ] as const) {
      const user = await data.seedUser({ email, password: PASSWORD });
      await data.linkUserRole(user.id, role.id);
    }
    tokenComptable = await login('comptable@mtm.sn');
    tokenSaisie = await login('saisie@mtm.sn');
    tokenLecteur = await login('lecteur@mtm.sn');

    const ok = async (r: request.Test) => {
      const reponse = await r;
      expect([200, 201]).toContain(reponse.status);
      return reponse.body;
    };
    await ok(appel('post', tokenComptable, '/comptabilite/comptes/completer'));
    await ok(appel('post', tokenComptable, '/comptabilite/journaux/usuels'));
    await ok(appel('post', tokenComptable, '/comptabilite/sections/usuelles'));
    journalBQ = (
      await ok(
        appel('post', tokenComptable, '/comptabilite/journaux', {
          code: 'BQ1',
          intitule: 'Banque CBAO',
          type: 'tresorerie',
          compteNumero: '5211',
        }),
      )
    ).id;
    const journaux = (await ok(
      appel('get', tokenComptable, '/comptabilite/journaux'),
    )) as {
      id: string;
      code: string;
    }[];
    journalHA = journaux.find((j) => j.code === 'HA')!.id;
    journalOD = journaux.find((j) => j.code === 'OD')!.id;
    const exercice = await ok(
      appel('post', tokenComptable, '/comptabilite/exercices', {
        debut: '2026-01-01',
        fin: '2026-12-31',
      }),
    );
    exerciceId = exercice.id;
    periodes = exercice.periodes;
    await ok(
      appel('post', tokenComptable, '/comptabilite/tiers/fournisseurs', {
        nom: 'Senelec',
      }),
    );
  });

  afterAll(async () => {
    await context.close();
  });

  it('écrit une pièce au brouillard, sans numéro, et la corrige', async () => {
    expect(
      (await appel('post', tokenLecteur, '/comptabilite/pieces', facture()))
        .status,
    ).toBe(403);

    const creee = await appel(
      'post',
      tokenSaisie,
      '/comptabilite/pieces',
      facture('100000'),
    );
    expect(creee.status).toBe(201);
    expect(creee.body).toMatchObject({
      statut: 'brouillard',
      numero: null,
      totalDebit: 100000,
      totalCredit: 100000,
      journal: { code: 'HA' },
      exercice: '2026',
    });
    expect(creee.body.lignes).toEqual([
      expect.objectContaining({
        ordre: 1,
        compteNumero: '6052',
        section: expect.objectContaining({ code: 'STR' }),
        debit: 100000,
        credit: 0,
        libelle: 'Facture électricité novembre',
      }),
      expect.objectContaining({
        ordre: 2,
        compteNumero: '4011',
        tiers: expect.objectContaining({
          code: 'FRS00001',
          intitule: 'Senelec',
        }),
        credit: 100000,
        echeance: '2026-12-15',
      }),
    ]);

    // Au brouillard, une pièce peut rester déséquilibrée le temps de la saisie.
    const corrigee = await appel(
      'put',
      tokenSaisie,
      `/comptabilite/pieces/${creee.body.id}`,
      {
        ...facture('118000'),
        lignes: [
          { compteNumero: '6052', sectionCode: 'STR', debit: '118 000' },
          { compteNumero: '4011', tiersCode: 'frs00001', credit: '100000' },
          { compteNumero: '', debit: '', credit: '' },
        ],
      },
    );
    expect(corrigee.status).toBe(200);
    expect(corrigee.body).toMatchObject({
      totalDebit: 118000,
      totalCredit: 100000,
      ecart: 18000,
    });
    expect(corrigee.body.lignes).toHaveLength(2);

    // Sans le droit de valider, l'aide-comptable ne valide pas.
    expect(
      (
        await appel(
          'post',
          tokenSaisie,
          `/comptabilite/pieces/${creee.body.id}/valider`,
        )
      ).status,
    ).toBe(403);
    const desequilibree = await appel(
      'post',
      tokenComptable,
      `/comptabilite/pieces/${creee.body.id}/valider`,
    );
    expect(desequilibree.status).toBe(400);
    expect(desequilibree.body.message).toBe(
      'La pièce n’est pas équilibrée : le débit dépasse le crédit de 18 000 F.',
    );

    const supprimee = await appel(
      'delete',
      tokenSaisie,
      `/comptabilite/pieces/${creee.body.id}`,
    );
    expect(supprimee.status).toBe(200);
    expect(
      (
        await appel(
          'get',
          tokenLecteur,
          `/comptabilite/pieces/${creee.body.id}`,
        )
      ).status,
    ).toBe(404);
  });

  it('contrôle chaque ligne à la saisie', async () => {
    const cas: [object[], string][] = [
      [
        [
          { compteNumero: '401', tiersCode: 'FRS00001', credit: '10' },
          { compteNumero: '6052', debit: '10' },
        ],
        'Ligne 1 : Le compte 401 regroupe des sous-comptes',
      ],
      [
        [
          { compteNumero: '4011', credit: '10' },
          { compteNumero: '6052', debit: '10' },
        ],
        'Ligne 1 : Le compte 4011 est un compte de tiers : indiquez le tiers.',
      ],
      [
        [{ compteNumero: '6052', debit: '10', credit: '10' }],
        'Ligne 1 : Une ligne va au débit ou au crédit',
      ],
      [
        [{ compteNumero: '5211', sectionCode: 'LOC', debit: '10' }],
        'Ligne 1 : Une section analytique ne va que sur une charge ou un produit',
      ],
      [
        [
          { compteNumero: '6052', debit: '10' },
          { compteNumero: '4011', tiersCode: 'FRS09999', credit: '10' },
        ],
        'Ligne 2 : Le tiers FRS09999 n’existe pas.',
      ],
      [
        [{ compteNumero: '6052', debit: '12,345' }],
        'Ligne 1 : un montant est un nombre positif',
      ],
    ];
    for (const [lignes, message] of cas) {
      const r = await appel('post', tokenSaisie, '/comptabilite/pieces', {
        ...facture(),
        lignes,
      });
      expect(r.status).toBe(400);
      expect(JSON.stringify(r.body.message)).toContain(message);
    }
    const horsExercice = await appel(
      'post',
      tokenSaisie,
      '/comptabilite/pieces',
      facture('10', journalHA, '2027-01-05'),
    );
    expect(horsExercice.status).toBe(400);
    expect(horsExercice.body.message).toMatch(
      /Aucun exercice comptable ne couvre/,
    );
  });

  it('valide une pièce équilibrée : numéro sans trou, puis plus rien ne bouge', async () => {
    const a = (
      await appel('post', tokenSaisie, '/comptabilite/pieces', facture())
    ).body;
    const validee = await appel(
      'post',
      tokenComptable,
      `/comptabilite/pieces/${a.id}/valider`,
    );
    expect(validee.status).toBe(201);
    expect(validee.body).toMatchObject({
      statut: 'validee',
      numero: 'HA-2026-00001',
      valideePar: expect.objectContaining({ id: expect.any(String) }),
    });

    expect(
      (
        await appel(
          'put',
          tokenComptable,
          `/comptabilite/pieces/${a.id}`,
          facture('5'),
        )
      ).status,
    ).toBe(400);
    expect(
      (await appel('delete', tokenComptable, `/comptabilite/pieces/${a.id}`))
        .status,
    ).toBe(400);
    expect(
      (
        await appel(
          'post',
          tokenComptable,
          `/comptabilite/pieces/${a.id}/valider`,
        )
      ).status,
    ).toBe(400);

    // La base elle-même refuse qu'on touche à une écriture validée, même sans passer par l'application.
    const { prisma } = context;
    await expect(
      prisma.$executeRawUnsafe(
        `UPDATE "compta_lignes" SET "debit" = 1 WHERE "pieceId" = '${a.id}' AND "ordre" = 1`,
      ),
    ).rejects.toThrow(/écriture validée/);
    await expect(
      prisma.$executeRawUnsafe(
        `DELETE FROM "compta_lignes" WHERE "pieceId" = '${a.id}'`,
      ),
    ).rejects.toThrow(/écriture validée/);
    await expect(
      prisma.$executeRawUnsafe(
        `UPDATE "compta_pieces" SET "libelle" = 'autre' WHERE "id" = '${a.id}'`,
      ),
    ).rejects.toThrow(/ne se modifie pas/);
    await expect(
      prisma.$executeRawUnsafe(
        `DELETE FROM "compta_pieces" WHERE "id" = '${a.id}'`,
      ),
    ).rejects.toThrow(/ne se supprime pas/);
    await expect(
      prisma.$executeRawUnsafe(
        `INSERT INTO "compta_lignes" ("id", "pieceId", "ordre", "compteNumero", "libelle", "debit") VALUES (gen_random_uuid(), '${a.id}', 9, '6052', 'ajout', 5)`,
      ),
    ).rejects.toThrow(/écriture validée/);
    const intacte = await appel(
      'get',
      tokenLecteur,
      `/comptabilite/pieces/${a.id}`,
    );
    expect(intacte.body).toMatchObject({
      libelle: 'Facture électricité novembre',
      totalDebit: 118000,
    });
    expect(intacte.body.lignes).toHaveLength(2);

    // Un compte mouvementé ne se supprime plus.
    expect(
      (await appel('delete', tokenComptable, '/comptabilite/comptes/6052'))
        .status,
    ).toBe(400);
  });

  it('donne deux numéros consécutifs à deux validations simultanées', async () => {
    const ids: string[] = [];
    for (let i = 0; i < 4; i++) {
      ids.push(
        (
          await appel(
            'post',
            tokenSaisie,
            '/comptabilite/pieces',
            facture(String(1000 + i)),
          )
        ).body.id,
      );
    }
    const reponses = await Promise.all(
      ids.map((id) =>
        appel('post', tokenComptable, `/comptabilite/pieces/${id}/valider`),
      ),
    );
    expect(reponses.map((r) => r.status)).toEqual([201, 201, 201, 201]);
    const numeros = reponses.map((r) => r.body.numero as string).sort();
    expect(numeros).toEqual([
      'HA-2026-00002',
      'HA-2026-00003',
      'HA-2026-00004',
      'HA-2026-00005',
    ]);

    // Un échec de validation ne consomme pas de numéro.
    const bancale = (
      await appel('post', tokenSaisie, '/comptabilite/pieces', {
        ...facture(),
        lignes: [
          { compteNumero: '6052', sectionCode: 'STR', debit: '10' },
          { compteNumero: '4011', tiersCode: 'FRS00001', credit: '9' },
        ],
      })
    ).body;
    expect(
      (
        await appel(
          'post',
          tokenComptable,
          `/comptabilite/pieces/${bancale.id}/valider`,
        )
      ).status,
    ).toBe(400);
    const suivante = (
      await appel('post', tokenSaisie, '/comptabilite/pieces', facture('77'))
    ).body;
    expect(
      (
        await appel(
          'post',
          tokenComptable,
          `/comptabilite/pieces/${suivante.id}/valider`,
        )
      ).body.numero,
    ).toBe('HA-2026-00006');
    expect(
      (await appel('delete', tokenSaisie, `/comptabilite/pieces/${bancale.id}`))
        .status,
    ).toBe(200);
  });

  it('fait passer une pièce de banque par le compte du journal', async () => {
    const sansBanque = (
      await appel('post', tokenSaisie, '/comptabilite/pieces', {
        ...facture('118000', journalBQ),
        libelle: 'Règlement Senelec',
        lignes: [
          { compteNumero: '4011', tiersCode: 'FRS00001', debit: '118000' },
          { compteNumero: '5711', credit: '118000' },
        ],
      })
    ).body;
    const refus = await appel(
      'post',
      tokenComptable,
      `/comptabilite/pieces/${sansBanque.id}/valider`,
    );
    expect(refus.status).toBe(400);
    expect(refus.body.message).toBe(
      'Une pièce du journal BQ1 passe par son compte 5211.',
    );

    const reglement = await appel(
      'put',
      tokenSaisie,
      `/comptabilite/pieces/${sansBanque.id}`,
      {
        ...facture('118000', journalBQ, '2026-11-20'),
        libelle: 'Règlement Senelec',
        lignes: [
          { compteNumero: '4011', tiersCode: 'FRS00001', debit: '118000' },
          { compteNumero: '5211', credit: '118000' },
        ],
      },
    );
    expect(reglement.status).toBe(200);
    const validee = await appel(
      'post',
      tokenComptable,
      `/comptabilite/pieces/${sansBanque.id}/valider`,
    );
    expect(validee.body.numero).toBe('BQ1-2026-00001');
  });

  it('contre-passe une pièce validée, une seule fois', async () => {
    const liste = await appel(
      'get',
      tokenLecteur,
      '/comptabilite/pieces?q=HA-2026-00001',
    );
    expect(liste.body.pieces).toHaveLength(1);
    const origine = liste.body.pieces[0];

    expect(
      (
        await appel(
          'post',
          tokenComptable,
          `/comptabilite/pieces/${origine.id}/contre-passer`,
          { date: '2026-11-30', motif: '' },
        )
      ).status,
    ).toBe(400);
    const cp = await appel(
      'post',
      tokenComptable,
      `/comptabilite/pieces/${origine.id}/contre-passer`,
      {
        date: '2026-11-30',
        motif: 'Facture saisie deux fois',
      },
    );
    expect(cp.status).toBe(201);
    expect(cp.body).toMatchObject({
      statut: 'validee',
      numero: 'HA-2026-00007',
      libelle: 'Contre-passation de HA-2026-00001',
      motifContrePassation: 'Facture saisie deux fois',
      contrePasseDe: { id: origine.id, numero: 'HA-2026-00001' },
    });
    expect(
      cp.body.lignes.map((l: { debit: number; credit: number }) => [
        l.debit,
        l.credit,
      ]),
    ).toEqual([
      [0, 118000],
      [118000, 0],
    ]);
    const relue = await appel(
      'get',
      tokenLecteur,
      `/comptabilite/pieces/${origine.id}`,
    );
    expect(relue.body.contrePassePar).toEqual({
      id: cp.body.id,
      numero: 'HA-2026-00007',
    });

    expect(
      (
        await appel(
          'post',
          tokenComptable,
          `/comptabilite/pieces/${origine.id}/contre-passer`,
          { date: '2026-11-30', motif: 'Encore' },
        )
      ).status,
    ).toBe(409);
    expect(
      (
        await appel(
          'post',
          tokenComptable,
          `/comptabilite/pieces/${cp.body.id}/contre-passer`,
          { date: '2026-11-30', motif: 'Encore' },
        )
      ).status,
    ).toBe(400);
  });

  it('refuse toute écriture dans un mois clôturé, et ne clôture pas un mois qui a des brouillons', async () => {
    const janvier = periodes.find((p) => p.numero === 1)!;
    const brouillon = (
      await appel(
        'post',
        tokenSaisie,
        '/comptabilite/pieces',
        facture('500', journalOD, '2026-01-10'),
      )
    ).body;
    const refus = await appel(
      'post',
      tokenComptable,
      `/comptabilite/periodes/${janvier.id}/cloturer`,
    );
    expect(refus.status).toBe(400);
    expect(refus.body.message).toBe(
      'Janvier 2026 ne peut pas encore être clôturé : une pièce au brouillard en janvier 2026.',
    );
    expect(
      (
        await appel(
          'delete',
          tokenSaisie,
          `/comptabilite/pieces/${brouillon.id}`,
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await appel(
          'post',
          tokenComptable,
          `/comptabilite/periodes/${janvier.id}/cloturer`,
        )
      ).status,
    ).toBe(201);

    const fermee = await appel(
      'post',
      tokenSaisie,
      '/comptabilite/pieces',
      facture('500', journalOD, '2026-01-10'),
    );
    expect(fermee.status).toBe(400);
    expect(fermee.body.message).toBe(
      'Janvier 2026 est clôturé : aucune écriture ne peut y être passée.',
    );
    void exerciceId;
  });

  it('liste les pièces avec leurs compteurs et leurs filtres', async () => {
    const toutes = await appel('get', tokenLecteur, '/comptabilite/pieces');
    expect(toutes.status).toBe(200);
    expect(toutes.body.compteurs).toEqual({ brouillard: 0, validee: 8 });
    const banque = await appel(
      'get',
      tokenLecteur,
      `/comptabilite/pieces?journalId=${journalBQ}`,
    );
    expect(banque.body.pieces.map((p: { numero: string }) => p.numero)).toEqual(
      ['BQ1-2026-00001'],
    );
    const parTiers = await appel(
      'get',
      tokenLecteur,
      '/comptabilite/pieces?q=FRS00001&statut=validee',
    );
    expect(parTiers.body.total).toBe(8);
  });

  it('garde des modèles de saisie', async () => {
    const modele = await appel(
      'post',
      tokenSaisie,
      '/comptabilite/modeles-saisie',
      {
        intitule: 'Facture Senelec',
        journalId: journalHA,
        libelle: 'Facture électricité',
        lignes: [
          { compteNumero: '6052', sectionCode: 'STR', sens: 'debit' },
          { compteNumero: '4011', tiersCode: 'FRS00001', sens: 'credit' },
        ],
      },
    );
    expect(modele.status).toBe(201);
    expect(modele.body).toMatchObject({
      intitule: 'Facture Senelec',
      journal: { code: 'HA' },
    });
    expect(
      (
        await appel('post', tokenSaisie, '/comptabilite/modeles-saisie', {
          intitule: 'Facture Senelec',
          lignes: modele.body.lignes,
        })
      ).status,
    ).toBe(409);
    expect(
      (await appel('get', tokenLecteur, '/comptabilite/modeles-saisie')).body,
    ).toHaveLength(1);
    expect(
      (
        await appel(
          'delete',
          tokenSaisie,
          `/comptabilite/modeles-saisie/${modele.body.id}`,
        )
      ).status,
    ).toBe(200);
  });
});
