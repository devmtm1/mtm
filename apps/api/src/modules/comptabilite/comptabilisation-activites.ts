import { Injectable } from '@nestjs/common';
import type { EvenementComptable } from '@prisma/client';
import type {
  PrismaService,
  PrismaTransaction,
} from '../../database/prisma.service';
import { numeroOperation } from '../finances/tresorerie.calculs';
import {
  commissionDuPaiement,
  libelleProposee,
  lignesDepense,
  lignesEncaissementDirect,
  lignesAppelLoyer,
  lignesEncaissementLocatif,
  lignesFacture,
  lignesReglementAvecFrais,
  lignesSimples,
  partTaxeComprise,
  typeVersion,
  versionAnnulee,
  versionCaduque,
  versionDe,
  type CompteLigne,
  type Produit,
} from './comptabilisation.regles';
import {
  ErreurComptabilisation,
  compteTiersDe,
  contrePassation,
  contrepartieDeRegle,
  intituleRegle,
  journalDe,
  regle,
  sectionActivite,
  tauxTaxe,
  taxeDeRegle,
  tresorerieDe,
  type Resultat,
} from './comptabilisation.outils';
import type { ReferenceSource } from './comptabilisation-locatif';
import { compteAttente, modeAppel, referenceAppel } from './appels-loyer';
import { depuisDecimal } from './pieces.regles';
import { TiersService } from './tiers.service';

/** La version de base de chaque source : « validation », « validation-2 »… et « annulation-k » pour défaire la k-ième. */
export const BASE_VERSION: Readonly<Record<string, string>> = {
  paiement_vente: 'validation',
  reversement_vente: 'paiement',
  facture_mission: 'emission',
  paiement_mission: 'encaissement',
  depense_chantier: 'validation',
  paiement_chantier: 'validation',
  appel_loyer: 'emission',
};

const MOTIF_ANNULATION: Readonly<Record<string, string>> = {
  paiement_vente: 'Paiement contre-passé dans le dossier de vente',
  reversement_vente: 'Reversement annulé',
  facture_mission: 'Prix de la mission modifié',
  paiement_mission: 'Règlement de mission modifié ou supprimé',
  depense_chantier: 'Dépense de chantier rejetée ou retirée',
  paiement_chantier: 'Paiement de chantier annulé',
  appel_loyer: 'Échéance de loyer annulée ou modifiée',
};

const nomProspect = (p: { nom: string; prenom: string | null }) =>
  [p.prenom, p.nom].filter(Boolean).join(' ').trim();

/**
 * Les propositions des ventes, des démarches et de la construction (étape 9) : paiements des acheteurs (terrains
 * confiés : le propriétaire crédité, la commission de MTM retenue avec sa TVA ; terrains de MTM : le produit),
 * reversements de ventes, factures et règlements de missions, dépenses et paiements de chantier. Chaque opération peut
 * se corriger ou s'annuler : elle a un événement par version, et l'annulation d'une version comptabilisée en donne la
 * contre-passation.
 */
@Injectable()
export class PropositionsActivites {
  constructor(private readonly tiers: TiersService) {}

  static gere(source: string): boolean {
    return source in BASE_VERSION;
  }

  async proposer(
    tx: PrismaTransaction,
    e: EvenementComptable,
  ): Promise<Resultat> {
    const base = BASE_VERSION[e.source];
    if (!base)
      throw new ErreurComptabilisation(`Source inconnue : ${e.source}.`);
    const k = versionAnnulee(e.type);
    if (k !== null) {
      return (
        (await contrePassation(
          tx,
          {
            source: e.source,
            sourceId: e.sourceId,
            type: typeVersion(base, k),
          },
          {
            date: e.date,
            libelle: e.libelle,
            reference: null,
            motif: null,
            motifParDefaut: MOTIF_ANNULATION[e.source],
          },
        )) ?? { rien: 'l’opération a été annulée avant d’être comptabilisée.' }
      );
    }
    const version = versionDe(e.type, base);
    if (version === null)
      throw new ErreurComptabilisation(`Événement inconnu : ${e.type}.`);
    const types = (
      await tx.evenementComptable.findMany({
        where: { source: e.source, sourceId: e.sourceId },
        select: { type: true },
      })
    ).map((t) => t.type);
    if (versionCaduque(types, base, version))
      return { rien: 'l’opération a été corrigée ou annulée depuis.' };

    switch (e.source) {
      case 'paiement_vente':
        return this.paiementVente(tx, e);
      case 'reversement_vente':
        return this.reversementVente(tx, e);
      case 'facture_mission':
        return this.factureMission(tx, e, version);
      case 'paiement_mission':
        return this.paiementMission(tx, e);
      case 'depense_chantier':
        return this.depenseChantier(tx, e);
      case 'appel_loyer':
        return this.appelLoyer(tx, e);
      default:
        return this.paiementChantier(tx, e);
    }
  }

