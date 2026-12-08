process.env.LOGIN_RATE_LIMIT_MAX = '100';

import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createE2eApp, type E2eContext } from './helpers/e2e-app';
import { describeE2e } from './helpers/e2e-database';

/**
 * Comptabilité générale, étape 6 : les états. La balance s'équilibre colonne par colonne ; le solde de chaque compte
 * au grand livre est celui de la balance ; les journaux et le centralisateur reprennent les mêmes pièces ; les exports
 * PDF et Excel sortent, avec la permission d'exporter.
 */
describeE2e('Comptabilité — états (e2e)', () => {
  let app: INestApplication;
  let context: E2eContext;
  let tokenComptable: string;
  let tokenLecteur: string;

  const PASSWORD = 'MotDePasse-Solide-2026';
  const NOVEMBRE = 'du=2026-11-01&au=2026-11-30';

  const login = async (email: string): Promise<string> => {
    const response = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email, password: PASSWORD });
    expect(response.status).toBe(201);
    return response.body.accessToken as string;
  };
  const appel = (
    methode: 'get' | 'post',
    token: string,
    chemin: string,
    corps?: object,
  ) => {
    const r = request(app.getHttpServer())
      [methode](`/api${chemin}`)
      .set('Authorization', `Bearer ${token}`);
    return corps ? r.send(corps) : r;
  };
  /** Un fichier téléchargé, lu tel quel (PDF, classeur). */
  const binaire = (chemin: string) =>
    appel('get', tokenComptable, chemin)
      .buffer(true)
      .parse((res, fin) => {
        const morceaux: Buffer[] = [];
        res.on('data', (m: Buffer) => morceaux.push(m));
        res.on('end', () => fin(null, Buffer.concat(morceaux)));
      });
  const ok = async (r: request.Test) => {
    const reponse = await r;
    if (![200, 201].includes(reponse.status)) {
      throw new Error(`${reponse.status} ${JSON.stringify(reponse.body)}`);
    }
    return reponse.body;
  };

  type Sens = { debit: number; credit: number };
  type Balance = {
    lignes: Array<{
      cle: string;
      ouverture: Sens;
      mouvements: Sens;
      solde: Sens;
    }>;
    classes: Array<{ classe: number; solde: Sens }>;
    totaux: { ouverture: Sens; mouvements: Sens; solde: Sens };
    ecarts: string[];
    filtre: boolean;
  };
  type GrandLivre = {
    comptes: Array<{
      cle: string;
      report: number;
      solde: number;
      lignes: Array<{
        piece: string | null;
        solde: number;
        debit: number;
        credit: number;
        contrepartie: string | null;
      }>;
    }>;
  };

  const equilibree = (b: Balance) => {
    for (const k of ['ouverture', 'mouvements', 'solde'] as const) {
      expect(b.totaux[k].debit).toBe(b.totaux[k].credit);
    }
    expect(b.ecarts).toEqual([]);
  };

  beforeAll(async () => {
    context = await createE2eApp();
    app = context.app;
    const { data } = context;
    const comptable = await data.seedRoleWithPermissions('tenue_comptable', [
      'comptabilite:consulter',
      'comptabilite:creer',
      'comptabilite:valider',
      'comptabilite:administrer',
      'comptabilite:exporter',
    ]);
    const lecteur = await data.seedRoleWithPermissions('lecteur_compta', [
      'comptabilite:consulter',
    ]);
    for (const [email, role] of [
      ['comptable@mtm.sn', comptable],
      ['lecteur@mtm.sn', lecteur],
    ] as const) {
      const user = await data.seedUser({ email, password: PASSWORD });
      await data.linkUserRole(user.id, role.id);
    }
    tokenComptable = await login('comptable@mtm.sn');
    tokenLecteur = await login('lecteur@mtm.sn');

    await ok(appel('post', tokenComptable, '/comptabilite/comptes/completer'));
    await ok(appel('post', tokenComptable, '/comptabilite/journaux/usuels'));
    await ok(appel('post', tokenComptable, '/comptabilite/sections/usuelles'));
    const journalBQ = (
      await ok(
        appel('post', tokenComptable, '/comptabilite/journaux', {
          code: 'BQ1',
          intitule: 'Banque CBAO',
          type: 'tresorerie',
          compteNumero: '5211',
        }),
      )
    ).id as string;
    const journaux = (await ok(
      appel('get', tokenComptable, '/comptabilite/journaux'),
    )) as { id: string; code: string }[];
    const journalHA = journaux.find((j) => j.code === 'HA')!.id;
    await ok(
      appel('post', tokenComptable, '/comptabilite/exercices', {
        debut: '2026-01-01',
        fin: '2026-12-31',
      }),
    );
    await ok(
      appel('post', tokenComptable, '/comptabilite/tiers/fournisseurs', {
        nom: 'Senelec',
      }),
    );

    const piece = async (
      journalId: string,
      date: string,
      libelle: string,
      lignes: object[],
      valider = true,
    ) => {
      const p = await ok(
        appel('post', tokenComptable, '/comptabilite/pieces', {
          journalId,
          date,
          libelle,
          lignes,
        }),
      );
      if (valider) {
        await ok(
          appel('post', tokenComptable, `/comptabilite/pieces/${p.id}/valider`),
        );
      }
    };
    // Octobre : la facture d'électricité (elle fait l'ouverture de novembre).
    await piece(journalHA, '2026-10-10', 'Facture électricité octobre', [
      { compteNumero: '6052', sectionCode: 'STR', debit: '118000' },
      { compteNumero: '4011', tiersCode: 'FRS00001', credit: '118000' },
    ]);
    // Novembre : un règlement partiel par la banque, et une deuxième facture.
    await piece(journalBQ, '2026-11-20', 'Règlement Senelec', [
      { compteNumero: '4011', tiersCode: 'FRS00001', debit: '95000' },
      { compteNumero: '5211', credit: '95000' },
    ]);
    await piece(journalHA, '2026-11-25', 'Facture électricité novembre', [
      { compteNumero: '6052', sectionCode: 'STR', debit: '50000.50' },
      { compteNumero: '4011', tiersCode: 'FRS00001', credit: '50000.50' },
    ]);
    // Une pièce au brouillard : elle ne compte que si on le demande.
    await piece(
      journalHA,
      '2026-11-28',
      'Facture eau (au brouillard)',
      [
        { compteNumero: '6051', sectionCode: 'STR', debit: '20000' },
        { compteNumero: '4011', tiersCode: 'FRS00001', credit: '20000' },
      ],
      false,
    );
  });

  afterAll(async () => {
    await context.close();
  });

  it('équilibre la balance générale colonne par colonne', async () => {
    const b = (await ok(
      appel('get', tokenLecteur, `/comptabilite/etats/balance?${NOVEMBRE}`),
    )) as Balance;
    equilibree(b);
    const ligne = (cle: string) => b.lignes.find((l) => l.cle === cle)!;
    expect(ligne('4011')).toMatchObject({
      ouverture: { debit: 0, credit: 118000 },
      mouvements: { debit: 95000, credit: 50000.5 },
      solde: { debit: 0, credit: 73000.5 },
    });
    expect(ligne('6052').solde).toEqual({ debit: 168000.5, credit: 0 });
    expect(b.lignes.map((l) => l.cle)).not.toContain('6051');
    expect(b.classes.map((c) => c.classe)).toEqual([4, 5, 6]);
    expect(b.filtre).toBe(false);

    // Avec le brouillard, la facture d'eau entre, et la balance reste juste.
    const simulee = (await ok(
      appel(
        'get',
        tokenLecteur,
        `/comptabilite/etats/balance?${NOVEMBRE}&brouillard=true`,
      ),
    )) as Balance;
    equilibree(simulee);
    expect(simulee.lignes.find((l) => l.cle === '6051')!.solde.debit).toBe(
      20000,
    );
  });

  it('finit chaque compte du grand livre sur le solde de la balance', async () => {
    const b = (await ok(
      appel('get', tokenLecteur, `/comptabilite/etats/balance?${NOVEMBRE}`),
    )) as Balance;
    const g = (await ok(
      appel('get', tokenLecteur, `/comptabilite/etats/grand-livre?${NOVEMBRE}`),
    )) as GrandLivre;
    expect(g.comptes.map((c) => c.cle)).toEqual(b.lignes.map((l) => l.cle));
    for (const compte of g.comptes) {
      const ligne = b.lignes.find((l) => l.cle === compte.cle)!;
      const attendu = ligne.solde.debit - ligne.solde.credit;
      expect(compte.solde).toBeCloseTo(attendu, 2);
      const fin = compte.lignes.length
        ? compte.lignes[compte.lignes.length - 1].solde
        : compte.report;
      expect(fin).toBeCloseTo(attendu, 2);
    }

    const fournisseur = g.comptes.find((c) => c.cle === '4011')!;
    expect(fournisseur.report).toBe(-118000);
    expect(fournisseur.lignes).toEqual([
      expect.objectContaining({
        piece: 'BQ1-2026-00001',
        debit: 95000,
        solde: -23000,
        contrepartie: 'FRS00001',
      }),
      expect.objectContaining({
        piece: 'HA-2026-00002',
        credit: 50000.5,
        solde: -73000.5,
      }),
    ]);

    // Un seul compte, demandé par sa borne : « 52 » à « 52 » ramène 5211.
    const banque = (await ok(
      appel(
        'get',
        tokenLecteur,
        `/comptabilite/etats/grand-livre?${NOVEMBRE}&compteDe=52&compteA=52`,
      ),
    )) as GrandLivre;
    expect(banque.comptes.map((c) => c.cle)).toEqual(['5211']);
  });

  it('tient la balance et le grand livre des tiers', async () => {
    const b = (await ok(
      appel('get', tokenLecteur, '/comptabilite/etats/balance?type=tiers'),
    )) as Balance;
    expect(b.lignes).toEqual([
      expect.objectContaining({
        cle: 'FRS00001',
        solde: { debit: 0, credit: 73000.5 },
      }),
    ]);
    expect(b.filtre).toBe(true);

    const g = (await ok(
      appel(
        'get',
        tokenLecteur,
        '/comptabilite/etats/grand-livre?type=tiers&tiersCode=frs00001',
      ),
    )) as GrandLivre;
    expect(g.comptes).toHaveLength(1);
    expect(g.comptes[0].lignes.map((l) => l.contrepartie)).toEqual([
      '4011',
      '4011',
      '4011',
    ]);
    expect(g.comptes[0].solde).toBe(-73000.5);
  });

  it('liste les journaux et les centralise mois par mois', async () => {
    const j = (await ok(
      appel('get', tokenLecteur, '/comptabilite/etats/journaux'),
    )) as {
      journaux: Array<{
        journal: { code: string };
        pieces: Array<{ numero: string | null }>;
        totaux: Sens;
      }>;
      centralisateur: Array<{ journal: string; mois: string } & Sens>;
      totaux: Sens;
    };
    expect(j.journaux.map((x) => x.journal.code)).toEqual(['BQ1', 'HA']);
    expect(j.journaux[1].pieces.map((p) => p.numero)).toEqual([
      'HA-2026-00001',
      'HA-2026-00002',
    ]);
    expect(j.centralisateur).toEqual([
      { journal: 'BQ1', mois: '2026-11', debit: 95000, credit: 95000 },
      { journal: 'HA', mois: '2026-10', debit: 118000, credit: 118000 },
      { journal: 'HA', mois: '2026-11', debit: 50000.5, credit: 50000.5 },
    ]);
    expect(j.totaux).toEqual({ debit: 263000.5, credit: 263000.5 });
  });

  it('refuse une période à l’envers ou hors de l’exercice', async () => {
    const envers = await appel(
      'get',
      tokenLecteur,
      '/comptabilite/etats/balance?du=2026-11-30&au=2026-11-01',
    );
    expect(envers.status).toBe(400);
    expect(envers.body.message).toMatch(/précède/);
    const dehors = await appel(
      'get',
      tokenLecteur,
      '/comptabilite/etats/balance?du=2026-11-01&au=2027-01-31',
    );
    expect(dehors.status).toBe(400);
  });

  it('exporte en PDF et en Excel, avec la permission d’exporter', async () => {
    expect(
      (
        await appel(
          'get',
          tokenLecteur,
          '/comptabilite/etats/balance/export?format=pdf',
        )
      ).status,
    ).toBe(403);

    for (const etat of ['balance', 'grand-livre', 'journaux']) {
      const pdf = await binaire(
        `/comptabilite/etats/${etat}/export?format=pdf&${NOVEMBRE}`,
      );
      expect(pdf.status).toBe(200);
      expect(pdf.headers['content-type']).toContain('application/pdf');
      expect(pdf.headers['content-disposition']).toContain(
        `${etat}-2026-2026-11-01-2026-11-30.pdf`,
      );
      expect((pdf.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');

      const xlsx = await binaire(
        `/comptabilite/etats/${etat}/export?format=xlsx`,
      );
      expect(xlsx.status).toBe(200);
      // Un classeur Excel est une archive zip : il commence par « PK ».
      expect((xlsx.body as Buffer).subarray(0, 2).toString()).toBe('PK');
    }

    const mauvais = await appel(
      'get',
      tokenComptable,
      '/comptabilite/etats/balance/export?format=csv',
    );
    expect(mauvais.status).toBe(400);
  });
});
