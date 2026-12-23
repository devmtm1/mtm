process.env.LOGIN_RATE_LIMIT_MAX = '100';

import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createE2eApp, type E2eContext } from './helpers/e2e-app';
import { describeE2e } from './helpers/e2e-database';

/**
 * Comptabilité générale, étape 18 : l'analytique et le tableau de bord. Des honoraires de gestion locative, une
 * commission de vente, le loyer du bureau, une pièce au brouillard. La somme des résultats par activité égale le
 * résultat total (et celui du compte de résultat) ; les soldes de gestion mois par mois redonnent ceux de la
 * période ; le tableau de bord et celui de la Direction lisent la comptabilité validée.
 */
describeE2e('Comptabilité — analytique et tableau de bord (e2e)', () => {
  let app: INestApplication;
  let context: E2eContext;
  let token: string;
  let od: string;
  let exercice: string;

  const PASSWORD = 'MotDePasse-Solide-2026';
  const annee = new Date().getUTCFullYear();
  const j = (mmjj: string) => `${annee}-${mmjj}`;

  const api = (chemin: string) =>
    request(app.getHttpServer())
      .get(`/api${chemin}`)
      .set('Authorization', `Bearer ${token}`);
  const ok = async (r: request.Test) => {
    const reponse = await r;
    if (![200, 201].includes(reponse.status)) {
      throw new Error(`${reponse.status} ${JSON.stringify(reponse.body)}`);
    }
    return reponse.body;
  };
  const poster = (chemin: string, corps: object = {}) =>
    request(app.getHttpServer())
      .post(`/api${chemin}`)
      .set('Authorization', `Bearer ${token}`)
      .send(corps);
  const piece = async (
    date: string,
    libelle: string,
    lignes: Array<Record<string, string>>,
    valider = true,
  ) => {
    const p = await ok(poster('/comptabilite/pieces', { journalId: od, date, libelle, lignes }));
    if (valider) await ok(poster(`/comptabilite/pieces/${p.id}/valider`));
  };

  beforeAll(async () => {
    context = await createE2eApp();
    app = context.app;
    const { data } = context;
    const role = await data.seedRoleWithPermissions('direction_compta18', [
      'comptabilite:consulter',
      'comptabilite:creer',
      'comptabilite:modifier',
      'comptabilite:valider',
      'comptabilite:administrer',
      'rapports:administrer',
      'rapports:consulter',
      'finances:consulter',
    ]);
    const user = await data.seedUser({ email: 'direction@mtm.sn', password: PASSWORD });
    await data.linkUserRole(user.id, role.id);
    const login = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: 'direction@mtm.sn', password: PASSWORD });
    token = login.body.accessToken as string;

    await ok(poster('/comptabilite/comptes/completer'));
    await ok(poster('/comptabilite/journaux/usuels'));
    await ok(poster('/comptabilite/sections/usuelles'));
    await ok(poster('/comptabilite/exercices', { debut: j('01-01'), fin: j('12-31') }));
    exercice = (await context.prisma.exerciceComptable.findFirstOrThrow()).id;
    od = (await context.prisma.journalComptable.findUniqueOrThrow({ where: { code: 'OD' } })).id;

    await piece(j('01-15'), 'Honoraires de gestion', [
      { compteNumero: '5211', debit: '1000000', credit: '0' },
      { compteNumero: '7061', sectionCode: 'LOC', debit: '0', credit: '1000000' },
    ]);
    await piece(j('02-10'), 'Commission de vente', [
      { compteNumero: '5211', debit: '600000', credit: '0' },
      { compteNumero: '7062', sectionCode: 'VEN', debit: '0', credit: '600000' },
    ]);
    await piece(j('02-20'), 'Loyer du bureau', [
      { compteNumero: '6222', sectionCode: 'STR', debit: '300000', credit: '0' },
      { compteNumero: '5211', debit: '0', credit: '300000' },
    ]);
    await piece(
      j('02-25'),
      'Pas encore validée',
      [
        { compteNumero: '6222', sectionCode: 'STR', debit: '50000', credit: '0' },
        { compteNumero: '5211', debit: '0', credit: '50000' },
      ],
      false,
    );
  });

  afterAll(async () => {
    await context.close();
  });

  it('additionne les résultats par activité pour retrouver le résultat du compte de résultat', async () => {
    const a = await ok(api(`/comptabilite/analytique?exerciceId=${exercice}`));
    expect(a.total).toEqual({ produits: 1_600_000, charges: 300_000, resultat: 1_300_000 });
    const sections = a.parSection.lignes as { code: string; resultat: number; produits: number; charges: number }[];
    const somme =
      sections.reduce((t, s) => t + s.resultat, 0) + (a.parSection.sansActivite?.resultat ?? 0);
    expect(somme).toBe(1_300_000);
    expect(sections.find((s) => s.code === 'LOC')).toMatchObject({ produits: 1_000_000, resultat: 1_000_000 });
    expect(sections.find((s) => s.code === 'STR')).toMatchObject({ charges: 300_000, resultat: -300_000 });

    const ef = await ok(api(`/comptabilite/etats-financiers?exerciceId=${exercice}`));
    expect(ef.resultat.find((l: { code: string }) => l.code === 'XI').montant).toBe(somme);

    // Rien n'est rattaché à un dossier de l'ERP : tout est hors dossier.
    expect(a.parDossier.groupes).toEqual([]);
    expect(a.parDossier.horsDossier.resultat).toBe(1_300_000);
  });

  it('donne les soldes de gestion mois par mois, dont la somme fait ceux de la période', async () => {
    const a = await ok(api(`/comptabilite/analytique?exerciceId=${exercice}`));
    expect(a.soldes.mois).toHaveLength(12);
    const xi = a.soldes.lignes.find((l: { code: string }) => l.code === 'XI');
    expect(xi.valeurs[0]).toBe(1_000_000);
    expect(xi.valeurs[1]).toBe(300_000);
    expect(xi.valeurs.reduce((t: number, v: number) => t + v, 0)).toBe(xi.total);
    const xb = a.soldes.lignes.find((l: { code: string }) => l.code === 'XB');
    expect(xb.total).toBe(1_600_000);
    expect(a.mensuel[1]).toMatchObject({ periode: j('02').slice(0, 7), produits: 600_000, charges: 300_000 });

    const fevrier = await ok(api(`/comptabilite/analytique?exerciceId=${exercice}&du=${j('02-01')}&au=${j('02-28')}`));
    expect(fevrier.total.resultat).toBe(300_000);
    expect(fevrier.soldes.mois).toEqual([`${annee}-02`]);
  });

  it('résume la comptabilité pour la Direction, pièces validées seulement', async () => {
    const t = await ok(api(`/comptabilite/tableau-de-bord?exerciceId=${exercice}`));
    expect(t.accueil).toMatchObject({ resultat: 1_300_000, chiffreAffaires: 1_600_000, tresorerie: 1_300_000 });
    expect(t.aVerifier).toMatchObject({
      brouillard: { nombre: 1, montant: 50_000 },
      evenementsEnErreur: 0,
      comptesSansRubrique: 0,
      etatsJustes: true,
    });
    // Les graphiques : charges par famille (total = charges du résultat), argent à fin de mois, dernières pièces.
    const totalCharges = t.accueil.chargesParCategorie.reduce((x: number, c: { montant: number }) => x + c.montant, 0);
    expect(totalCharges).toBe(300_000);
    expect(t.accueil.tresorerieMensuelle).toHaveLength(12);
    expect(t.accueil.tresorerieMensuelle.at(-1).solde).toBe(1_300_000);
    expect(t.accueil.dernieresPieces.length).toBeGreaterThan(0);
    expect(t.accueil.dernieresPieces.length).toBeLessThanOrEqual(5);
    expect(t.bilan).toMatchObject({ statut: 'ouvert', moisClotures: 0, moisTotal: 12, totalBilan: 1_300_000 });
    expect(t.finDeMois?.libelle).toMatch(/Janvier/i);

    const d = await ok(api('/pilotage/direction'));
    expect(d.comptabilite).toMatchObject({
      exercice: String(annee),
      resultat: 1_300_000,
      chiffreAffaires: 1_600_000,
      aVerifier: 1,
    });
  });
});