  // ---------------------------------------------------------------- ventes

  private async paiementVente(
    tx: PrismaTransaction,
    e: EvenementComptable,
  ): Promise<Resultat> {
    const p = await tx.paiement.findUnique({
      where: { id: e.sourceId },
      include: {
        dossierVente: {
          select: {
            id: true,
            referenceInterne: true,
            prixVente: true,
            prospectId: true,
            prospect: { select: { nom: true, prenom: true } },
            terrain: {
              select: {
                nom: true,
                referenceInterne: true,
                proprietaireId: true,
                produitDirect: true,
                commission: true,
              },
            },
          },
        },
      },
    });
    if (!p) throw new ErreurComptabilisation('Le paiement n’existe plus.');
    if (p.statut !== 'valide')
      return { rien: 'le paiement n’est plus validé.' };
    const d = p.dossierVente;
    const montant = depuisDecimal(p.montant);
    const libelle = `Paiement ${d.referenceInterne ?? 'vente'} — ${nomProspect(d.prospect)}`;
    const tresorerie = await tresorerieDe(tx, null, p.mode);
    const acheteur = await this.compteTiers(tx, 'client', d.prospectId);
    const terrain = d.terrain;
    const confie = !!terrain?.proprietaireId && !terrain.produitDirect;

    if (!confie) {
      const code = 'vente_terrain';
      const r = await regle(tx, code);
      return {
        journalId: r.journalId ?? (await journalDe(tx, tresorerie, code)),
        date: p.datePaiement,
        libelle: libelleProposee(libelle, null),
        reference: d.referenceInterne,
        lignes: lignesEncaissementDirect({
          montant,
          libelle: libelle.slice(0, 200),
          tresorerie,
          client: acheteur,
          produit: await this.produit(tx, code, montant, 'vente', acheteur),
        }),
      };
    }

    if (terrain.commission === null) {
      throw new ErreurComptabilisation(
        `Le terrain ${terrain.referenceInterne} est confié par son propriétaire, mais sa commission n’est pas fixée : complétez la fiche du terrain, puis retraitez.`,
      );
    }
    if (d.prixVente === null) {
      throw new ErreurComptabilisation(
        `Le dossier ${d.referenceInterne ?? ''} n’a pas de prix de vente : la commission ne peut pas être calculée.`,
      );
    }
    // Ce qui a été encaissé avant ce paiement, pour que la commission soit arrondie sur le cumul.
    const avant = await tx.paiement.aggregate({
      where: {
        dossierVenteId: d.id,
        statut: 'valide',
        id: { not: p.id },
        OR: [
          { datePaiement: { lt: p.datePaiement } },
          { datePaiement: p.datePaiement, createdAt: { lt: p.createdAt } },
        ],
      },
      _sum: { montant: true },
    });
    const commission = commissionDuPaiement({
      commission: depuisDecimal(terrain.commission),
      prixVente: depuisDecimal(d.prixVente),
      encaisseAvant: depuisDecimal(avant._sum.montant ?? 0),
      montant,
    });
    const code = 'encaissement_vente_mandat';
    const r = await regle(tx, code);
    return {
      journalId: r.journalId ?? (await journalDe(tx, tresorerie, code)),
      date: p.datePaiement,
      libelle: libelleProposee(libelle, null),
      reference: d.referenceInterne,
      lignes: lignesEncaissementLocatif({
        montant,
        libelle: libelle.slice(0, 200),
        tresorerie,
        locataire: acheteur,
        proprietaire: await this.compteTiers(
          tx,
          'proprietaire',
          terrain.proprietaireId!,
        ),
        honoraires:
          commission > 0
            ? await this.produit(tx, 'commission_vente', commission, 'vente')
            : null,
        intituleHonoraires: 'Commission',
      }),
    };
  }

