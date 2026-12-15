process.env.LOGIN_RATE_LIMIT_MAX = '100';

import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { LOGO_PAR_DEFAUT_BASE64 } from '../src/common/pdf/logo-defaut';
import { createE2eApp, type E2eContext } from './helpers/e2e-app';
import { describeE2e } from './helpers/e2e-database';

/**
 * Comptabilité générale, étape 9 : le branchement des ventes, des démarches et de la construction. Un terrain confié
 * crédite son propriétaire, qui supporte la commission de MTM et sa TVA ; le reversement solde son compte. Un terrain
 * de MTM, une mission facturée puis réglée (avec frais de transfert, puis corrigée), une dépense de chantier passée par
 * le fournisseur, rejetée puis revalidée, et le paiement d'un client de chantier.
 */
describeE2e('Comptabilité — ventes, démarches et construction (e2e)', () => {
  let app: INestApplication;
  let context: E2eContext;
  let tokenMetier: string;
  let tokenCompta: string;
  let tokenDg: string;
  let metierId: string;
  let proprietaireId: string;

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
    methode: 'get' | 'post' | 'put' | 'delete' | 'patch',
    chemin: string,
    token: string,
  ) =>
    request(app.getHttpServer())
      [methode](`/api${chemin}`)
      .set('Authorization', `Bearer ${token}`);
  const ok = async (r: request.Test) => {
    const reponse = await r;
    if (![200, 201, 204].includes(reponse.status)) {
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
    reference: string | null;
    journal: { code: string };
    lignes: Ligne[];
  };

  const traiter = () =>
    ok(api('post', '/comptabilite/a-comptabiliser/traiter', tokenCompta));
  const evenement = (source: string, sourceId: string, type: string) =>
    context.prisma.evenementComptable.findFirstOrThrow({
      where: { source, sourceId, type },
    });
  const piece = async (id: string) =>
    (await ok(api('get', `/comptabilite/pieces/${id}`, tokenCompta))) as Piece;
  const pieceDe = async (source: string, sourceId: string, type: string) => {
    const e = await evenement(source, sourceId, type);
    if (e.statut !== 'comptabilise') {
      throw new Error(`${source}:${type} → ${e.statut} ${e.erreur ?? ''}`);
    }
    return piece(e.pieceId!);
  };
  const regle = (code: string, corps: Record<string, unknown>) =>
    ok(
      api(
        'put',
        `/comptabilite/regles-comptabilisation/${code}`,
        tokenCompta,
      ).send(corps),
    );
  const resume = (p: Piece) =>
    p.lignes.map((l) => [
      l.compteNumero,
      l.tiers?.code ?? null,
      l.debit,
      l.credit,
    ]);
  /** Le solde d'un tiers (crédit moins débit, en francs), sur les pièces validées ou sur toutes. */
  const soldeTiers = async (code: string, validees = true) => {
    const lignes = await context.prisma.ligneEcriture.findMany({
      where: {
        tiers: { code },
        ...(validees ? { piece: { statut: 'validee' } } : {}),
      },
    });
    return lignes.reduce((t, l) => t + Number(l.credit) - Number(l.debit), 0);
  };
  const toutValider = async () => {
    const pieces = await context.prisma.pieceComptable.findMany({
      where: { statut: 'brouillard', origine: 'evenement' },
      select: { id: true },
    });
    const r = await ok(
      api('post', '/comptabilite/pieces/valider-lot', tokenCompta).send({
        ids: pieces.map((p) => p.id),
      }),
    );
    return r;
  };

  beforeAll(async () => {
    context = await createE2eApp();
    app = context.app;
    const { data } = context;
    const roles = {
      metier: await data.seedRoleWithPermissions('metier_compta9', [
        'ventes:consulter',
        'ventes:valider',
        'ventes:administrer',
        'demarches:consulter',
        'demarches:modifier',
        'demarches:valider',
        'demarches:administrer',
        'demarches:supprimer',
        'construction:consulter',
        'construction:modifier',
        'construction:payer',
        'construction:administrer',
        'construction:supprimer',
      ]),
      compta: await data.seedRoleWithPermissions('comptable_compta9', [
        'finances:consulter',
        'finances:creer',
        'finances:payer',
        'comptabilite:consulter',
        'comptabilite:creer',
        'comptabilite:modifier',
        'comptabilite:valider',
        'comptabilite:administrer',
      ]),
      dg: await data.seedRoleWithPermissions('dg_compta9', [
        'finances:consulter',
        'finances:valider',
        'finances:autoriser',
        'finances:administrer',
      ]),
    };
    for (const [email, role] of [
      ['metier@mtm.sn', roles.metier],
      ['comptable@mtm.sn', roles.compta],
      ['dg@mtm.sn', roles.dg],
    ] as const) {
      const user = await data.seedUser({ email, password: PASSWORD });
      await data.linkUserRole(user.id, role.id);
      if (email === 'metier@mtm.sn') metierId = user.id;
    }
    tokenMetier = await login('metier@mtm.sn');
    tokenCompta = await login('comptable@mtm.sn');
    tokenDg = await login('dg@mtm.sn');
    proprietaireId = (
      await data.seedProprietaire({ firstName: 'Abdou', lastName: 'Sarr' })
    ).id;

    // Le socle comptable de l'étape 8, et les réglages de l'étape 9.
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
        modes: ['especes', 'virement'],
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
    for (const [numero, intitule, type] of [
      ['411100', 'Clients', 'client'],
      ['471100', 'Mandants', 'proprietaire'],
      ['401100', 'Fournisseurs', 'fournisseur'],
    ]) {
      await ok(
        api('post', '/comptabilite/comptes', tokenCompta).send({
          numero,
          intitule,
          collectif: true,
          lettrable: true,
        }),
      );
      await ok(
        api(
          'post',
          `/comptabilite/rattachements/collectifs/${type}`,
          tokenCompta,
        ).send({ compteNumero: numero }),
      );
    }
    await ok(
      api('post', '/comptabilite/taxes', tokenCompta).send({
        code: 'TVA18',
        intitule: 'TVA sur prestations de services',
        type: 'tva_collectee',
        taux: 18,
        compteNumero: '4432',
      }),
    );
    const journaux = (await ok(
      api('get', '/comptabilite/journaux', tokenCompta),
    )) as Array<{ id: string; code: string }>;
    const vt = journaux.find((j) => j.code === 'VT')!;
    await regle('commission_vente', {
      compteNumero: '7062',
      taxeCode: 'TVA18',
    });
    await regle('vente_terrain', { compteNumero: '4191' });
    await regle('facture_mission', {
      compteNumero: '7063',
      taxeCode: 'TVA18',
      journalId: vt.id,
    });
    await regle('frais_transfert', { compteNumero: '6318' });
    await regle('depense_chantier', { compteNumero: '6041' });
    await regle('paiement_chantier', { compteNumero: '4191' });
  });

  afterAll(async () => {
    await context.close();
  });

  // ---------------------------------------------------------------- ventes

  describe('vente d’un terrain confié, de l’acompte au reversement', () => {
    let dossierId: string;
    let codeProprietaire: string;

    const payer = async (montant: number, reference: string) => {
      const p = await context.prisma.paiement.create({
        data: {
          dossierVenteId: dossierId,
          montant,
          mode: 'especes',
          reference,
          statut: 'en_attente',
        },
      });
      await ok(
        api(
          'post',
          `/ventes/${dossierId}/paiements/${p.id}/validate`,
          tokenMetier,
        ),
      );
      return p.id;
    };

    beforeAll(async () => {
      const { prisma } = context;
      const terrain = await prisma.terrain.create({
        data: {
          referenceInterne: 'TR-COMPTA9-1',
          nom: 'Lot confié de Sindia',
          statutJuridique: 'Titre foncier',
          niveauVerification: 'Vérifié',
          statutCommercial: 'Réservé',
          proprietaireId,
          commission: 354_000,
          produitDirect: false,
        },
      });
      const prospect = await prisma.prospect.create({
        data: { nom: 'Diouf', prenom: 'Mame', statutPipeline: 'vente' },
      });
      dossierId = (
        await prisma.dossierVente.create({
          data: {
            prospectId: prospect.id,
            terrainId: terrain.id,
            referenceInterne: 'DV-COMPTA9-1',
            prixVente: 3_540_000,
            statut: 'paiement_partiel',
          },
        })
      ).id;
    });

    it('crédite le propriétaire du paiement, moins la commission et sa TVA', async () => {
      const acompte = await payer(1_180_000, 'ACOMPTE-1');
      await traiter();
      const p = await pieceDe('paiement_vente', acompte, 'validation');
      codeProprietaire = p.lignes.find((l) => l.compteNumero === '471100')!
        .tiers!.code;
      const codeAcheteur = p.lignes.find((l) => l.compteNumero === '411100')!
        .tiers!.code;
      expect(codeProprietaire).toMatch(/^PRO/);
      expect(codeAcheteur).toMatch(/^CLI/);
      // Commission : 354 000 × 1/3 = 118 000 TTC, dont 100 000 hors taxe et 18 000 de TVA.
      expect(resume(p)).toEqual([
        ['5711', null, 1_180_000, 0],
        ['411100', codeAcheteur, 0, 1_180_000],
        ['411100', codeAcheteur, 1_180_000, 0],
        ['471100', codeProprietaire, 0, 1_180_000],
        ['471100', codeProprietaire, 118_000, 0],
        ['7062', null, 0, 100_000],
        ['4432', null, 0, 18_000],
      ]);
      expect(p.reference).toBe('DV-COMPTA9-1');
      expect(
        p.lignes.find((l) => l.compteNumero === '7062')!.section?.code,
      ).toBe('VEN');
    });

    it('contre-passe un paiement contre-passé dans le dossier', async () => {
      const errone = await payer(590_000, 'ERREUR-1');
      await traiter();
      const origine = await pieceDe('paiement_vente', errone, 'validation');
      await ok(
        api(
          'post',
          `/ventes/${dossierId}/paiements/${errone}/reverse`,
          tokenMetier,
        ).send({ motif: 'Saisi sur le mauvais dossier' }),
      );
      await traiter();
      const annulation = await pieceDe(
        'paiement_vente',
        errone,
        'annulation-1',
      );
      expect(resume(annulation)).toEqual(
        resume(origine).map(([c, t, d, cr]) => [c, t, cr, d]),
      );
    });

    it('reverse au propriétaire ce qui lui revient : son compte revient à zéro', async () => {
      await payer(1_180_000, 'VERSEMENT-2');
      await traiter();
      await toutValider();
      // 2 × (1 180 000 − 118 000), le paiement erroné s'annulant.
      expect(await soldeTiers(codeProprietaire)).toBe(2_124_000);
      const situation = await ok(
        api(
          'get',
          `/finances/proprietaires/situation?dossierVenteId=${dossierId}`,
          tokenCompta,
        ),
      );
      expect(situation.dossiers[0].disponibleSansAvance).toBe(2_124_000);

      const rv = await ok(
        api('post', '/finances/reversements', tokenCompta).send({
          dossierVenteId: dossierId,
          montant: 2_124_000,
          motif: 'Reversement au fur et à mesure',
        }),
      );
      await ok(
        api('post', `/finances/reversements/${rv.id}/autoriser`, tokenDg).send(
          {},
        ),
      );
      await ok(
        api(
          'post',
          `/finances/reversements/${rv.id}/justificatif`,
          tokenCompta,
        ).attach('file', Buffer.from(LOGO_PAR_DEFAUT_BASE64, 'base64'), {
          filename: 'recu.jpg',
          contentType: 'image/jpeg',
        }),
      );
      await ok(
        api('post', `/finances/reversements/${rv.id}/payer`, tokenCompta).send({
          modePaiement: 'especes',
          reference: 'REV-1',
          datePaiement: aujourdhui,
        }),
      );
      await traiter();
      const p = await pieceDe('reversement_vente', rv.id, 'paiement');
      expect(resume(p)).toEqual([
        ['471100', codeProprietaire, 2_124_000, 0],
        ['5711', null, 0, 2_124_000],
      ]);
      expect(p.reference).toMatch(/^RP-\d{4}-\d{6}$/);
      await toutValider();
      expect(await soldeTiers(codeProprietaire)).toBe(0);
    });

    it('passe le paiement d’un terrain de MTM sur le compte de la règle', async () => {
      const { prisma } = context;
      const terrain = await prisma.terrain.create({
        data: {
          referenceInterne: 'TR-COMPTA9-2',
          nom: 'Lot MTM de Diass',
          statutJuridique: 'Titre foncier',
          niveauVerification: 'Vérifié',
          statutCommercial: 'Réservé',
          produitDirect: true,
        },
      });
      const prospect = await prisma.prospect.create({
        data: { nom: 'Ba', prenom: 'Coumba', statutPipeline: 'vente' },
      });
      dossierId = (
        await prisma.dossierVente.create({
          data: {
            prospectId: prospect.id,
            terrainId: terrain.id,
            referenceInterne: 'DV-COMPTA9-2',
            prixVente: 5_000_000,
            statut: 'paiement_partiel',
          },
        })
      ).id;
      const id = await payer(1_000_000, 'ACOMPTE-MTM');
      await traiter();
      const p = await pieceDe('paiement_vente', id, 'validation');
      expect(resume(p).map(([c, , d, cr]) => [c, d, cr])).toEqual([
        ['5711', 1_000_000, 0],
        ['411100', 0, 1_000_000],
        ['411100', 1_000_000, 0],
        ['4191', 0, 1_000_000],
      ]);
      // Les avances reçues sont un compte de tiers : c'est l'acheteur.
      expect(p.lignes[3].tiers?.code).toBe(p.lignes[1].tiers?.code);
    });
  });

  // ---------------------------------------------------------------- démarches

  describe('mission facturée, réglée, puis corrigée', () => {
    let missionId: string;
    let codeClient: string;
    let reglementId: string;

    beforeAll(async () => {
      const prospect = await context.prisma.prospect.create({
        data: { nom: 'Ndour', prenom: 'Awa', statutPipeline: 'demarches' },
      });
      missionId = (
        await context.prisma.missionVerification.create({
          data: {
            prospectId: prospect.id,
            referenceInterne: 'MTM-VF-901/2026',
            typeVerification: 'verification_fonciere',
            responsableId: metierId,
          },
        })
      ).id;
      // Le prix, avant la facture : rien à comptabiliser.
      await ok(
        api('patch', `/demarches/missions/${missionId}`, tokenMetier).send({
          montantDevis: 118_000,
        }),
      );
      expect(
        await context.prisma.evenementComptable.count({
          where: { sourceId: missionId },
        }),
      ).toBe(0);
    });

    it('écrit la facture à son émission : client, produit et TVA', async () => {
      await ok(
        api('post', `/demarches/missions/${missionId}/facture`, tokenMetier),
      );
      // Régénérée au même prix : pas de nouvelle écriture.
      await ok(
        api('post', `/demarches/missions/${missionId}/facture`, tokenMetier),
      );
      expect(
        await context.prisma.evenementComptable.count({
          where: { source: 'facture_mission', sourceId: missionId },
        }),
      ).toBe(1);
      await traiter();
      const p = await pieceDe('facture_mission', missionId, 'emission');
      codeClient = p.lignes[0].tiers!.code;
      expect(p.journal.code).toBe('VT');
      expect(p.reference).toMatch(/^MTM-FAC-/);
      expect(resume(p)).toEqual([
        ['411100', codeClient, 118_000, 0],
        ['7063', null, 0, 100_000],
        ['4432', null, 0, 18_000],
      ]);
      expect(
        p.lignes.find((l) => l.compteNumero === '7063')!.section?.code,
      ).toBe('DEM');
    });

    it('écrit un règlement avec ses frais de transfert', async () => {
      reglementId = (
        await ok(
          api(
            'post',
            `/demarches/missions/${missionId}/paiements`,
            tokenMetier,
          ).send({
            datePaiement: `${aujourdhui}T10:00:00Z`,
            montantEnvoye: 118_000,
            frais: 1_180,
            mode: 'especes',
            reference: 'WAVE-901',
          }),
        )
      ).id;
      await traiter();
      const p = await pieceDe('paiement_mission', reglementId, 'encaissement');
      expect(resume(p)).toEqual([
        ['5711', null, 116_820, 0],
        ['6318', null, 1_180, 0],
        ['411100', codeClient, 0, 118_000],
      ]);
      expect(await soldeTiers(codeClient, false)).toBe(0);
    });

    it('refuse de supprimer la mission facturée et réglée : son règlement reste', async () => {
      const reponse = await api(
        'delete',
        `/demarches/missions/${missionId}`,
        tokenMetier,
      );
      expect(reponse.status).toBe(409);
      expect(JSON.stringify(reponse.body)).toMatch(
        /facture émise \(MTM-FAC-[^)]+\) et un règlement, déjà en comptabilité/,
      );
      expect(
        await context.prisma.paiementMission.count({ where: { missionId } }),
      ).toBe(1);
      expect(
        await context.prisma.missionVerification.count({
          where: { id: missionId },
        }),
      ).toBe(1);
    });

    it('refait les écritures quand le prix et le règlement sont corrigés', async () => {
      await ok(
        api(
          'patch',
          `/demarches/missions/${missionId}/paiements/${reglementId}`,
          tokenMetier,
        ).send({ montantEnvoye: 100_000, frais: 0 }),
      );
      await ok(
        api('patch', `/demarches/missions/${missionId}`, tokenMetier).send({
          montantDevis: 100_000,
        }),
      );
      await traiter();
      const corrige = await pieceDe(
        'paiement_mission',
        reglementId,
        'encaissement-2',
      );
      expect(resume(corrige)).toEqual([
        ['5711', null, 100_000, 0],
        ['411100', codeClient, 0, 100_000],
      ]);
      expect(
        (await evenement('paiement_mission', reglementId, 'annulation-1'))
          .statut,
      ).toBe('comptabilise');
      const facture = await pieceDe('facture_mission', missionId, 'emission-2');
      expect(resume(facture)).toEqual([
        ['411100', codeClient, 100_000, 0],
        ['7063', null, 0, 84_746],
        ['4432', null, 0, 15_254],
      ]);
      // Tout compte fait : facturé 100 000, réglé 100 000.
      expect(await soldeTiers(codeClient, false)).toBe(0);
    });

    it('contre-passe un règlement supprimé', async () => {
      await ok(
        api(
          'delete',
          `/demarches/missions/${missionId}/paiements/${reglementId}`,
          tokenMetier,
        ),
      );
      await traiter();
      const p = await pieceDe('paiement_mission', reglementId, 'annulation-2');
      expect(resume(p)).toEqual([
        ['5711', null, 0, 100_000],
        ['411100', codeClient, 100_000, 0],
      ]);
      expect(await soldeTiers(codeClient, false)).toBe(-100_000);
    });
  });

  // ---------------------------------------------------------------- construction

  describe('chantier : dépenses et paiements du client', () => {
    let projetId: string;
    let depenseId: string;
    let codeFournisseur: string;

    beforeAll(async () => {
      const { prisma } = context;
      const client = await prisma.prospect.create({
        data: { nom: 'Faye', prenom: 'Omar', statutPipeline: 'construction' },
      });
      projetId = (
        await prisma.projetConstruction.create({
          data: {
            referenceInterne: 'CH-COMPTA9-1',
            clientId: client.id,
            intitule: 'Villa R+1 à Saly',
            typeProjet: 'villa',
            responsableId: metierId,
          },
        })
      ).id;
      const fournisseur = await prisma.fournisseur.create({
        data: { nom: 'Quincaillerie Touba' },
      });
      const intervenant = await prisma.intervenantChantier.create({
        data: {
          projetId,
          nom: 'Quincaillerie Touba',
          metier: 'fournitures',
          fournisseurId: fournisseur.id,
        },
      });
      depenseId = (
        await prisma.depenseChantier.create({
          data: {
            projetId,
            intervenantId: intervenant.id,
            libelle: 'Ciment, 40 sacs',
            poste: 'gros_oeuvre',
            montant: 200_000,
            modePaiement: 'especes',
          },
        })
      ).id;
    });

    const valider = () =>
      ok(
        api(
          'post',
          `/construction/chantiers/${projetId}/depenses/${depenseId}/valider`,
          tokenMetier,
        ),
      );

    it('passe une dépense validée par son fournisseur, sur la section CON', async () => {
      await valider();
      await traiter();
      const p = await pieceDe('depense_chantier', depenseId, 'validation');
      codeFournisseur = p.lignes[1].tiers!.code;
      expect(codeFournisseur).toMatch(/^FRS/);
      expect(resume(p)).toEqual([
        ['6041', null, 200_000, 0],
        ['401100', codeFournisseur, 0, 200_000],
        ['401100', codeFournisseur, 200_000, 0],
        ['5711', null, 0, 200_000],
      ]);
      expect(p.lignes[0].section?.code).toBe('CON');
      expect(p.reference).toBe('CH-COMPTA9-1');
    });

    it('contre-passe une dépense rejetée, et réécrit sa revalidation', async () => {
      await ok(
        api(
          'post',
          `/construction/chantiers/${projetId}/depenses/${depenseId}/rejeter`,
          tokenMetier,
        ).send({ motif: 'Facture illisible' }),
      );
      await valider();
      await traiter();
      expect(
        (await evenement('depense_chantier', depenseId, 'annulation-1')).statut,
      ).toBe('comptabilise');
      const p = await pieceDe('depense_chantier', depenseId, 'validation-2');
      expect(p.lignes).toHaveLength(4);
      const lignes = await context.prisma.ligneEcriture.findMany({
        where: { compteNumero: '6041' },
      });
      expect(
        lignes.reduce((t, l) => t + Number(l.debit) - Number(l.credit), 0),
      ).toBe(200_000);
    });

    it('ne comptabilise pas un achat payé directement par le client', async () => {
      const achat = await context.prisma.depenseChantier.create({
        data: {
          projetId,
          libelle: 'Carreaux achetés par le client',
          poste: 'finitions',
          montant: 300_000,
          payeParClient: true,
        },
      });
      await ok(
        api(
          'post',
          `/construction/chantiers/${projetId}/depenses/${achat.id}/valider`,
          tokenMetier,
        ),
      );
      await traiter();
      const e = await evenement('depense_chantier', achat.id, 'validation');
      expect(e.statut).toBe('ignore');
      expect(e.erreur).toMatch(/payé directement par le client/);
    });

    it('écrit le paiement validé d’un client de chantier', async () => {
      const paiement = await context.prisma.paiementChantier.create({
        data: {
          projetId,
          montant: 2_000_000,
          date: new Date(`${aujourdhui}T00:00:00Z`),
          mode: 'especes',
          recordedById: metierId,
        },
      });
      await ok(
        api(
          'post',
          `/finances/chantiers/paiements/${paiement.id}/valider`,
          tokenDg,
        ),
      );
      await traiter();
      const p = await pieceDe('paiement_chantier', paiement.id, 'validation');
      expect(resume(p).map(([c, , d, cr]) => [c, d, cr])).toEqual([
        ['5711', 2_000_000, 0],
        ['411100', 0, 2_000_000],
        ['411100', 2_000_000, 0],
        ['4191', 0, 2_000_000],
      ]);
      expect(p.lignes[3].tiers?.code).toMatch(/^CLI/);

      // L'écran nomme la source et mène au chantier.
      const tableau = await ok(
        api('get', '/comptabilite/a-comptabiliser', tokenCompta),
      );
      const proposee = tableau.pieces.find(
        (x: { id: string }) => x.id === p.id,
      );
      expect(proposee.source).toMatchObject({
        libelle: 'Paiement de chantier',
        numero: expect.stringMatching(/^PC-/),
        lien: `/finances/chantiers/${projetId}`,
      });
      expect(proposee.montant).toBe(2_000_000);
    });

    describe('suppression du chantier', () => {
      const nouveauChantier = async (reference: string) => {
        const client = await context.prisma.prospect.create({
          data: {
            nom: 'Sarr',
            prenom: 'Fatou',
            statutPipeline: 'construction',
          },
        });
        return (
          await context.prisma.projetConstruction.create({
            data: {
              referenceInterne: reference,
              clientId: client.id,
              intitule: 'Clôture de parcelle',
              typeProjet: 'cloture',
              responsableId: metierId,
            },
          })
        ).id;
      };
      const paiementClient = (id: string) =>
        context.prisma.paiementChantier.create({
          data: {
            projetId: id,
            montant: 500_000,
            date: new Date(`${aujourdhui}T00:00:00Z`),
            mode: 'especes',
            recordedById: metierId,
          },
        });

      it('refuse de supprimer un chantier dont le paiement du client est validé', async () => {
        const id = await nouveauChantier('CH-COMPTA9-2');
        const paiement = await paiementClient(id);
        await ok(
          api(
            'post',
            `/finances/chantiers/paiements/${paiement.id}/valider`,
            tokenDg,
          ),
        );

        const reponse = await api(
          'delete',
          `/construction/chantiers/${id}`,
          tokenMetier,
        );
        expect(reponse.status).toBe(409);
        expect(JSON.stringify(reponse.body)).toMatch(
          /un paiement du client validé, déjà en comptabilité/,
        );
        // Le paiement et son événement comptable sont toujours là.
        expect(
          await context.prisma.paiementChantier.count({
            where: { id: paiement.id },
          }),
        ).toBe(1);
        await evenement('paiement_chantier', paiement.id, 'validation');
      });

      it('supprime un chantier dont rien n’est passé en comptabilité', async () => {
        const id = await nouveauChantier('CH-COMPTA9-3');

        await ok(api('delete', `/construction/chantiers/${id}`, tokenMetier));
        expect(
          await context.prisma.projetConstruction.count({ where: { id } }),
        ).toBe(0);
      });
    });
  });
});
