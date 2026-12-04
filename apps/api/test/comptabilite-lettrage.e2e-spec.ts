process.env.LOGIN_RATE_LIMIT_MAX = '100';

import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import {
  joursEntre,
  tranche,
  type Tranche,
} from '../src/modules/comptabilite/lettrage.regles';
import { createE2eApp, type E2eContext } from './helpers/e2e-app';
import { describeE2e } from './helpers/e2e-database';

/**
 * Comptabilité générale, étape 11 : l'appel des loyers, le lettrage et le suivi des tiers. Chaque échéance arrivée à
 * terme débite le locataire et crédite le compte d'attente ; l'encaissement crédite le locataire et solde l'attente.
 * Lettrage automatique par référence, lettrage manuel partiel ou complet, délettrage, balance âgée et relevé du
 * propriétaire.
 */
describeE2e('Comptabilité — lettrage et suivi des tiers (e2e)', () => {
  let app: INestApplication;
  let context: E2eContext;
  let tokenGestion: string;
  let tokenCompta: string;
  let tokenDg: string;
  let proprietaireId: string;
  let locataireId: string;
  let journalOD: string;
  let bailId: string;
  let referenceBail: string;
  let codeLocataire: string;
  let codeProprietaire: string;

  const PASSWORD = 'MotDePasse-Solide-2026';
  const maintenant = new Date();
  const aujourdhui = maintenant.toISOString().slice(0, 10);
  const annee = Number(aujourdhui.slice(0, 4));
  /** Le premier du mois, `decalage` mois avant ou après le mois en cours. */
  const mois = (decalage: number): Date =>
    new Date(
      Date.UTC(
        maintenant.getUTCFullYear(),
        maintenant.getUTCMonth() + decalage,
        1,
      ),
    );
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const etiquette = (d: Date) =>
    `${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear()}`;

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

  type Vue = {
    id: string;
    reference: string | null;
    debit: number;
    credit: number;
    lettrage: { id: string; code: string; complet: boolean } | null;
  };
  type Liste = {
    lignes: Vue[];
    totaux: { debit: number; credit: number; solde: number; nonLettre: number };
  };

  const traiter = () =>
    ok(api('post', '/comptabilite/a-comptabiliser/traiter', tokenCompta));
  const regle = (code: string, corps: Record<string, unknown>) =>
    api(
      'put',
      `/comptabilite/regles-comptabilisation/${code}`,
      tokenCompta,
    ).send(corps);
  /** Valide toutes les pièces proposées par la comptabilisation automatique. */
  const toutValider = async () => {
    const pieces = await context.prisma.pieceComptable.findMany({
      where: { statut: 'brouillard' },
      select: { id: true },
    });
    if (pieces.length > 0)
      await ok(
        api('post', '/comptabilite/pieces/valider-lot', tokenCompta).send({
          ids: pieces.map((p) => p.id),
        }),
      );
  };
  const lister = async (
    compte: string,
    tiers: string,
    nonLettrees = false,
  ): Promise<Liste> =>
    ok(
      api(
        'get',
        `/comptabilite/lettrage?compte=${compte}&tiers=${tiers}${nonLettrees ? '&nonLettrees=true' : ''}`,
        tokenCompta,
      ),
    );
  const echeance = (periode: Date) =>
    context.prisma.echeanceLoyer.findFirstOrThrow({
      where: { bailLocatifId: bailId, periode },
    });
  const encaisser = async (montant: number, periode: Date) => {
    const paiement = await ok(
      api('post', `/locatif/baux/${bailId}/paiements`, tokenGestion).send({
        type: 'normal',
        montant,
        modePaiement: 'especes',
        datePaiement: aujourdhui,
        echeanceId: (await echeance(periode)).id,
      }),
    );
    await ok(
      api(
        'post',
        `/locatif/baux/${bailId}/paiements/${paiement.id}/valider`,
        tokenGestion,
      ),
    );
    return paiement.id as string;
  };

  beforeAll(async () => {
    context = await createE2eApp();
    app = context.app;
    const { data } = context;
    const roles = {
      gestion: await data.seedRoleWithPermissions('gestion_compta11', [
        'locatif:consulter',
        'locatif:creer',
        'locatif:modifier',
        'locatif:valider',
        'locatif:payer',
      ]),
      compta: await data.seedRoleWithPermissions('comptable_compta11', [
        'finances:consulter',
        'comptabilite:consulter',
        'comptabilite:creer',
        'comptabilite:modifier',
        'comptabilite:valider',
        'comptabilite:exporter',
        'comptabilite:administrer',
      ]),
      dg: await data.seedRoleWithPermissions('dg_compta11', [
        'finances:consulter',
        'finances:administrer',
      ]),
    };
    for (const [email, role] of [
      ['gestion@mtm.sn', roles.gestion],
      ['comptable@mtm.sn', roles.compta],
      ['dg@mtm.sn', roles.dg],
    ] as const) {
      const user = await data.seedUser({ email, password: PASSWORD });
      await data.linkUserRole(user.id, role.id);
    }
    tokenGestion = await login('gestion@mtm.sn');
    tokenCompta = await login('comptable@mtm.sn');
    tokenDg = await login('dg@mtm.sn');

    proprietaireId = (
      await data.seedProprietaire({ firstName: 'Moussa', lastName: 'Kane' })
    ).id;
    locataireId = (
      await context.prisma.locataire.create({
        data: { firstName: 'Aissatou', lastName: 'Ba' },
      })
    ).id;

    // Le socle : plan, journaux, sections, deux exercices (le bail commence parfois l'an dernier), caisse.
    await ok(api('post', '/comptabilite/comptes/completer', tokenCompta));
    await ok(api('post', '/comptabilite/journaux/usuels', tokenCompta));
    await ok(api('post', '/comptabilite/sections/usuelles', tokenCompta));
    for (const a of [annee - 1, annee])
      await ok(
        api('post', '/comptabilite/exercices', tokenCompta).send({
          debut: `${a}-01-01`,
          fin: `${a}-12-31`,
        }),
      );
    journalOD = (
      await context.prisma.journalComptable.findFirstOrThrow({
        where: { code: 'OD' },
      })
    ).id;
    const caisse = await ok(
      api('post', '/finances/comptes', tokenDg).send({
        code: 'CAISSE',
        nom: 'Caisse siège',
        type: 'caisse',
        modes: ['especes'],
        dateSoldeInitial: '2020-01-01',
      }),
    );
    await ok(
      api(
        'post',
        `/comptabilite/rattachements/tresorerie/${caisse.id}`,
        tokenCompta,
      ).send({ compteNumero: '5711' }),
    );
    for (const [numero, intitule] of [
      ['411100', 'Locataires'],
      ['471100', 'Mandants — loyers à reverser'],
      ['471800', 'Loyers appelés pour les mandants'],
    ])
      await ok(
        api('post', '/comptabilite/comptes', tokenCompta).send({
          numero,
          intitule,
          collectif: true,
          lettrable: true,
        }),
      );
    for (const [type, compteNumero] of [
      ['locataire', '411100'],
      ['proprietaire', '471100'],
    ])
      await ok(
        api(
          'post',
          `/comptabilite/rattachements/collectifs/${type}`,
          tokenCompta,
        ).send({ compteNumero }),
      );
    await ok(
      api('post', '/comptabilite/taxes', tokenCompta).send({
        code: 'TVA18',
        intitule: 'TVA sur prestations de services',
        type: 'tva_collectee',
        taux: 18,
        compteNumero: '4432',
      }),
    );
    await ok(
      regle('honoraires_gestion', { compteNumero: '7061', taxeCode: 'TVA18' }),
    );

    // Un bail commencé il y a quatre mois, loyer dû le 1er.
    const bien = await ok(
      api('post', '/locatif/biens', tokenGestion).send({
        proprietaireId,
        type: 'appartement',
        adresse: 'Mermoz, villa 4',
        tauxGestion: 10,
      }),
    );
    const bail = await ok(
      api('post', `/locatif/biens/${bien.id}/baux`, tokenGestion).send({
        locataireId,
        loyerMensuel: 100_000,
        jourEcheance: 1,
        dateDebut: iso(mois(-4)),
      }),
    );
    bailId = bail.id;
    referenceBail = bail.referenceInterne;
  });

  afterAll(async () => {
    await context.close();
  });

  it('refuse un appel des loyers sans compte d’attente ou sans date de départ', async () => {
    const regles = await ok(
      api('get', '/comptabilite/regles-comptabilisation', tokenCompta),
    );
    const appel = regles.find(
      (r: { code: string }) => r.code === 'appel_loyer',
    );
    expect(appel).toMatchObject({ avecDepuis: true, depuis: null });
    expect(
      (await regle('appel_loyer', { compteNumero: '471800' })).status,
    ).toBe(400);
    expect((await regle('appel_loyer', { depuis: iso(mois(-3)) })).status).toBe(
      400,
    );
    // Une date de départ n'a de sens que pour l'appel des loyers.
    expect(
      (
        await regle('honoraires_gestion', {
          compteNumero: '7061',
          taxeCode: 'TVA18',
          depuis: iso(mois(-3)),
        })
      ).status,
    ).toBe(400);
    // Règle vide : rien n'est appelé.
    await traiter();
    expect(
      await context.prisma.evenementComptable.count({
        where: { source: 'appel_loyer' },
      }),
    ).toBe(0);
  });

  it('appelle chaque loyer échu depuis la date de départ : locataire au débit, attente au crédit', async () => {
    await ok(
      regle('appel_loyer', {
        compteNumero: '471800',
        journalId: journalOD,
        depuis: iso(mois(-3)),
      }),
    );
    await traiter();
    const evenements = await context.prisma.evenementComptable.findMany({
      where: { source: 'appel_loyer' },
      orderBy: { date: 'asc' },
    });
    // Le mois d'avant la date de départ n'est pas appelé.
    expect(evenements.map((e) => iso(e.date))).toEqual(
      [-3, -2, -1, 0].map((k) => iso(mois(k))),
    );
    expect(evenements.every((e) => e.statut === 'comptabilise')).toBe(true);
    const piece = await context.prisma.pieceComptable.findUniqueOrThrow({
      where: { id: evenements[0].pieceId! },
      include: {
        journal: true,
        lignes: { include: { tiers: true }, orderBy: { ordre: 'asc' } },
      },
    });
    expect(piece.journal.code).toBe('OD');
    expect(piece.reference).toBe(`${referenceBail} ${etiquette(mois(-3))}`);
    expect(
      piece.lignes.map((l) => [
        l.compteNumero,
        Number(l.debit),
        Number(l.credit),
      ]),
    ).toEqual([
      ['411100', 100_000, 0],
      ['471800', 0, 100_000],
    ]);
    codeLocataire = piece.lignes[0].tiers!.code;
    codeProprietaire = piece.lignes[1].tiers!.code;
    expect(codeLocataire).toMatch(/^LOC/);
    expect(codeProprietaire).toMatch(/^PRO/);

    // Rejouer ne dépose rien de plus ; la date de départ ne bouge plus une fois des loyers appelés.
    await traiter();
    expect(
      await context.prisma.evenementComptable.count({
        where: { source: 'appel_loyer' },
      }),
    ).toBe(4);
    expect(
      (
        await regle('appel_loyer', {
          compteNumero: '471800',
          journalId: journalOD,
          depuis: iso(mois(-2)),
        })
      ).status,
    ).toBe(409);
  });

  it('solde l’attente à l’encaissement et lettre automatiquement l’appel avec son règlement', async () => {
    const paiementId = await encaisser(100_000, mois(-3));
    await traiter();
    const e = await context.prisma.evenementComptable.findFirstOrThrow({
      where: { source: 'paiement_loyer', sourceId: paiementId },
    });
    expect(e.statut).toBe('comptabilise');
    const piece = await context.prisma.pieceComptable.findUniqueOrThrow({
      where: { id: e.pieceId! },
      include: { lignes: { orderBy: { ordre: 'asc' } } },
    });
    expect(piece.reference).toBe(`${referenceBail} ${etiquette(mois(-3))}`);
    expect(
      piece.lignes.map((l) => [
        l.compteNumero,
        Number(l.debit),
        Number(l.credit),
      ]),
    ).toEqual([
      ['5711', 100_000, 0],
      ['411100', 0, 100_000],
      ['471800', 100_000, 0],
      ['471100', 0, 100_000],
      ['471100', 11_800, 0],
      ['7061', 0, 10_000],
      ['4432', 0, 1_800],
    ]);
    await toutValider();

    const auto = await ok(
      api('post', '/comptabilite/lettrage/automatique', tokenCompta).send({}),
    );
    // Un lettrage sur le locataire, un sur l'attente du propriétaire.
    expect(auto).toEqual({ lettrages: 2, lignes: 4 });
    const locataire = await lister('411100', codeLocataire);
    const lettrees = locataire.lignes.filter((l) => l.lettrage);
    expect(lettrees.map((l) => [l.debit, l.credit, l.lettrage!.code])).toEqual([
      [100_000, 0, 'A'],
      [0, 100_000, 'A'],
    ]);
    expect(locataire.totaux.solde).toBe(300_000);
    expect(locataire.totaux.nonLettre).toBe(300_000);
    expect(
      await ok(
        api('get', '/comptabilite/lettrage/comptes/411100/tiers', tokenCompta),
      ),
    ).toEqual([
      expect.objectContaining({
        code: codeLocataire,
        lignesOuvertes: 3,
        nonLettre: 300_000,
      }),
    ]);
    const attente = await lister('471800', codeProprietaire);
    expect(attente.lignes.filter((l) => l.lettrage)).toHaveLength(2);
    expect(attente.totaux.solde).toBe(-300_000);

    // Rejouer le lettrage automatique ne trouve plus rien.
    expect(
      await ok(
        api('post', '/comptabilite/lettrage/automatique', tokenCompta).send({}),
      ),
    ).toEqual({ lettrages: 0, lignes: 0 });
  });

  it('ne lettre complètement qu’une sélection soldée ; délettrer remet les lignes en suivi', async () => {
    await encaisser(40_000, mois(-2));
    await traiter();
    await toutValider();
    // Un acompte n'est pas soldé : le lettrage automatique le laisse.
    expect(
      await ok(
        api('post', '/comptabilite/lettrage/automatique', tokenCompta).send({
          compteNumero: '411100',
          tiersCode: codeLocataire,
        }),
      ),
    ).toEqual({ lettrages: 0, lignes: 0 });

    const ouvertes = (await lister('411100', codeLocataire, true)).lignes;
    const ref = `${referenceBail} ${etiquette(mois(-2))}`;
    const appel = ouvertes.find((l) => l.reference === ref && l.debit > 0)!;
    const acompte = ouvertes.find((l) => l.reference === ref && l.credit > 0)!;
    expect(acompte.credit).toBe(40_000);
    const autreAppel = ouvertes.find((l) => l.debit > 0 && l.id !== appel.id)!;

    // Deux débits, ou une seule ligne : refusé.
    expect(
      (
        await api('post', '/comptabilite/lettrage', tokenCompta).send({
          ligneIds: [appel.id, autreAppel.id],
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await api('post', '/comptabilite/lettrage', tokenCompta).send({
          ligneIds: [appel.id],
        })
      ).status,
    ).toBe(400);

    const partiel = await ok(
      api('post', '/comptabilite/lettrage', tokenCompta).send({
        ligneIds: [appel.id, acompte.id],
      }),
    );
    expect(partiel).toMatchObject({ complet: false, code: 'b' });
    // Un lettrage partiel reste en suivi ; une ligne déjà lettrée ne se relettre pas.
    const suivies = (await lister('411100', codeLocataire, true)).lignes;
    expect(suivies.find((l) => l.id === acompte.id)?.lettrage).toMatchObject({
      code: 'b',
      complet: false,
    });
    expect(
      (
        await api('post', '/comptabilite/lettrage', tokenCompta).send({
          ligneIds: [autreAppel.id, acompte.id],
        })
      ).status,
    ).toBe(400);

    await ok(
      api('delete', `/comptabilite/lettrage/${partiel.id}`, tokenCompta),
    );
    const apres = await lister('411100', codeLocataire, true);
    expect(apres.lignes.find((l) => l.id === acompte.id)?.lettrage).toBeNull();
    expect(apres.lignes.find((l) => l.id === appel.id)?.lettrage).toBeNull();
    expect(
      await context.prisma.ligneLettree.count({
        where: { ligneId: { in: [appel.id, acompte.id] } },
      }),
    ).toBe(0);
  });

  it('range le retard du locataire par ancienneté, et la balance âgée égale son solde', async () => {
    const balance = await ok(
      api(
        'get',
        `/comptabilite/balance-agee?au=${aujourdhui}&type=locataire`,
        tokenCompta,
      ),
    );
    const ligne = balance.lignes.find(
      (l: { tiers: { code: string } }) => l.tiers.code === codeLocataire,
    );
    // Appelés : 4 × 100 000 ; encaissés : 100 000 + 40 000.
    expect(ligne.solde).toBe(260_000);
    const somme = Object.values(
      ligne.tranches as Record<string, number>,
    ).reduce((t, v) => t + v, 0);
    expect(somme).toBe(ligne.solde);
    expect(balance.totaux.solde).toBe(260_000);

    // L'acompte s'impute sur le plus ancien loyer ouvert : il en reste 60 000.
    const attendu: Record<Tranche, number> = {
      a_echoir: 0,
      j0_30: 0,
      j31_60: 0,
      j61_90: 0,
      plus_90: 0,
    };
    for (const [k, reste] of [
      [-2, 60_000],
      [-1, 100_000],
      [0, 100_000],
    ] as const)
      attendu[tranche(joursEntre(iso(mois(k)), aujourdhui))] += reste;
    expect(ligne.tranches).toEqual(attendu);

    // Le solde suivi au grand livre du tiers est le même.
    const lignes = await context.prisma.ligneEcriture.findMany({
      where: {
        compteNumero: '411100',
        tiers: { code: codeLocataire },
        piece: { statut: 'validee' },
      },
    });
    expect(
      lignes.reduce((t, l) => t + Number(l.debit) - Number(l.credit), 0),
    ).toBe(260_000);

    // Au jour du premier appel, seul ce loyer est dû : son règlement, plus tardif, ne compte pas encore.
    const avant = await ok(
      api(
        'get',
        `/comptabilite/balance-agee?au=${iso(mois(-3))}&compte=411100`,
        tokenCompta,
      ),
    );
    expect(avant.lignes).toEqual([expect.objectContaining({ solde: 100_000 })]);
  });

  it('remet au propriétaire son compte rendu de gestion en PDF', async () => {
    const reponse = await api(
      'get',
      `/comptabilite/tiers/${codeProprietaire}/releve`,
      tokenCompta,
    )
      .buffer(true)
      .parse((res, fin) => {
        const morceaux: Buffer[] = [];
        res.on('data', (m: Buffer) => morceaux.push(m));
        res.on('end', () => fin(null, Buffer.concat(morceaux)));
      });
    expect(reponse.status).toBe(200);
    expect(reponse.headers['content-type']).toMatch(/application\/pdf/);
    expect((reponse.body as Buffer).subarray(0, 4).toString()).toBe('%PDF');
    // Sans le droit d'exporter : refusé.
    expect(
      (
        await api(
          'get',
          `/comptabilite/tiers/${codeProprietaire}/releve`,
          tokenGestion,
        )
      ).status,
    ).toBe(403);
  });
});