  private async reversementVente(
    tx: PrismaTransaction,
    e: EvenementComptable,
  ): Promise<Resultat> {
    const rv = await tx.reversementProprietaire.findUnique({
      where: { id: e.sourceId },
      include: {
        proprietaire: { select: { firstName: true, lastName: true } },
        dossierVente: { select: { referenceInterne: true } },
      },
    });
    if (!rv) throw new ErreurComptabilisation('Le reversement n’existe plus.');
    if (rv.statut !== 'paye') return { rien: 'le reversement n’est pas payé.' };
    const code = 'reversement_vente';
    const r = await regle(tx, code);
    const tresorerie = await tresorerieDe(tx, null, rv.modePaiement);
    const libelle = libelleProposee(
      `Reversement de vente ${rv.dossierVente.referenceInterne ?? ''} — ${rv.proprietaire.firstName} ${rv.proprietaire.lastName}`.replace(
        /\s+/g,
        ' ',
      ),
      null,
    );
    return {
      journalId: r.journalId ?? (await journalDe(tx, tresorerie, code)),
      date: rv.datePaiement ?? e.date,
      libelle,
      reference: numeroOperation('RP', rv.createdAt, rv.numeroSeq),
      lignes: lignesSimples(
        depuisDecimal(rv.montant),
        libelle,
        await this.compteTiers(tx, 'proprietaire', rv.proprietaireId),
        tresorerie,
      ),
    };
  }

  // ---------------------------------------------------------------- démarches

  private async factureMission(
    tx: PrismaTransaction,
    e: EvenementComptable,
    version: number,
  ): Promise<Resultat> {
    const m = await tx.missionVerification.findUnique({
      where: { id: e.sourceId },
      select: {
        referenceInterne: true,
        factureReference: true,
        factureEmiseLe: true,
        montantDevis: true,
        prospectId: true,
        prospect: { select: { nom: true, prenom: true } },
      },
    });
    if (!m) throw new ErreurComptabilisation('La mission n’existe plus.');
    if (!m.factureReference)
      return { rien: 'la facture de la mission n’est pas émise.' };
    const prix = depuisDecimal(m.montantDevis ?? 0);
    if (!(prix > 0)) return { rien: 'la mission n’a plus de prix convenu.' };
    const code = 'facture_mission';
    const r = await regle(tx, code);
    if (!r.journalId) {
      throw new ErreurComptabilisation(
        `Une facture ne passe par aucune caisse : choisissez un journal (ventes) dans la règle « ${intituleRegle(code)} ».`,
      );
    }
    const libelle = libelleProposee(
      `Facture ${m.factureReference} — ${nomProspect(m.prospect)}`,
      null,
    );
    return {
      journalId: r.journalId,
      date: version === 1 ? (m.factureEmiseLe ?? e.date) : e.date,
      libelle,
      reference: m.factureReference,
      lignes: lignesFacture({
        libelle,
        client: await this.compteTiers(tx, 'client', m.prospectId),
        produit: await this.produit(tx, code, prix, 'demarches'),
      }),
    };
  }

  private async paiementMission(
    tx: PrismaTransaction,
    e: EvenementComptable,
  ): Promise<Resultat> {
    const p = await tx.paiementMission.findUnique({
      where: { id: e.sourceId },
      include: {
        mission: {
          select: {
            referenceInterne: true,
            prospectId: true,
            prospect: { select: { nom: true, prenom: true } },
          },
        },
      },
    });
    if (!p) return { rien: 'le règlement a été supprimé.' };
    const code = 'encaissement_mission';
    const r = await regle(tx, code);
    const tresorerie = await tresorerieDe(tx, null, p.mode);
    const frais = depuisDecimal(p.frais);
    const libelle = libelleProposee(
      `Règlement ${p.mission.referenceInterne ?? 'mission'} — ${nomProspect(p.mission.prospect)}`,
      null,
    );
    return {
      journalId: r.journalId ?? (await journalDe(tx, tresorerie, code)),
      date: p.datePaiement,
      libelle,
      reference: p.mission.referenceInterne,
      lignes: lignesReglementAvecFrais({
        envoye: depuisDecimal(p.montantEnvoye),
        frais,
        libelle,
        tresorerie,
        client: await this.compteTiers(tx, 'client', p.mission.prospectId),
        compteFrais:
          frais > 0
            ? contrepartieDeRegle(
                await regle(tx, 'frais_transfert'),
                'frais_transfert',
              )
            : null,
      }),
    };
  }

  // ---------------------------------------------------------------- construction

