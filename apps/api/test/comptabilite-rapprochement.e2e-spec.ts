process.env.LOGIN_RATE_LIMIT_MAX = '100';

import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createE2eApp, type E2eContext } from './helpers/e2e-app';
import { describeE2e } from './helpers/e2e-database';

/**
 * Comptabilité générale, étape 12 : le rapprochement bancaire. Le relevé importé dans Finances est pointé sur les
 * écritures du compte 5211 de la banque ; les frais sans écriture se comptabilisent depuis l'écran ; l'état de fin de
 * mois se calcule et se conserve.
 */
describeE2e('Comptabilité — rapprochement bancaire (e2e)', () => {
  let app: INestApplication;
  let context: E2eContext;
  let tokenCompta: string;
  let tokenDg: string;
  let tokenLecteur: string;
  let banque: string;
  let journalBanque: string;

  const PASSWORD = 'MotDePasse-Solide-2026';
  const annee = new Date().getUTCFullYear();
  const j = (mmjj: string) => `${annee}-${mmjj}`;
  const FIN_MARS = j('03-31');

  const login = async (email: string): Promise<string> => {
    const response = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email, password: PASSWORD });
    expect(response.status).toBe(201);
    return response.body.accessToken as string;
  };
  const api = (
    methode: 'get' | 'post' | 'delete',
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

  type Releve = {
    id: string;
    date: string;
    libelle: string;
    montant: number;
    statutFinances: string;
    motifFinances: string | null;
  };
  type Ecriture = {
    id: string;
    date: string;
    libelle: string;
    montant: number;
  };
  type Etat = {
    releve: Releve[];
    ecritures: Ecriture[];
    pointees: { mode: string; releve: Releve; ecriture: Ecriture }[];
    calcul: {
      soldeComptable: number;
      ecrituresEnAttente: number;
      releveNonComptabilise: number;
      soldeReleveAttendu: number;
    };
    enregistre: { id: string; ecart: number; soldeReleve: number } | null;
    historique: { id: string; au: string }[];
  };
  const etat = (au = FIN_MARS): Promise<Etat> =>
    ok(api('get', `/comptabilite/rapprochement/${banque}?au=${au}`));

  /** Une pièce validée dans le journal de la banque : la banque d'un côté, le capital de l'autre (pour l'essai). */
  const pieceBanque = async (
    date: string,
    libelle: string,
    montant: number,
    reference: string | null = null,
  ) => {
    const m = String(Math.abs(montant));
    const p = await ok(
      api('post', '/comptabilite/pieces').send({
        journalId: journalBanque,
        date,
        libelle,
        reference,
        lignes: [
          {
            compteNumero: '5211',
            debit: montant > 0 ? m : '0',
            credit: montant > 0 ? '0' : m,
          },
          {
            compteNumero: '1011',
            debit: montant > 0 ? '0' : m,
            credit: montant > 0 ? m : '0',
          },
        ],
      }),
    );
    await ok(api('post', `/comptabilite/pieces/${p.id}/valider`));
    return p.id as string;
  };

  beforeAll(async () => {
    context = await createE2eApp();
    app = context.app;
    const { data } = context;
    const roles = {
      compta: await data.seedRoleWithPermissions('comptable_compta12', [
        'finances:consulter',
        'finances:creer',
        'finances:valider',
        'comptabilite:consulter',
        'comptabilite:creer',
        'comptabilite:modifier',
        'comptabilite:valider',
        'comptabilite:exporter',
        'comptabilite:administrer',
      ]),
      dg: await data.seedRoleWithPermissions('dg_compta12', [
        'finances:consulter',
        'finances:administrer',
      ]),
      lecteur: await data.seedRoleWithPermissions('lecteur_compta12', [
        'comptabilite:consulter',
      ]),
    };
    for (const [email, role] of [
      ['comptable@mtm.sn', roles.compta],
      ['dg@mtm.sn', roles.dg],
      ['lecteur@mtm.sn', roles.lecteur],
    ] as const) {
      const user = await data.seedUser({ email, password: PASSWORD });
      await data.linkUserRole(user.id, role.id);
    }
    tokenCompta = await login('comptable@mtm.sn');
    tokenDg = await login('dg@mtm.sn');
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
  });

  afterAll(async () => {
    await context.close();
  });

  it('demande le rattachement de la banque à un compte 52x', async () => {
    const e = await etat();
    expect(e.calcul).toBeNull();
    expect(
      (
        await api(
          'post',
          `/comptabilite/rapprochement/${banque}/automatique`,
        ).send({})
      ).status,
    ).toBe(400);
    await ok(
      api('post', `/comptabilite/rattachements/tresorerie/${banque}`).send({
        compteNumero: '5211',
      }),
    );
    journalBanque = (
      await context.prisma.journalComptable.findFirstOrThrow({
        where: { compteTresorerieId: banque },
      })
    ).id;
    const comptes = await ok(api('get', '/comptabilite/rapprochement/comptes'));
    expect(comptes).toEqual([
      expect.objectContaining({
        id: banque,
        compte: expect.objectContaining({ numero: '5211' }),
      }),
    ]);
  });

  let encaissement: string;

  it('pointe automatiquement ce qui est sans ambiguïté, et calcule l’état de fin de mois', async () => {
    encaissement = await pieceBanque(
      j('03-02'),
      'Virement client Fall',
      500_000,
    );
    await pieceBanque(j('03-10'), 'Chèque fournisseur', -150_000, 'CHQ 0012');
    await pieceBanque(j('03-28'), 'Dépôt de fin de mois', 80_000);

    const csv = [
      'Date;Libellé;Référence;Montant',
      // Avant la première écriture du compte : la comptabilité ne suivait pas encore la banque.
      `${j('02-15')};Ancien mouvement;;999`,
      `${j('03-03')};Virement reçu Fall;;500 000`,
      `${j('03-12')};Paiement chèque 0012;CHQ 0012;-150 000`,
      `${j('03-25')};Frais de tenue de compte;;-2 500`,
      `${j('03-30')};Agios;;-1 200`,
      // Le dépôt du 28 n'arrive en banque qu'en avril.
      `${j('04-01')};Remise espèces;;80 000`,
    ].join('\n');
    await ok(
      api('post', `/finances/rapprochement/${banque}/import`).attach(
        'file',
        Buffer.from(csv, 'utf8'),
        { filename: 'releve.csv', contentType: 'text/csv' },
      ),
    );

    // Lecture seule : un simple consultant ne pointe pas.
    expect(
      (
        await api(
          'post',
          `/comptabilite/rapprochement/${banque}/automatique`,
          tokenLecteur,
        ).send({ au: FIN_MARS })
      ).status,
    ).toBe(403);
    expect(
      await ok(
        api('post', `/comptabilite/rapprochement/${banque}/automatique`).send({
          au: FIN_MARS,
        }),
      ),
    ).toEqual({ pointees: 2 });

    const e = await etat();
    expect(e.pointees.map((p) => [p.mode, p.releve.montant])).toEqual([
      ['automatique', 500_000],
      ['automatique', -150_000],
    ]);
    expect(e.ecritures.map((x) => x.montant)).toEqual([80_000]);
    expect(e.releve.map((x) => x.montant)).toEqual([-2_500, -1_200]);
    // Le relevé de mars finit à 500 000 - 150 000 - 2 500 - 1 200 = 346 300 : le solde comptable, moins le dépôt pas
    // encore passé en banque, plus les frais pas encore comptabilisés.
    expect(e.calcul).toEqual({
      soldeComptable: 430_000,
      ecrituresEnAttente: 80_000,
      releveNonComptabilise: -3_700,
      soldeReleveAttendu: 346_300,
    });

    const enregistre = await ok(
      api('post', `/comptabilite/rapprochement/${banque}/etats`).send({
        au: FIN_MARS,
        soldeReleve: 346_300,
      }),
    );
    expect(enregistre).toMatchObject({ ecart: 0, soldeComptable: 430_000 });
  });

  it('refuse de pointer des montants différents, et dépointe', async () => {
    const e = await etat();
    const agios = e.releve.find((l) => l.libelle === 'Agios')!;
    const depot = e.ecritures[0];
    const refus = await api(
      'post',
      '/comptabilite/rapprochement/pointages',
    ).send({
      releveLigneId: agios.id,
      ligneId: depot.id,
    });
    expect(refus.status).toBe(400);
    expect(refus.body.message).toMatch(/montants diffèrent/);

    const fall = e.pointees[0];
    await ok(
      api('delete', `/comptabilite/rapprochement/pointages/${fall.releve.id}`),
    );
    const apres = await etat();
    expect(apres.releve.map((l) => l.montant)).toContain(500_000);
    expect(apres.ecritures.map((l) => l.montant)).toContain(500_000);
    await ok(
      api('post', '/comptabilite/rapprochement/pointages').send({
        releveLigneId: fall.releve.id,
        ligneId: fall.ecriture.id,
      }),
    );
    // Une ligne déjà pointée ne se pointe pas deux fois.
    expect(
      (
        await api('post', '/comptabilite/rapprochement/pointages').send({
          releveLigneId: fall.releve.id,
          ligneId: fall.ecriture.id,
        })
      ).status,
    ).toBe(409);
    expect(
      (await etat()).pointees.find((p) => p.mode === 'manuel'),
    ).toBeDefined();
    expect(encaissement).toBeTruthy();
  });

  it('comptabilise les frais depuis le relevé : pièce validée dans le journal de la banque, pointée', async () => {
    const frais = (await etat()).releve.find(
      (l) => l.libelle === 'Frais de tenue de compte',
    )!;
    const r = await ok(
      api(
        'post',
        `/comptabilite/rapprochement/releve/${frais.id}/comptabiliser`,
      ).send({ compteNumero: '6311', sectionCode: 'STR' }),
    );
    expect(r.numero).toMatch(/-\d+$/);
    const piece = await context.prisma.pieceComptable.findUniqueOrThrow({
      where: { id: r.pieceId },
      include: { lignes: { orderBy: { ordre: 'asc' } } },
    });
    expect(piece).toMatchObject({
      statut: 'validee',
      journalId: journalBanque,
    });
    expect(
      piece.lignes.map((l) => [
        l.compteNumero,
        Number(l.debit),
        Number(l.credit),
      ]),
    ).toEqual([
      ['6311', 2_500, 0],
      ['5211', 0, 2_500],
    ]);
    // Deux fois : refusé.
    expect(
      (
        await api(
          'post',
          `/comptabilite/rapprochement/releve/${frais.id}/comptabiliser`,
        ).send({ compteNumero: '6311', sectionCode: 'STR' })
      ).status,
    ).toBe(409);

    const e = await etat();
    expect(e.releve.map((l) => l.montant)).toEqual([-1_200]);
    expect(e.pointees.find((p) => p.mode === 'comptabilise')).toBeDefined();
    // L'équation tient toujours : 427 500 - 80 000 - 1 200 = 346 300.
    expect(e.calcul.soldeReleveAttendu).toBe(346_300);
    expect(e.enregistre?.ecart).toBe(0);

    // Dans Finances, la ligne est marquée comme traitée en comptabilité.
    const ligne = await context.prisma.releveLigne.findUniqueOrThrow({
      where: { id: frais.id },
    });
    expect(ligne.statut).toBe('ignore');
    expect(ligne.motifIgnore).toMatch(/Comptabilisé directement/);
  });

  it('pointe en avril le dépôt de fin mars, sans changer l’état de mars', async () => {
    expect(
      await ok(
        api('post', `/comptabilite/rapprochement/${banque}/automatique`).send({
          au: j('04-30'),
        }),
      ),
    ).toEqual({ pointees: 1 });
    const mars = await etat();
    expect(mars.ecritures.map((l) => l.montant)).toEqual([80_000]);
    expect(mars.calcul.soldeReleveAttendu).toBe(346_300);
    const avril = await etat(j('04-30'));
    expect(avril.ecritures).toEqual([]);
    expect(avril.releve.map((l) => l.montant)).toEqual([-1_200]);
    expect(avril.calcul.soldeReleveAttendu).toBe(346_300 + 80_000);
  });

  it('conserve l’état de mars et le remet en PDF', async () => {
    const e = await etat();
    expect(e.historique.map((h) => h.au)).toEqual([FIN_MARS]);
    const pdf = await api(
      'get',
      `/comptabilite/rapprochement/etats/${e.enregistre!.id}/pdf`,
    )
      .buffer(true)
      .parse((res, fin) => {
        const morceaux: Buffer[] = [];
        res.on('data', (m: Buffer) => morceaux.push(m));
        res.on('end', () => fin(null, Buffer.concat(morceaux)));
      });
    expect(pdf.status).toBe(200);
    expect(pdf.headers['content-type']).toMatch(/application\/pdf/);
    expect((pdf.body as Buffer).subarray(0, 4).toString()).toBe('%PDF');
    expect(
      (
        await api(
          'get',
          `/comptabilite/rapprochement/etats/${e.enregistre!.id}/pdf`,
          tokenLecteur,
        )
      ).status,
    ).toBe(403);
  });
});
