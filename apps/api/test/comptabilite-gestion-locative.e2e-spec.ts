process.env.LOGIN_RATE_LIMIT_MAX = '100';

import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { LOGO_PAR_DEFAUT_BASE64 } from '../src/common/pdf/logo-defaut';
import { createE2eApp, type E2eContext } from './helpers/e2e-app';
import { describeE2e } from './helpers/e2e-database';

/**
 * Comptabilité générale, étape 8 : le branchement de la gestion locative. Un loyer encaissé crédite le propriétaire,
 * qui supporte les honoraires de gestion et leur TVA ; le reversement solde son compte. Cautions des baux et des
 * séjours, règlements de séjours, et rejet d'un encaissement déjà comptabilisé (contre-passation).
 */
describeE2e('Comptabilité — gestion locative (e2e)', () => {
  let app: INestApplication;
  let context: E2eContext;
  let tokenGestion: string;
  let tokenCompta: string;
  let tokenDg: string;
  let proprietaireId: string;
  let locataireId: string;
  let codeProprietaire: string;

  const PASSWORD = 'MotDePasse-Solide-2026';
  const aujourdhui = new Date().toISOString().slice(0, 10);
  const annee = aujourdhui.slice(0, 4);
  const jour = (jours: number): string =>
    new Date(Date.now() + jours * 86_400_000).toISOString().slice(0, 10);

  const login = async (email: string): Promise<string> => {
    const response = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email, password: PASSWORD });
    expect(response.status).toBe(201);
    return response.body.accessToken as string;
  };
  const api = (
    methode: 'get' | 'post' | 'put' | 'delete' | 'patch',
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

  type Ligne = {
    compteNumero: string;
    debit: number;
    credit: number;
    tiers: { code: string } | null;
    section: { code: string } | null;
  };
  type Piece = {
    id: string;
    statut: string;
    reference: string | null;
    contrePasseDe: { id: string } | null;
    lignes: Ligne[];
  };

  const traiter = () =>
    ok(api('post', '/comptabilite/a-comptabiliser/traiter', tokenCompta));
  const evenement = (source: string, sourceId: string, type?: string) =>
    context.prisma.evenementComptable.findFirstOrThrow({
      where: { source, sourceId, ...(type ? { type } : {}) },
    });
  const piece = async (id: string) =>
    (await ok(api('get', `/comptabilite/pieces/${id}`, tokenCompta))) as Piece;
  const valider = (ids: string[]) =>
    ok(
      api('post', '/comptabilite/pieces/valider-lot', tokenCompta).send({
        ids,
      }),
    );
  const regle = (code: string, corps: Record<string, unknown>) =>
    ok(
      api(
        'put',
        `/comptabilite/regles-comptabilisation/${code}`,
        tokenCompta,
      ).send(corps),
    );
  /** Le solde du propriétaire sur les pièces validées : crédit moins débit, en francs. */
  const soldeProprietaire = async () => {
    const lignes = await context.prisma.ligneEcriture.findMany({
      where: {
        tiers: { code: codeProprietaire },
        piece: { statut: 'validee' },
      },
    });
    return lignes.reduce((t, l) => t + Number(l.credit) - Number(l.debit), 0);
  };
  const resume = (p: Piece) =>
    p.lignes.map((l) => [
      l.compteNumero,
      l.tiers?.code ?? null,
      l.debit,
      l.credit,
    ]);

  beforeAll(async () => {
    context = await createE2eApp();
    app = context.app;
    const { data } = context;
    const roles = {
      gestion: await data.seedRoleWithPermissions('gestion_compta8', [
        'locatif:consulter',
        'locatif:creer',
        'locatif:modifier',
        'locatif:valider',
        'locatif:payer',
        'finances:consulter',
        'finances:creer',
        'finances:modifier',
      ]),
      compta: await data.seedRoleWithPermissions('comptable_compta8', [
        'finances:consulter',
        'finances:payer',
        'comptabilite:consulter',
        'comptabilite:creer',
        'comptabilite:modifier',
        'comptabilite:valider',
        'comptabilite:administrer',
      ]),
      dg: await data.seedRoleWithPermissions('dg_compta8', [
        'finances:consulter',
        'finances:valider',
        'finances:autoriser',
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

    // Le socle comptable : plan, journaux, sections, exercice, caisse rattachée.
    await ok(api('post', '/comptabilite/comptes/completer', tokenCompta));
    await ok(api('post', '/comptabilite/journaux/usuels', tokenCompta));
    await ok(api('post', '/comptabilite/sections/usuelles', tokenCompta));
    await ok(
      api('post', '/comptabilite/exercices', tokenCompta).send({
        debut: `${annee}-01-01`,
        fin: `${annee}-12-31`,
      }),
    );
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
  });

  afterAll(async () => {
    await context.close();
  });

  let bienId: string;
  let bailId: string;

  it('met en erreur un loyer tant que les comptes ne sont pas réglés', async () => {
    bienId = (
      await ok(
        api('post', '/locatif/biens', tokenGestion).send({
          proprietaireId,
          type: 'appartement',
          adresse: 'Sacré-Cœur 3, villa 21',
          tauxGestion: 10,
        }),
      )
    ).id;
    bailId = (
      await ok(
        api('post', `/locatif/biens/${bienId}/baux`, tokenGestion).send({
          locataireId,
          loyerMensuel: 200_000,
          dateDebut: `${annee}-01-01`,
          cautionMontant: 200_000,
          cautionDate: `${annee}-01-01`,
          cautionModePaiement: 'especes',
        }),
      )
    ).id;
    const paiement = await ok(
      api('post', `/locatif/baux/${bailId}/paiements`, tokenGestion).send({
        type: 'normal',
        montant: 50_000,
        modePaiement: 'especes',
      }),
    );
    // Un encaissement en attente ne dépose rien : seule la validation compte.
    expect(
      await context.prisma.evenementComptable.count({
        where: { sourceId: paiement.id },
      }),
    ).toBe(0);
    await ok(
      api(
        'post',
        `/locatif/baux/${bailId}/paiements/${paiement.id}/valider`,
        tokenGestion,
      ),
    );
    await traiter();
    const e = await evenement('paiement_loyer', paiement.id);
    expect(e.statut).toBe('erreur');
    expect(e.erreur).toMatch(/compte collectif/);

    // Rejeté avant d'être comptabilisé : rien à contre-passer, l'événement est écarté avec sa raison.
    await ok(
      api(
        'post',
        `/locatif/baux/${bailId}/paiements/${paiement.id}/rejeter`,
        tokenGestion,
      ).send({ motif: 'Chèque sans provision' }),
    );
    await traiter();
    const rejet = await evenement('paiement_loyer', paiement.id, 'rejet');
    expect(rejet.statut).toBe('ignore');
    expect(rejet.erreur).toMatch(/Rien à comptabiliser/);
    const retraite = await ok(
      api('post', `/comptabilite/evenements/${e.id}/retraiter`, tokenCompta),
    );
    expect(retraite.statut).toBe('ignore');
  });

  it('crédite le propriétaire de 176 400 F net sur un loyer de 200 000 F à 10 % HT', async () => {
    // Les réglages de la comptabilité : sous-comptes, collectifs, TVA, règles.
    for (const [numero, intitule] of [
      ['411100', 'Locataires'],
      ['471100', 'Mandants — loyers à reverser'],
    ]) {
      await ok(
        api('post', '/comptabilite/comptes', tokenCompta).send({
          numero,
          intitule,
          collectif: true,
          lettrable: true,
        }),
      );
    }
    await ok(
      api(
        'post',
        '/comptabilite/rattachements/collectifs/locataire',
        tokenCompta,
      ).send({ compteNumero: '411100' }),
    );
    await ok(
      api(
        'post',
        '/comptabilite/rattachements/collectifs/proprietaire',
        tokenCompta,
      ).send({ compteNumero: '471100' }),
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
    // La taxe ne va que sur une règle qui en porte une.
    expect(
      (
        await api(
          'put',
          '/comptabilite/regles-comptabilisation/caution',
          tokenCompta,
        ).send({ compteNumero: '1651', taxeCode: 'TVA18' })
      ).status,
    ).toBe(400);
    const honoraires = await regle('honoraires_gestion', {
      compteNumero: '7061',
      taxeCode: 'TVA18',
    });
    expect(honoraires).toMatchObject({
      taxe: { code: 'TVA18', taux: 18 },
      incomplete: false,
    });
    await regle('caution', { compteNumero: '1651' });
    // La caution versée à la signature attendait sa règle : on la retraite.
    const mouvement = await context.prisma.mouvementCaution.findFirstOrThrow({
      where: { bailLocatifId: bailId },
    });
    const enAttente = await evenement('caution_bail', mouvement.id);
    expect(enAttente.statut).toBe('erreur');
    expect(enAttente.erreur).toMatch(/Caution reçue/);
    await ok(
      api(
        'post',
        `/comptabilite/evenements/${enAttente.id}/retraiter`,
        tokenCompta,
      ),
    );

    const paiement = await ok(
      api('post', `/locatif/baux/${bailId}/paiements`, tokenGestion).send({
        type: 'normal',
        montant: 200_000,
        modePaiement: 'especes',
        datePaiement: aujourdhui,
      }),
    );
    await ok(
      api(
        'post',
        `/locatif/baux/${bailId}/paiements/${paiement.id}/valider`,
        tokenGestion,
      ),
    );
    await traiter();

    const e = await evenement('paiement_loyer', paiement.id, 'validation');
    expect(e.statut).toBe('comptabilise');
    const p = await piece(e.pieceId!);
    codeProprietaire = p.lignes.find((l) => l.compteNumero === '471100')!.tiers!
      .code;
    const codeLocataire = p.lignes.find((l) => l.compteNumero === '411100')!
      .tiers!.code;
    expect(codeProprietaire).toMatch(/^PRO/);
    expect(codeLocataire).toMatch(/^LOC/);
    expect(resume(p)).toEqual([
      ['5711', null, 200_000, 0],
      ['411100', codeLocataire, 0, 200_000],
      ['411100', codeLocataire, 200_000, 0],
      ['471100', codeProprietaire, 0, 200_000],
      ['471100', codeProprietaire, 23_600, 0],
      ['7061', null, 0, 20_000],
      ['4432', null, 0, 3_600],
    ]);
    expect(p.lignes.find((l) => l.compteNumero === '7061')!.section?.code).toBe(
      'LOC',
    );

    // L'écran affiche le montant du loyer, pas le total des débits de la pièce.
    const proposees = await ok(
      api('get', '/comptabilite/a-comptabiliser', tokenCompta),
    );
    expect(
      proposees.pieces.find((x: { id: string }) => x.id === e.pieceId).montant,
    ).toBe(200_000);

    // La caution versée à la signature : la caisse au débit, les cautions reçues au crédit.
    const ec = await evenement('caution_bail', mouvement.id);
    expect(ec.statut).toBe('comptabilise');
    expect(resume(await piece(ec.pieceId!))).toEqual([
      ['5711', null, 200_000, 0],
      ['1651', null, 0, 200_000],
    ]);

    await valider([e.pieceId!, ec.pieceId!]);
    expect(await soldeProprietaire()).toBe(176_400);
  });

  it('reverse au propriétaire ce qui lui revient, et son compte revient à zéro', async () => {
    const situation = await ok(
      api(
        'get',
        `/finances/proprietaires/situation-loyers?proprietaireId=${proprietaireId}`,
        tokenGestion,
      ),
    );
    expect(situation.proprietaires[0]).toMatchObject({
      encaisse: 200_000,
      honoraires: 23_600,
      du: 176_400,
      disponible: 176_400,
    });

    // On ne demande pas plus que ce qui revient au propriétaire.
    expect(
      (
        await api('post', '/finances/reversements-loyers', tokenGestion).send({
          proprietaireId,
          montant: 200_000,
          motif: 'Loyers du mois',
        })
      ).status,
    ).toBe(400);
    const demande = await ok(
      api('post', '/finances/reversements-loyers', tokenGestion).send({
        proprietaireId,
        montant: 176_400,
        motif: 'Loyers du mois',
      }),
    );
    expect(demande.numero).toMatch(/^RL-\d{4}-\d{6}$/);
    // On n'autorise pas sa propre demande.
    expect(
      (
        await api(
          'post',
          `/finances/reversements-loyers/${demande.id}/autoriser`,
          tokenGestion,
        ).send({})
      ).status,
    ).toBe(403);
    await ok(
      api(
        'post',
        `/finances/reversements-loyers/${demande.id}/autoriser`,
        tokenDg,
      ).send({}),
    );
    const sansPreuve = await api(
      'post',
      `/finances/reversements-loyers/${demande.id}/payer`,
      tokenCompta,
    ).send({
      modePaiement: 'especes',
      reference: 'REC-0001',
      datePaiement: aujourdhui,
    });
    expect(sansPreuve.status).toBe(400);
    await ok(
      api(
        'post',
        `/finances/reversements-loyers/${demande.id}/justificatif`,
        tokenCompta,
      ).attach('file', Buffer.from(LOGO_PAR_DEFAUT_BASE64, 'base64'), {
        filename: 'recu.jpg',
        contentType: 'image/jpeg',
      }),
    );
    const paye = await ok(
      api(
        'post',
        `/finances/reversements-loyers/${demande.id}/payer`,
        tokenCompta,
      ).send({
        modePaiement: 'especes',
        reference: 'REC-0001',
        datePaiement: aujourdhui,
      }),
    );
    expect(paye.statut).toBe('paye');

    await traiter();
    const e = await evenement('reversement_loyer', demande.id);
    expect(e.statut).toBe('comptabilise');
    const p = await piece(e.pieceId!);
    expect(p.reference).toBe(demande.numero);
    expect(resume(p)).toEqual([
      ['471100', codeProprietaire, 176_400, 0],
      ['5711', null, 0, 176_400],
    ]);
    await valider([p.id]);
    expect(await soldeProprietaire()).toBe(0);

    const apres = await ok(
      api(
        'get',
        `/finances/proprietaires/situation-loyers?proprietaireId=${proprietaireId}`,
        tokenGestion,
      ),
    );
    expect(apres.proprietaires[0]).toMatchObject({
      reverse: 176_400,
      disponible: 0,
    });
  });

  it('contre-passe un encaissement rejeté après sa comptabilisation', async () => {
    const paiement = await ok(
      api('post', `/locatif/baux/${bailId}/paiements`, tokenGestion).send({
        type: 'normal',
        montant: 100_000,
        modePaiement: 'especes',
        datePaiement: aujourdhui,
      }),
    );
    await ok(
      api(
        'post',
        `/locatif/baux/${bailId}/paiements/${paiement.id}/valider`,
        tokenGestion,
      ),
    );
    await traiter();
    const origine = await evenement(
      'paiement_loyer',
      paiement.id,
      'validation',
    );
    await valider([origine.pieceId!]);

    await ok(
      api(
        'post',
        `/locatif/baux/${bailId}/paiements/${paiement.id}/rejeter`,
        tokenGestion,
      ).send({ motif: 'Virement retourné par la banque' }),
    );
    await traiter();
    const rejet = await evenement('paiement_loyer', paiement.id, 'rejet');
    expect(rejet.statut).toBe('comptabilise');
    const contre = await piece(rejet.pieceId!);
    expect(contre.contrePasseDe?.id).toBe(origine.pieceId);
    const avant = await soldeProprietaire();
    await valider([contre.id]);
    // L'encaissement et sa contre-passation s'annulent : le propriétaire revient où il était.
    expect(await soldeProprietaire()).toBe(avant - 88_200);
    expect(await soldeProprietaire()).toBe(0);
  });

  it('comptabilise les séjours, leur caution et sa retenue', async () => {
    const bienNuit = await ok(
      api('post', '/locatif/biens', tokenGestion).send({
        proprietaireId,
        type: 'appartement',
        adresse: 'Almadies, résidence Les Palmiers',
        modeLocation: 'courte_duree',
        prixNuit: 50_000,
        cautionSejour: 100_000,
        tauxGestion: 20,
      }),
    );
    const sejour = await ok(
      api('post', '/locatif/sejours', tokenGestion).send({
        bienLocatifId: bienNuit.id,
        locataireId,
        dateArrivee: jour(10),
        dateDepart: jour(12),
      }),
    );
    await ok(
      api('post', `/locatif/sejours/${sejour.id}/paiements`, tokenGestion).send(
        { montant: 50_000, mode: 'especes', datePaiement: aujourdhui },
      ),
    );
    await ok(
      api(
        'post',
        `/locatif/sejours/${sejour.id}/caution/verser`,
        tokenGestion,
      ).send({ mode: 'especes', date: aujourdhui }),
    );
    await traiter();

    const reglement = await context.prisma.paiementSejour.findFirstOrThrow({
      where: { sejourId: sejour.id },
    });
    const es = await evenement('paiement_sejour', reglement.id);
    expect(es.statut).toBe('comptabilise');
    // 20 % de 50 000 F : 10 000 F hors taxe, 1 800 F de TVA ; pas de locataire sur un séjour réglé comptant.
    expect(resume(await piece(es.pieceId!))).toEqual([
      ['5711', null, 50_000, 0],
      ['471100', codeProprietaire, 0, 50_000],
      ['471100', codeProprietaire, 11_800, 0],
      ['7061', null, 0, 10_000],
      ['4432', null, 0, 1_800],
    ]);
    const ev = await evenement('caution_sejour', sejour.id, 'versement');
    expect(resume(await piece(ev.pieceId!))).toEqual([
      ['5711', null, 100_000, 0],
      ['1651', null, 0, 100_000],
    ]);

    // Supprimer le règlement contre-passe sa pièce proposée.
    await ok(
      api(
        'delete',
        `/locatif/sejours/${sejour.id}/paiements/${reglement.id}`,
        tokenGestion,
      ),
    );
    await traiter();
    const suppression = await evenement(
      'paiement_sejour',
      reglement.id,
      'suppression',
    );
    expect(suppression.statut).toBe('comptabilise');
    expect(
      resume(await piece(suppression.pieceId!)).map(([c, t, d, cr]) => [
        c,
        t,
        cr,
        d,
      ]),
    ).toEqual(resume(await piece(es.pieceId!)));

    // Restitution avec retenue : sans règle, en erreur ; réglée sur le compte des mandants, le propriétaire en profite.
    await ok(
      api(
        'post',
        `/locatif/sejours/${sejour.id}/caution/restituer`,
        tokenGestion,
      ).send({
        retenue: 30_000,
        justification: 'Vitre cassée',
        mode: 'especes',
        date: aujourdhui,
      }),
    );
    await traiter();
    const er = await evenement('caution_sejour', sejour.id, 'restitution');
    expect(er.statut).toBe('erreur');
    expect(er.erreur).toMatch(/Retenue sur caution/);
    await regle('caution_retenue', { compteNumero: '471100' });
    const retraite = await ok(
      api('post', `/comptabilite/evenements/${er.id}/retraiter`, tokenCompta),
    );
    expect(retraite.statut).toBe('comptabilise');
    expect(resume(await piece(retraite.pieceId))).toEqual([
      ['1651', null, 100_000, 0],
      ['5711', null, 0, 70_000],
      ['471100', codeProprietaire, 0, 30_000],
    ]);

    // L'écran nomme la source et mène au séjour.
    const tableau = await ok(
      api('get', '/comptabilite/a-comptabiliser', tokenCompta),
    );
    const proposee = tableau.pieces.find(
      (x: { id: string }) => x.id === retraite.pieceId,
    );
    expect(proposee.source).toMatchObject({
      libelle: 'Caution de séjour',
      numero: sejour.referenceInterne,
      lien: `/locatif/sejours/${sejour.id}`,
    });
  });

  it('débite le propriétaire des frais avancés par MTM, et les déduit de ce qui lui revient', async () => {
    const situation = async () =>
      (
        await ok(
          api(
            'get',
            `/finances/proprietaires/situation-loyers?proprietaireId=${proprietaireId}`,
            tokenGestion,
          ),
        )
      ).proprietaires[0] as { frais: number; du: number };
    const avant = await situation();
    const corps = {
      sens: 'depense',
      nature: 'frais_proprietaire',
      activite: 'locatif',
      categorie: 'fournitures',
      libelle: 'Réparation de la plomberie — avance pour le propriétaire',
      montant: 10_000,
      date: aujourdhui,
      modePaiement: 'especes',
    };
    // Sans propriétaire, on ne sait pas à qui réclamer.
    expect(
      (await api('post', '/finances/operations', tokenGestion).send(corps))
        .status,
    ).toBe(400);
    const operation = await ok(
      api('post', '/finances/operations', tokenGestion).send({
        ...corps,
        proprietaireId,
      }),
    );
    expect(operation.entityType).toBe('proprietaire');
    // Tant qu'elle n'est pas validée, elle ne pèse pas sur ce qui lui revient.
    expect((await situation()).frais).toBe(avant.frais);
    await ok(
      api(
        'post',
        `/finances/operations/${operation.id}/justificatif`,
        tokenGestion,
      ).attach('file', Buffer.from(LOGO_PAR_DEFAUT_BASE64, 'base64'), {
        filename: 'facture.jpg',
        contentType: 'image/jpeg',
      }),
    );
    await ok(
      api('post', `/finances/operations/${operation.id}/valider`, tokenDg),
    );
    expect(await situation()).toMatchObject({
      frais: avant.frais + 10_000,
      du: avant.du - 10_000,
    });

    await traiter();
    const e = await evenement('operation_financiere', operation.id);
    expect(e.statut).toBe('comptabilise');
    // Le propriétaire est débité (il doit 10 000 F à MTM) ; ce n'est pas une charge de MTM.
    expect(resume(await piece(e.pieceId!))).toEqual([
      ['471100', codeProprietaire, 10_000, 0],
      ['5711', null, 0, 10_000],
    ]);

    // Le propriétaire rembourse MTM : ses frais avancés ne sont plus déduits, son compte revient en arrière.
    const remboursement = await ok(
      api('post', '/finances/operations', tokenGestion).send({
        ...corps,
        sens: 'recette',
        categorie: 'autre_recette',
        libelle: 'Remboursement de la plomberie par le propriétaire',
        proprietaireId,
      }),
    );
    await ok(
      api(
        'post',
        `/finances/operations/${remboursement.id}/justificatif`,
        tokenGestion,
      ).attach('file', Buffer.from(LOGO_PAR_DEFAUT_BASE64, 'base64'), {
        filename: 'recu.jpg',
        contentType: 'image/jpeg',
      }),
    );
    await ok(
      api('post', `/finances/operations/${remboursement.id}/valider`, tokenDg),
    );
    expect(await situation()).toMatchObject({ frais: avant.frais });
    await traiter();
    const er = await evenement('operation_financiere', remboursement.id);
    expect(er.statut).toBe('comptabilise');
    expect(resume(await piece(er.pieceId!))).toEqual([
      ['5711', null, 10_000, 0],
      ['471100', codeProprietaire, 0, 10_000],
    ]);
  });
});