  private async depenseChantier(
    tx: PrismaTransaction,
    e: EvenementComptable,
  ): Promise<Resultat> {
    const d = await tx.depenseChantier.findUnique({
      where: { id: e.sourceId },
      include: {
        projet: { select: { referenceInterne: true } },
        intervenant: { select: { fournisseurId: true } },
      },
    });
    if (!d) return { rien: 'la dépense a été retirée.' };
    if (d.statut !== 'valide')
      return { rien: 'la dépense n’est plus validée.' };
    if (d.payeParClient)
      return {
        rien: 'achat payé directement par le client : ce n’est pas une sortie d’argent de MTM.',
      };
    const code = 'depense_chantier';
    const r = await regle(tx, code);
    const charge = contrepartieDeRegle(r, code);
    charge.sectionCode =
      charge.sectionCode ?? (await sectionActivite(tx, 'construction'));
    const tresorerie = await tresorerieDe(tx, null, d.modePaiement);
    const libelle = libelleProposee(
      `${d.libelle} — chantier ${d.projet.referenceInterne}`,
      null,
    );
    return {
      journalId: r.journalId ?? (await journalDe(tx, tresorerie, code)),
      date: d.date,
      libelle,
      reference: d.projet.referenceInterne,
      lignes: lignesDepense({
        montant: depuisDecimal(d.montant),
        libelle,
        charge,
        tresorerie,
        fournisseur: d.intervenant?.fournisseurId
          ? await this.compteTiers(
              tx,
              'fournisseur',
              d.intervenant.fournisseurId,
            )
          : null,
      }),
    };
  }

  private async paiementChantier(
    tx: PrismaTransaction,
    e: EvenementComptable,
  ): Promise<Resultat> {
    const p = await tx.paiementChantier.findUnique({
      where: { id: e.sourceId },
      include: {
        projet: {
          select: {
            referenceInterne: true,
            clientId: true,
            client: { select: { nom: true, prenom: true } },
          },
        },
      },
    });
    if (!p) throw new ErreurComptabilisation('Le paiement n’existe plus.');
    if (p.statut !== 'valide')
      return { rien: 'le paiement n’est plus validé.' };
    const code = 'paiement_chantier';
    const r = await regle(tx, code);
    const tresorerie = await tresorerieDe(tx, null, p.mode);
    const montant = depuisDecimal(p.montant);
    const client = await this.compteTiers(tx, 'client', p.projet.clientId);
    const libelle = libelleProposee(
      `Paiement chantier ${p.projet.referenceInterne} — ${nomProspect(p.projet.client)}`,
      null,
    );
    return {
      journalId: r.journalId ?? (await journalDe(tx, tresorerie, code)),
      date: p.date,
      libelle,
      reference: p.projet.referenceInterne,
      lignes: lignesEncaissementDirect({
        montant,
        libelle,
        tresorerie,
        client,
        produit: await this.produit(tx, code, montant, 'construction', client),
      }),
    };
  }

  // ---------------------------------------------------------------- outils

  private compteTiers(
    tx: PrismaTransaction,
    type: 'client' | 'proprietaire' | 'fournisseur' | 'locataire',
    ficheId: string,
  ) {
    return compteTiersDe(this.tiers, tx, type, ficheId);
  }

  /**
   * Le produit d'une règle pour un montant taxe comprise : le compte de la règle (section de l'activité par défaut), le
   * hors taxe et la TVA de la taxe de la règle (sans taxe, tout est hors taxe). Sur un compte de tiers sans tiers
   * choisi, le tiers est le client de l'opération.
   */
  private async produit(
    tx: PrismaTransaction,
    code: string,
    ttc: number,
    activite: string,
    client?: CompteLigne,
  ): Promise<Produit> {
    const r = await regle(tx, code);
    const produit = contrepartieDeRegle(r, code);
    // Un compte de tiers sans tiers choisi (avances reçues des clients…) : c'est le client de l'opération.
    if (r.compte?.collectif && !produit.tiersCode && client)
      produit.tiersCode = client.tiersCode ?? null;
    produit.sectionCode =
      produit.sectionCode ?? (await sectionActivite(tx, activite));
    const taxe = taxeDeRegle(r);
    return {
      montants: partTaxeComprise(ttc, taxe ? tauxTaxe(r) : 0),
      produit,
      taxe,
    };
  }

  // ---------------------------------------------------------------- appel des loyers

