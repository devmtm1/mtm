process.env.LOGIN_RATE_LIMIT_MAX = '100';

import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createE2eApp, type E2eContext } from './helpers/e2e-app';
import { describeE2e } from './helpers/e2e-database';

/**
 * Comptabilité générale, étape 10 : la reprise à la date de bascule. La balance d'ouverture de Sage devient une pièce
 * du journal des à-nouveaux (refusée si elle n'est pas équilibrée, remplacée tant qu'elle est au brouillard) ; puis,
 * mois par mois, les opérations de l'ERP sans événement comptable sont reprises, sans doublon si on rejoue.
 */
describeE2e('Comptabilité — reprise à la date de bascule (e2e)', () => {
  let app: INestApplication;
  let context: E2eContext;
  let tokenSaisie: string;
  let tokenCompta: string;

  const PASSWORD = 'MotDePasse-Solide-2026';
  const maintenant = new Date();
  const jour = (decalageMois: number, j: number) =>
    new Date(
      Date.UTC(
        maintenant.getUTCFullYear(),
        maintenant.getUTCMonth() + decalageMois,
        j,
      ),
    )
      .toISOString()
      .slice(0, 10);
  /** La bascule au début du mois dernier : deux mois à reprendre, le dernier et celui-ci. */
  const bascule = jour(-1, 1);
  const moisPrecedent = bascule.slice(0, 7);
  const moisCourant = jour(0, 1).slice(0, 7);

  const login = async (email: string): Promise<string> => {
    const response = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email, password: PASSWORD });
    expect(response.status).toBe(201);
    return response.body.accessToken as string;
  };
  const api = (methode: 'get' | 'post', chemin: string, token: string) =>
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
  const balance = (csv: string, appliquer: boolean, date = bascule) =>
    api('post', '/comptabilite/reprise/balance', tokenCompta)
      .field('date', date)
      .field('appliquer', String(appliquer))
      .attach('file', Buffer.from(csv, 'utf-8'), 'balance-sage.csv');
  const reprendre = (mois: string) =>
    api('post', `/comptabilite/reprise/mois/${mois}`, tokenCompta);
  const etat = () => ok(api('get', '/comptabilite/reprise', tokenCompta));
  const piecesReprise = () =>
    context.prisma.pieceComptable.findMany({
      where: { origine: 'reprise' },
      include: { lignes: { orderBy: { ordre: 'asc' } } },
    });

  const EQUILIBREE = [
    'N° compte;Intitulé;Solde débiteur;Solde créditeur',
    '57110000;Caisse siège;1 250 000;',
    '52110000;Banque CBAO;3 750 000;',
    'Total classe 5;;5 000 000;',
    '10130000;Capital souscrit, appelé, versé;;5 000 000',
  ].join('\n');

  /** Une dépense de transport saisie puis validée ; renvoie son id. */
  const depenseValidee = async (date: string, libelle: string) => {
    const creee = await ok(
      api('post', '/finances/operations', tokenSaisie).send({
        activite: 'general',
        date,
        modePaiement: 'especes',
        sens: 'depense',
        categorie: 'transport',
        libelle,
        montant: 20_000,
      }),
    );
    await ok(
      api('post', `/finances/operations/${creee.id}/valider`, tokenCompta),
    );
    return creee.id as string;
  };

  let avantBascule: string;
  let ancienne: string;

  beforeAll(async () => {
    context = await createE2eApp();
    app = context.app;
    const { data } = context;
    const roles = {
      saisie: await data.seedRoleWithPermissions('saisie_compta10', [
        'finances:consulter',
        'finances:creer',
      ]),
      compta: await data.seedRoleWithPermissions('comptable_compta10', [
        'finances:consulter',
        'finances:valider',
        'finances:administrer',
        'comptabilite:consulter',
        'comptabilite:creer',
        'comptabilite:modifier',
        'comptabilite:valider',
        'comptabilite:administrer',
      ]),
    };
    for (const [email, role] of [
      ['saisie@mtm.sn', roles.saisie],
      ['comptable@mtm.sn', roles.compta],
    ] as const) {
      const user = await data.seedUser({ email, password: PASSWORD });
      await data.linkUserRole(user.id, role.id);
    }
    tokenSaisie = await login('saisie@mtm.sn');
    tokenCompta = await login('comptable@mtm.sn');
    await context.prisma.systemSetting.upsert({
      where: { key: 'finances.justificatifObligatoire' },
      update: { value: false },
      create: { key: 'finances.justificatifObligatoire', value: false },
    });

    await ok(api('post', '/comptabilite/comptes/completer', tokenCompta));
    await ok(api('post', '/comptabilite/journaux/usuels', tokenCompta));
    // L'exercice précédent et l'exercice en cours : la bascule et le mois d'avant peuvent tomber sur l'un ou l'autre.
    const annee = maintenant.getUTCFullYear();
    for (const a of [annee - 1, annee])
      await ok(
        api('post', '/comptabilite/exercices', tokenCompta).send({
          debut: `${a}-01-01`,
          fin: `${a}-12-31`,
        }),
      );
    const caisse = await ok(
      api('post', '/finances/comptes', tokenCompta).send({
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
    await ok(
      api('post', '/comptabilite/rattachements/categories', tokenCompta).send({
        sens: 'depense',
        categorie: 'transport',
        compteNumero: '6181',
      }),
    );

    // Une dépense d'avant la bascule (déjà dans la balance de Sage), et une du mois de la bascule saisie avant que
    // la comptabilité soit branchée : elle n'a pas d'événement.
    avantBascule = await depenseValidee(jour(-2, 10), 'Taxi avant la bascule');
    ancienne = await depenseValidee(jour(-1, 5), 'Taxi du mois de bascule');
    await context.prisma.evenementComptable.deleteMany({
      where: { sourceId: ancienne },
    });
  });

  afterAll(async () => {
    await context?.close();
  });

  it('refuse une balance d’ouverture déséquilibrée', async () => {
    const desequilibree = EQUILIBREE.replace('3 750 000', '3 750 500');
    const apercu = await ok(balance(desequilibree, false));
    expect(apercu.applique).toBe(false);
    expect(apercu.totaux).toEqual({
      debit: 5_000_500,
      credit: 5_000_000,
      ecart: 500,
    });
    expect(apercu.erreur).toMatch(/n’est pas équilibrée/);

    const refus = await balance(desequilibree, true);
    expect(refus.status).toBe(400);
    expect(refus.body.message).toMatch(/n’est pas équilibrée/);
    expect(await piecesReprise()).toHaveLength(0);
  });

  it('refuse une date de bascule qui n’est pas un début de mois', async () => {
    const refus = await balance(EQUILIBREE, false, jour(-1, 15));
    expect(refus.status).toBe(400);
    expect(refus.body.message).toMatch(/premier jour d’un mois/);
  });

  it('charge la balance, et un second chargement remplace la pièce au brouillard', async () => {
    const apercu = await ok(balance(EQUILIBREE, false));
    expect(apercu.rejets).toEqual([]);
    expect(apercu.longueurFixe).toBe(8);
    expect(apercu.lignes).toHaveLength(3);
    expect(await piecesReprise()).toHaveLength(0);

    const premier = await ok(balance(EQUILIBREE, true));
    const second = await ok(balance(EQUILIBREE, true));
    expect(second.remplacee).toBe(true);
    const pieces = await piecesReprise();
    expect(pieces).toHaveLength(1);
    expect(pieces[0].id).toBe(second.pieceId);
    expect(pieces[0].id).not.toBe(premier.pieceId);
    expect(pieces[0].date.toISOString().slice(0, 10)).toBe(bascule);
    expect(
      pieces[0].lignes.map((l) => [
        l.compteNumero,
        Number(l.debit),
        Number(l.credit),
      ]),
    ).toEqual([
      ['1013', 0, 5_000_000],
      ['5211', 3_750_000, 0],
      ['5711', 1_250_000, 0],
    ]);
  });

  it('attend que les soldes d’ouverture soient validés avant de reprendre un mois', async () => {
    const refus = await reprendre(moisPrecedent);
    expect(refus.status).toBe(400);
    expect(refus.body.message).toMatch(/Validez d’abord/);

    const [piece] = await piecesReprise();
    await ok(
      api('post', `/comptabilite/pieces/${piece.id}/valider`, tokenCompta),
    );
    const deja = await balance(EQUILIBREE, true);
    expect(deja.status).toBe(409);
    expect(deja.body.message).toMatch(/déjà validés/);
  });

  it('reprend les mois dans l’ordre, sans doublon quand on rejoue', async () => {
    const avant = await etat();
    expect(avant.bascule).toBe(bascule);
    expect(avant.piece.statut).toBe('validee');
    expect(avant.mois.map((m: { mois: string }) => m.mois)).toEqual([
      moisPrecedent,
      moisCourant,
    ]);
    expect(avant.mois[0]).toMatchObject({
      manquants: 1,
      etat: 'a_reprendre',
    });

    // Le mois courant attend que le précédent soit terminé.
    const tropTot = await reprendre(moisCourant);
    expect(tropTot.status).toBe(400);
    expect(tropTot.body.message).toMatch(/Terminez d’abord/);

    const r = await ok(reprendre(moisPrecedent));
    expect(r).toMatchObject({
      deposes: 1,
      comptabilises: 1,
      manquants: 0,
      brouillard: 1,
      etat: 'a_controler',
    });
    const evenement = await context.prisma.evenementComptable.findFirstOrThrow({
      where: { sourceId: ancienne },
    });
    expect(evenement.statut).toBe('comptabilise');

    // Rejouer le mois ne dépose ni ne propose rien de plus.
    const encore = await ok(reprendre(moisPrecedent));
    expect(encore).toMatchObject({ deposes: 0, comptabilises: 0 });
    expect(
      await context.prisma.evenementComptable.count({
        where: { sourceId: ancienne },
      }),
    ).toBe(1);
    expect(
      await context.prisma.pieceComptable.count({
        where: { origine: 'evenement' },
      }),
    ).toBe(1);

    // La pièce validée, le mois est complet et le suivant peut être repris.
    await ok(
      api(
        'post',
        `/comptabilite/pieces/${evenement.pieceId}/valider`,
        tokenCompta,
      ),
    );
    const suivant = await ok(reprendre(moisCourant));
    expect(suivant).toMatchObject({ deposes: 0, etat: 'complet' });
    const apres = await etat();
    expect(apres.mois.map((m: { etat: string }) => m.etat)).toEqual([
      'complet',
      'complet',
    ]);
  });

  it('n’écrit pas une opération d’avant la bascule : elle est dans les soldes d’ouverture', async () => {
    await ok(api('post', '/comptabilite/a-comptabiliser/traiter', tokenCompta));
    const e = await context.prisma.evenementComptable.findFirstOrThrow({
      where: { sourceId: avantBascule },
    });
    expect(e.statut).toBe('ignore');
    expect(e.pieceId).toBeNull();
    expect(e.erreur).toMatch(/antérieure à la bascule/);
  });

  it('signale l’annulation, après la bascule, d’une opération d’avant au lieu de l’ignorer', async () => {
    const annulation = await context.prisma.evenementComptable.create({
      data: {
        source: 'operation_financiere',
        sourceId: avantBascule,
        type: 'rejet',
        cle: `operation_financiere:rejet:${avantBascule}`,
        date: new Date(),
        libelle: 'Rejet après la bascule',
        montant: 20_000,
      },
    });
    await ok(api('post', '/comptabilite/a-comptabiliser/traiter', tokenCompta));
    const e = await context.prisma.evenementComptable.findUniqueOrThrow({
      where: { id: annulation.id },
    });
    expect(e.statut).toBe('erreur');
    expect(e.erreur).toMatch(/Passez l’annulation à la main/);
  });

  it('la balance à la date de bascule est celle de Sage', async () => {
    const lignes = await context.prisma.ligneEcriture.findMany({
      where: {
        piece: { statut: 'validee', date: { lte: new Date(bascule) } },
      },
    });
    const soldes = new Map<string, number>();
    for (const l of lignes)
      soldes.set(
        l.compteNumero,
        (soldes.get(l.compteNumero) ?? 0) + Number(l.debit) - Number(l.credit),
      );
    expect(Object.fromEntries(soldes)).toEqual({
      '1013': -5_000_000,
      '5211': 3_750_000,
      '5711': 1_250_000,
    });
  });
});
