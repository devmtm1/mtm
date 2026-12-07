process.env.LOGIN_RATE_LIMIT_MAX = '100';

import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createE2eApp, type E2eContext } from './helpers/e2e-app';
import { describeE2e } from './helpers/e2e-database';

/**
 * Comptabilité générale, étape 15 : la clôture du mois. Janvier refuse de se fermer tant qu'un contrôle est rouge (une
 * pièce au brouillard, une opération en erreur, une caisse pas clôturée, une banque pas rapprochée, une dotation ou la
 * TVA à passer, un propriétaire dont le compte ne colle pas), puis se ferme une fois tout au vert ; ses soldes sont
 * gardés et la balance reste la même ; un mois clôturé refuse toute écriture.
 */
describeE2e('Comptabilité — clôture du mois (e2e)', () => {
  let app: INestApplication;
  let context: E2eContext;
  let token: string;
  let od: string;
  let janvier: string;
  let auteurId: string;

  const PASSWORD = 'MotDePasse-Solide-2026';
  const annee = new Date().getUTCFullYear();
  const j = (mmjj: string) => `${annee}-${mmjj}`;

  const login = async (email: string): Promise<string> => {
    const response = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email, password: PASSWORD });
    expect(response.status).toBe(201);
    return response.body.accessToken as string;
  };
  const api = (methode: 'get' | 'post' | 'put' | 'delete', chemin: string) =>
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

  type Controle = { code: string; etat: string; resume: string };
  const situation = async () =>
    (await ok(
      api('get', `/comptabilite/cloture-mois?periodeId=${janvier}`),
    )) as {
      controles: Controle[];
      peutFermer: boolean;
      refusOrdre: string | null;
    };
  const etats = async () =>
    Object.fromEntries(
      (await situation()).controles.map((c) => [c.code, c.etat]),
    );
  const piece = async (
    date: string,
    libelle: string,
    lignes: Array<Record<string, string>>,
    valider = true,
  ) => {
    const p = await ok(
      api('post', '/comptabilite/pieces').send({
        journalId: od,
        date,
        libelle,
        lignes,
      }),
    );
    if (valider) await ok(api('post', `/comptabilite/pieces/${p.id}/valider`));
    return p.id as string;
  };
  type Balance = {
    lignes: {
      cle: string;
      ouverture: unknown;
      mouvements: unknown;
      solde: unknown;
    }[];
    totaux: unknown;
  };
  const balance = async (du: string, au: string, type = 'general') =>
    (await ok(
      api('get', `/comptabilite/etats/balance?du=${du}&au=${au}&type=${type}`),
    )) as Balance;

  beforeAll(async () => {
    context = await createE2eApp();
    app = context.app;
    const { data } = context;
    const role = await data.seedRoleWithPermissions('comptable_compta15', [
      'comptabilite:consulter',
      'comptabilite:creer',
      'comptabilite:modifier',
      'comptabilite:valider',
      'comptabilite:exporter',
      'comptabilite:administrer',
      'comptabilite:rouvrir',
    ]);
    const user = await data.seedUser({
      email: 'comptable@mtm.sn',
      password: PASSWORD,
    });
    auteurId = user.id;
    await data.linkUserRole(user.id, role.id);
    token = await login('comptable@mtm.sn');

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
    janvier = (
      await context.prisma.periodeComptable.findFirstOrThrow({
        where: { numero: 1, exercice: { code: String(annee) } },
      })
    ).id;
    // Un achat de fournitures payé par la banque, validé en janvier.
    await piece(j('01-10'), 'Fournitures de bureau', [
      { compteNumero: '6052', sectionCode: 'STR', debit: '50000', credit: '0' },
      { compteNumero: '5211', debit: '0', credit: '50000' },
    ]);
  });

  afterAll(async () => {
    await context.close();
  });

  it('propose le premier mois terminé et le montre au vert sans rien à régler', async () => {
    const s = await ok(api('get', '/comptabilite/cloture-mois'));
    expect(s.periode).toMatchObject({
      id: janvier,
      mois: j('01'),
      statut: 'ouverte',
    });
    expect(s.controles.map((c: Controle) => c.code)).toEqual([
      'brouillard',
      'evenements',
      'caisses',
      'banques',
      'dotations',
      'tva',
      'mandants',
    ]);
    expect(s.peutFermer).toBe(true);
    expect(s.choix[0].periodes).toHaveLength(12);
  });

  it('refuse de fermer janvier avec une pièce au brouillard, puis l’accepte une fois validée', async () => {
    const brouillon = await piece(
      j('01-20'),
      'Facture d’eau',
      [
        {
          compteNumero: '6052',
          sectionCode: 'STR',
          debit: '10000',
          credit: '0',
        },
        { compteNumero: '5211', debit: '0', credit: '10000' },
      ],
      false,
    );
    const s = await situation();
    expect(s.peutFermer).toBe(false);
    expect(s.controles.find((c) => c.code === 'brouillard')).toMatchObject({
      etat: 'bloquant',
    });
    const refus = await api(
      'post',
      `/comptabilite/periodes/${janvier}/cloturer`,
    );
    expect(refus.status).toBe(400);
    expect(refus.body.message).toMatch(/une pièce au brouillard/);
    await ok(api('post', `/comptabilite/pieces/${brouillon}/valider`));
    expect((await etats()).brouillard).toBe('ok');
  });

  it('bloque sur une opération de l’ERP en erreur', async () => {
    const e = await context.prisma.evenementComptable.create({
      data: {
        source: 'operation_financiere',
        sourceId: '00000000-0000-0000-0000-000000000015',
        type: 'validation',
        cle: 'essai-cloture-15',
        date: new Date(`${j('01-25')}T00:00:00Z`),
        libelle: 'Dépense sans compte',
        montant: 1000,
        statut: 'erreur',
        erreur: 'La catégorie n’a pas de compte.',
      },
    });
    expect((await etats()).evenements).toBe('bloquant');
    await context.prisma.evenementComptable.update({
      where: { id: e.id },
      data: { statut: 'ignore' },
    });
    expect((await etats()).evenements).toBe('ok');
  });

  it('bloque tant qu’une caisse n’est pas clôturée chaque jour, ou qu’un écart attend sa décision', async () => {
    const caisse = await context.prisma.compteTresorerie.create({
      data: {
        code: 'CA-ESSAI-15',
        nom: 'Caisse du bureau',
        type: 'caisse',
        modes: ['especes'],
        dateSoldeInitial: new Date(`${j('01-01')}T00:00:00Z`),
      },
    });
    const s = await situation();
    const c = s.controles.find((x) => x.code === 'caisses')!;
    expect(c.etat).toBe('bloquant');
    // Tous les jours de janvier sauf le dimanche.
    const jours: Date[] = [];
    for (let d = 1; d <= 31; d += 1) {
      const jour = new Date(Date.UTC(annee, 0, d));
      if (jour.getUTCDay() !== 0) jours.push(jour);
    }
    await context.prisma.clotureCaisse.createMany({
      data: jours.map((date, i) => ({
        compteId: caisse.id,
        date,
        soldeInitial: 0,
        encaissements: 0,
        decaissements: 0,
        soldeTheorique: 0,
        montantCompte: i === 0 ? -500 : 0,
        ecart: i === 0 ? -500 : 0,
        explication: i === 0 ? 'Billet manquant' : null,
        decision: i === 0 ? 'en_attente' : 'aucune',
        cloturePar: auteurId,
      })),
    });
    expect((await etats()).caisses).toBe('bloquant');
    await context.prisma.clotureCaisse.updateMany({
      where: { compteId: caisse.id, decision: 'en_attente' },
      data: { decision: 'acceptee' },
    });
    expect((await etats()).caisses).toBe('ok');
  });

  it('bloque tant que la banque n’a pas son état de rapprochement juste au dernier jour', async () => {
    const banque = await context.prisma.compteTresorerie.create({
      data: {
        code: 'BQ-ESSAI-15',
        nom: 'Banque d’essai',
        type: 'banque',
        modes: ['virement'],
        compteGeneralNumero: '5211',
      },
    });
    expect((await etats()).banques).toBe('bloquant');
    const fin = new Date(`${j('01-31')}T00:00:00Z`);
    await context.prisma.etatRapprochementBancaire.create({
      data: {
        compteTresorerieId: banque.id,
        compteNumero: '5211',
        au: fin,
        soldeReleve: -60000,
        soldeComptable: -60000,
        ecrituresEnAttente: 0,
        releveNonComptabilise: 0,
        ecart: 0,
        detail: {},
      },
    });
    expect((await etats()).banques).toBe('ok');
    // Une écriture passée en banque après l'état : il est à refaire.
    await piece(j('01-28'), 'Frais bancaires', [
      { compteNumero: '6318', sectionCode: 'STR', debit: '2500', credit: '0' },
      { compteNumero: '5211', debit: '0', credit: '2500' },
    ]);
    const s = await situation();
    expect(s.controles.find((x) => x.code === 'banques')).toMatchObject({
      etat: 'bloquant',
    });
    await context.prisma.etatRapprochementBancaire.update({
      where: {
        compteTresorerieId_au: { compteTresorerieId: banque.id, au: fin },
      },
      data: { soldeReleve: -62500, soldeComptable: -62500 },
    });
    expect((await etats()).banques).toBe('ok');
  });

  it('bloque tant que la dotation du mois n’est pas passée', async () => {
    await ok(
      api('post', '/comptabilite/immobilisations').send({
        designation: 'Ordinateur portable',
        compteNumero: '2442',
        compteAmortissementNumero: '2844',
        compteDotationNumero: '6813',
        sectionCode: 'STR',
        dateAcquisition: j('01-05'),
        dateMiseEnService: j('01-05'),
        valeurOrigine: 360000,
        dureeMois: 36,
      }),
    );
    expect((await etats()).dotations).toBe('bloquant');
    await ok(
      api('post', '/comptabilite/immobilisations/dotations').send({
        jusqua: j('01'),
        journalId: od,
      }),
    );
    expect((await etats()).dotations).toBe('ok');
  });

  it('bloque tant que la TVA du mois n’est pas liquidée', async () => {
    await piece(j('01-15'), 'Mission de bornage', [
      { compteNumero: '5711', debit: '118000', credit: '0' },
      {
        compteNumero: '7063',
        sectionCode: 'DEM',
        debit: '0',
        credit: '100000',
      },
      { compteNumero: '4432', debit: '0', credit: '18000' },
    ]);
    const s = await situation();
    expect(s.controles.find((c) => c.code === 'tva')).toMatchObject({
      etat: 'bloquant',
      resume: expect.stringMatching(/à liquider/),
    });
    await ok(
      api('post', '/comptabilite/tva/liquidation').send({
        mois: j('01'),
        journalId: od,
        compteDue: '4441',
        compteCredit: '4449',
      }),
    );
    expect((await etats()).tva).toBe('ok');
  });

  it('bloque tant que le compte d’un propriétaire ne colle pas à ce que la gestion lui doit', async () => {
    await ok(
      api('post', '/comptabilite/comptes').send({
        numero: '471100',
        intitule: 'Mandants — loyers à reverser',
        collectif: true,
        lettrable: true,
      }),
    );
    await ok(
      api('post', '/comptabilite/rattachements/collectifs/proprietaire').send({
        compteNumero: '471100',
      }),
    );
    const proprietaire = await context.prisma.proprietaire.create({
      data: { matricule: 'PRO-2026-0015', firstName: 'Awa', lastName: 'Sarr' },
    });
    await context.prisma.compteTiers.create({
      data: {
        code: 'PRO00015',
        type: 'proprietaire',
        intitule: 'Awa Sarr',
        proprietaireId: proprietaire.id,
      },
    });
    // Une écriture à la main au crédit du propriétaire, que la gestion ne connaît pas.
    const p = await piece(j('01-18'), 'Fonds reçus pour le propriétaire', [
      { compteNumero: '5711', debit: '75000', credit: '0' },
      {
        compteNumero: '471100',
        tiersCode: 'PRO00015',
        debit: '0',
        credit: '75000',
      },
    ]);
    const s = await situation();
    expect(s.controles.find((c) => c.code === 'mandants')).toMatchObject({
      etat: 'bloquant',
    });
    await ok(
      api('post', `/comptabilite/pieces/${p}/contre-passer`).send({
        date: j('01-19'),
        motif: 'Fonds à passer par la gestion locative',
      }),
    );
    expect((await etats()).mandants).toBe('ok');
  });

  it('ferme janvier une fois tout au vert, garde ses soldes, et la balance ne change pas', async () => {
    const avant = await balance(j('02-01'), j('12-31'));
    const avantTiers = await balance(j('02-01'), j('12-31'), 'tiers');
    const s = await situation();
    expect(s.controles.filter((c) => c.etat !== 'ok')).toEqual([]);
    expect(s.peutFermer).toBe(true);
    await ok(api('post', `/comptabilite/periodes/${janvier}/cloturer`));

    const periode = await context.prisma.periodeComptable.findUniqueOrThrow({
      where: { id: janvier },
    });
    expect(periode.statut).toBe('cloturee');
    expect(periode.soldesGardesLe).not.toBeNull();
    // Les soldes gardés valent les écritures validées du mois, compte par compte.
    const gardes = await context.prisma.soldeMensuel.findMany({
      where: { periodeId: janvier },
    });
    const parCompte = new Map<string, number>();
    for (const g of gardes)
      parCompte.set(
        g.compteNumero,
        (parCompte.get(g.compteNumero) ?? 0) +
          Number(g.debit) -
          Number(g.credit),
      );
    expect(parCompte.get('5211')).toBe(-62500);
    expect(parCompte.get('6052')).toBe(60000);
    expect([...parCompte.values()].reduce((t, v) => t + v, 0)).toBe(0);
    // La balance qui part des soldes gardés est la même qu'avant la clôture.
    expect(await balance(j('02-01'), j('12-31'))).toEqual(avant);
    expect(await balance(j('02-01'), j('12-31'), 'tiers')).toEqual(avantTiers);

    // Un mois clôturé refuse toute écriture.
    const refus = await api('post', '/comptabilite/pieces').send({
      journalId: od,
      date: j('01-30'),
      libelle: 'Trop tard',
      lignes: [
        {
          compteNumero: '6052',
          sectionCode: 'STR',
          debit: '1000',
          credit: '0',
        },
        { compteNumero: '5711', debit: '0', credit: '1000' },
      ],
    });
    expect(refus.status).toBe(400);

    // La page dit qu'il est clôturé, sans contrôles à refaire.
    const apres = await situation();
    expect(apres.controles).toEqual([]);
    expect(apres).toMatchObject({ peutFermer: false, peutRouvrir: true });
  });

  it('efface les soldes gardés à la réouverture', async () => {
    await ok(
      api('post', `/comptabilite/periodes/${janvier}/rouvrir`).send({
        motif: 'Correction d’une facture',
      }),
    );
    expect(
      await context.prisma.soldeMensuel.count({
        where: { periodeId: janvier },
      }),
    ).toBe(0);
    const periode = await context.prisma.periodeComptable.findUniqueOrThrow({
      where: { id: janvier },
    });
    expect(periode).toMatchObject({ statut: 'ouverte', soldesGardesLe: null });
  });
});