  /** L'appel d'un loyer à son échéance : le locataire débité, le compte d'attente des loyers appelés crédité. */
  private async appelLoyer(
    tx: PrismaTransaction,
    e: EvenementComptable,
  ): Promise<Resultat> {
    const ech = await tx.echeanceLoyer.findUnique({
      where: { id: e.sourceId },
      select: {
        periode: true,
        statut: true,
        montantPrevu: true,
        bailLocatif: {
          select: {
            referenceInterne: true,
            locataireId: true,
            locataire: { select: { firstName: true, lastName: true } },
            bienLocatif: { select: { proprietaireId: true } },
          },
        },
      },
    });
    if (!ech) throw new ErreurComptabilisation('L’échéance n’existe plus.');
    if (ech.statut === 'annulee') return { rien: 'l’échéance est annulée.' };
    const mode = await modeAppel(tx);
    if (!mode)
      return {
        rien: 'l’appel des loyers n’est plus réglé (règle « Appel de loyer » sans compte ni date).',
      };
    if (!mode.journalId)
      throw new ErreurComptabilisation(
        `Un appel de loyer ne passe par aucune caisse : choisissez un journal (opérations diverses) dans la règle « ${intituleRegle('appel_loyer')} ».`,
      );
    const bail = ech.bailLocatif;
    const reference = referenceAppel(bail.referenceInterne, ech.periode);
    const libelle = libelleProposee(
      `Appel de loyer ${reference} — ${bail.locataire.firstName} ${bail.locataire.lastName}`.trim(),
      null,
    );
    return {
      journalId: mode.journalId,
      date: e.date,
      libelle,
      reference,
      lignes: lignesAppelLoyer({
        montant: depuisDecimal(e.montant),
        libelle,
        locataire: await this.compteTiers(tx, 'locataire', bail.locataireId),
        attente: await compteAttente(
          this.tiers,
          tx,
          mode,
          bail.bienLocatif.proprietaireId,
        ),
      }),
    };
  }

  // ---------------------------------------------------------------- écran

  /** Les numéros et pages des opérations d'origine, lus en une fois. */
  static async references(
    prisma: PrismaService,
    evenements: readonly EvenementComptable[],
  ): Promise<Map<string, ReferenceSource>> {
    const ids = (source: string) =>
      evenements.filter((e) => e.source === source).map((e) => e.sourceId);
    const [paiements, reversements, missions, reglements, depenses, chantiers] =
      await Promise.all([
        prisma.paiement.findMany({
          where: { id: { in: ids('paiement_vente') } },
          select: {
            id: true,
            dossierVente: { select: { id: true, referenceInterne: true } },
          },
        }),
        prisma.reversementProprietaire.findMany({
          where: { id: { in: ids('reversement_vente') } },
          select: { id: true, createdAt: true, numeroSeq: true },
        }),
        prisma.missionVerification.findMany({
          where: { id: { in: ids('facture_mission') } },
          select: { id: true, factureReference: true, referenceInterne: true },
        }),
        prisma.paiementMission.findMany({
          where: { id: { in: ids('paiement_mission') } },
          select: {
            id: true,
            mission: { select: { id: true, referenceInterne: true } },
          },
        }),
        prisma.depenseChantier.findMany({
          where: { id: { in: ids('depense_chantier') } },
          select: {
            id: true,
            projet: { select: { id: true, referenceInterne: true } },
          },
        }),
        prisma.paiementChantier.findMany({
          where: { id: { in: ids('paiement_chantier') } },
          select: {
            id: true,
            createdAt: true,
            numeroSeq: true,
            projetId: true,
          },
        }),
      ]);
    const appels = await prisma.echeanceLoyer.findMany({
      where: { id: { in: ids('appel_loyer') } },
      select: {
        id: true,
        periode: true,
        bailLocatif: {
          select: { referenceInterne: true, bienLocatifId: true },
        },
      },
    });
    const m = new Map<string, ReferenceSource>();
    for (const a of appels)
      m.set(a.id, {
        numero: referenceAppel(a.bailLocatif.referenceInterne, a.periode),
        lien: `/locatif/biens/${a.bailLocatif.bienLocatifId}`,
      });
    for (const p of paiements)
      m.set(p.id, {
        numero: p.dossierVente.referenceInterne,
        lien: `/ventes/${p.dossierVente.id}`,
      });
    for (const r of reversements)
      m.set(r.id, {
        numero: numeroOperation('RP', r.createdAt, r.numeroSeq),
        lien: '/finances/reversements?onglet=reversements',
      });
    for (const x of missions)
      m.set(x.id, {
        numero: x.factureReference ?? x.referenceInterne,
        lien: `/demarches/missions/${x.id}`,
      });
    for (const r of reglements)
      m.set(r.id, {
        numero: r.mission.referenceInterne,
        lien: `/demarches/missions/${r.mission.id}`,
      });
    for (const d of depenses)
      m.set(d.id, {
        numero: d.projet.referenceInterne,
        lien: `/construction/chantiers/${d.projet.id}`,
      });
    for (const p of chantiers)
      m.set(p.id, {
        numero: numeroOperation('PC', p.createdAt, p.numeroSeq),
        lien: `/finances/chantiers/${p.projetId}`,
      });
    return m;
  }
}
