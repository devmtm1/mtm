import { Injectable } from '@nestjs/common';
import type { EvenementComptable, Prisma } from '@prisma/client';
import type {
  PrismaService,
  PrismaTransaction,
} from '../../database/prisma.service';
import { TAUX_GESTION_DEFAUT } from '../finances/flux.service';
import { numeroOperation } from '../finances/tresorerie.calculs';
import { SettingsService } from '../settings/settings.service';
import {
  honorairesGestion,
  libelleProposee,
  lignesEncaissementLocatif,
  lignesRestitutionCaution,
  lignesSimples,
  type CompteLigne,
} from './comptabilisation.regles';
import {
  ErreurComptabilisation,
  contrePassation,
  contrepartieDeRegle,
  intituleRegle,
  journalDe,
  regle,
  sectionActivite,
  tresorerieDe,
  type Regle,
  type Resultat,
} from './comptabilisation.outils';
import { depuisDecimal } from './pieces.regles';
import { TiersService } from './tiers.service';

type TypeTiersLocatif = 'proprietaire' | 'locataire';

const PLURIEL: Record<TypeTiersLocatif, string> = {
  proprietaire: 'propriétaires',
  locataire: 'locataires',
};

const nom = (p: { firstName: string; lastName: string }) =>
  `${p.firstName} ${p.lastName}`.trim();

/** Ce qui permet de retrouver l'opération d'origine d'un événement : son numéro lisible et sa page. */
export interface ReferenceSource {
  numero: string | null;
  lien: string | null;
}

/**
 * Les propositions de la gestion locative (étape 8) : loyers et séjours encaissés (le propriétaire crédité, ses
 * honoraires retenus avec leur TVA), cautions des baux et des séjours, reversements aux propriétaires. Les comptes des
 * propriétaires et des locataires sont leurs comptes tiers, sur le compte collectif de leur type ; les autres comptes
 * viennent des règles, qui naissent vides.
 */
@Injectable()
export class PropositionsLocatif {
  constructor(
    private readonly tiers: TiersService,
    private readonly settings: SettingsService,
  ) {}

  proposer(tx: PrismaTransaction, e: EvenementComptable): Promise<Resultat> {
    switch (e.source) {
      case 'paiement_loyer':
        return this.paiementLoyer(tx, e);
      case 'paiement_sejour':
        return this.paiementSejour(tx, e);
      case 'caution_bail':
        return this.cautionBail(tx, e);
      case 'caution_sejour':
        return this.cautionSejour(tx, e);
      case 'reversement_loyer':
        return this.reversement(tx, e);
      default:
        throw new ErreurComptabilisation(`Source inconnue : ${e.source}.`);
    }
  }

  // ---------------------------------------------------------------- loyers

  private async paiementLoyer(
    tx: PrismaTransaction,
    e: EvenementComptable,
  ): Promise<Resultat> {
    if (e.type === 'rejet') {
      const p = await tx.paiementLoyer.findUnique({
        where: { id: e.sourceId },
        select: {
          notes: true,
          bailLocatif: { select: { referenceInterne: true } },
        },
      });
      return (
        (await contrePassation(
          tx,
          {
            source: 'paiement_loyer',
            sourceId: e.sourceId,
            type: 'validation',
          },
          {
            date: e.date,
            libelle: e.libelle,
            reference: p?.bailLocatif.referenceInterne ?? null,
            motif: null,
            motifParDefaut: 'Encaissement de loyer rejeté après validation',
          },
        )) ?? {
          rien: 'l’encaissement a été rejeté avant d’être comptabilisé.',
        }
      );
    }
    const p = await tx.paiementLoyer.findUnique({
      where: { id: e.sourceId },
      include: {
        bailLocatif: {
          select: {
            referenceInterne: true,
            locataireId: true,
            locataire: { select: { firstName: true, lastName: true } },
            bienLocatif: {
              select: { proprietaireId: true, tauxGestion: true },
            },
          },
        },
      },
    });
    if (!p)
      throw new ErreurComptabilisation(
        'L’encaissement de loyer n’existe plus.',
      );
    if (p.statut !== 'valide')
      return { rien: 'l’encaissement n’est plus validé (rejeté).' };
    const bail = p.bailLocatif;
    const code = 'encaissement_loyer';
    const r = await regle(tx, code);
    const tresorerie = await tresorerieDe(tx, null, p.modePaiement);
    const montant = depuisDecimal(p.montant);
    const libelle = `Loyer ${bail.referenceInterne} — ${nom(bail.locataire)}`;
    return {
      journalId: r.journalId ?? (await journalDe(tx, tresorerie, code)),
      date: p.datePaiement,
      libelle: libelleProposee(libelle, null),
      reference: bail.referenceInterne,
      lignes: lignesEncaissementLocatif({
        montant,
        libelle: libelle.slice(0, 200),
        tresorerie,
        locataire: await this.compteTiers(tx, 'locataire', bail.locataireId),
        proprietaire: await this.compteTiers(
          tx,
          'proprietaire',
          bail.bienLocatif.proprietaireId,
        ),
        honoraires: await this.honoraires(
          tx,
          montant,
          bail.bienLocatif.tauxGestion,
        ),
      }),
    };
  }

  // ---------------------------------------------------------------- séjours

  private async paiementSejour(
    tx: PrismaTransaction,
    e: EvenementComptable,
  ): Promise<Resultat> {
    if (e.type === 'suppression') {
      return (
        (await contrePassation(
          tx,
          {
            source: 'paiement_sejour',
            sourceId: e.sourceId,
            type: 'encaissement',
          },
          {
            date: e.date,
            libelle: e.libelle,
            reference: null,
            motif: null,
            motifParDefaut: 'Règlement de séjour supprimé',
          },
        )) ?? { rien: 'le règlement a été supprimé avant d’être comptabilisé.' }
      );
    }
    const p = await tx.paiementSejour.findUnique({
      where: { id: e.sourceId },
      include: {
        sejour: {
          select: {
            referenceInterne: true,
            locataire: { select: { firstName: true, lastName: true } },
            bienLocatif: {
              select: { proprietaireId: true, tauxGestion: true },
            },
          },
        },
      },
    });
    if (!p) return { rien: 'le règlement a été supprimé.' };
    const s = p.sejour;
    const code = 'encaissement_sejour';
    const r = await regle(tx, code);
    const tresorerie = await tresorerieDe(tx, null, p.mode);
    const montant = depuisDecimal(p.montant);
    const libelle = `Séjour ${s.referenceInterne} — ${nom(s.locataire)}`;
    return {
      journalId: r.journalId ?? (await journalDe(tx, tresorerie, code)),
      date: p.datePaiement,
      libelle: libelleProposee(libelle, null),
      reference: s.referenceInterne,
      lignes: lignesEncaissementLocatif({
        montant,
        libelle: libelle.slice(0, 200),
        tresorerie,
        proprietaire: await this.compteTiers(
          tx,
          'proprietaire',
          s.bienLocatif.proprietaireId,
        ),
        honoraires: await this.honoraires(
          tx,
          montant,
          s.bienLocatif.tauxGestion,
        ),
      }),
    };
  }

  // ---------------------------------------------------------------- cautions

  private async cautionBail(
    tx: PrismaTransaction,
    e: EvenementComptable,
  ): Promise<Resultat> {
    const m = await tx.mouvementCaution.findUnique({
      where: { id: e.sourceId },
      include: {
        bailLocatif: {
          select: {
            referenceInterne: true,
            locataire: { select: { firstName: true, lastName: true } },
            bienLocatif: { select: { proprietaireId: true } },
          },
        },
      },
    });
    if (!m)
      throw new ErreurComptabilisation(
        'Le mouvement de caution n’existe plus.',
      );
    const bail = m.bailLocatif;
    const montant = depuisDecimal(m.montant);
    const libelle = `Caution ${bail.referenceInterne} — ${nom(bail.locataire)}`;
    const caution = contrepartieDeRegle(await regle(tx, 'caution'), 'caution');
    const base = {
      date: m.date,
      libelle: libelleProposee(
        m.type === 'retenue' ? `Retenue sur la c${libelle.slice(1)}` : libelle,
        null,
      ),
      reference: bail.referenceInterne,
    };

    if (m.type === 'retenue') {
      const { journalId, compte } = await this.retenue(
        tx,
        bail.bienLocatif.proprietaireId,
      );
      return {
        ...base,
        journalId: await this.journalRetenue(tx, journalId),
        lignes: lignesSimples(montant, base.libelle, caution, compte),
      };
    }
    const tresorerie = await tresorerieDe(tx, null, m.modePaiement);
    const journalId = await this.journalCaution(tx, tresorerie);
    if (m.type === 'remboursement') {
      return {
        ...base,
        journalId,
        lignes: lignesSimples(montant, base.libelle, caution, tresorerie),
      };
    }
    if (m.type === 'versement' || m.type === 'ajustement') {
      return {
        ...base,
        journalId,
        lignes: lignesSimples(montant, base.libelle, tresorerie, caution),
      };
    }
    throw new ErreurComptabilisation(
      `Type de mouvement de caution inconnu : ${m.type}.`,
    );
  }

  private async cautionSejour(
    tx: PrismaTransaction,
    e: EvenementComptable,
  ): Promise<Resultat> {
    const s = await tx.sejourLocatif.findUnique({
      where: { id: e.sourceId },
      select: {
        referenceInterne: true,
        cautionMontant: true,
        cautionRetenue: true,
        cautionVerseeLe: true,
        cautionVerseeMode: true,
        cautionRestitueeLe: true,
        cautionRestitueeMode: true,
        locataire: { select: { firstName: true, lastName: true } },
        bienLocatif: { select: { proprietaireId: true } },
      },
    });
    if (!s) throw new ErreurComptabilisation('Le séjour n’existe plus.');
    const caution = contrepartieDeRegle(await regle(tx, 'caution'), 'caution');
    const montant = depuisDecimal(s.cautionMontant ?? 0);
    if (!(montant > 0)) return { rien: 'le séjour ne porte plus de caution.' };
    const libelle = libelleProposee(
      `Caution ${s.referenceInterne} — ${nom(s.locataire)}`,
      null,
    );

    if (e.type === 'versement') {
      const tresorerie = await tresorerieDe(tx, null, s.cautionVerseeMode);
      return {
        journalId: await this.journalCaution(tx, tresorerie),
        date: s.cautionVerseeLe ?? e.date,
        libelle,
        reference: s.referenceInterne,
        lignes: lignesSimples(montant, libelle, tresorerie, caution),
      };
    }
    if (e.type === 'restitution') {
      const retenue = Math.min(depuisDecimal(s.cautionRetenue ?? 0), montant);
      const tresorerie =
        montant > retenue
          ? await tresorerieDe(tx, null, s.cautionRestitueeMode)
          : null;
      const ret =
        retenue > 0
          ? await this.retenue(tx, s.bienLocatif.proprietaireId)
          : null;
      const journalId = tresorerie
        ? await this.journalCaution(tx, tresorerie)
        : await this.journalRetenue(tx, ret!.journalId);
      return {
        journalId,
        date: s.cautionRestitueeLe ?? e.date,
        libelle: libelleProposee(`Restitution — ${libelle}`, null),
        reference: s.referenceInterne,
        lignes: lignesRestitutionCaution({
          caution: montant,
          retenue,
          libelle,
          compteCaution: caution,
          tresorerie,
          retenueCompte: ret?.compte ?? null,
        }),
      };
    }
    throw new ErreurComptabilisation(
      `Événement de caution inconnu : ${e.type}.`,
    );
  }

  // ---------------------------------------------------------------- reversements

  private async reversement(
    tx: PrismaTransaction,
    e: EvenementComptable,
  ): Promise<Resultat> {
    const rv = await tx.reversementLoyer.findUnique({
      where: { id: e.sourceId },
      include: {
        proprietaire: { select: { firstName: true, lastName: true } },
      },
    });
    if (!rv) throw new ErreurComptabilisation('Le reversement n’existe plus.');
    if (rv.statut !== 'paye')
      throw new ErreurComptabilisation('Le reversement n’est pas payé.');
    const code = 'reversement_loyer';
    const r = await regle(tx, code);
    const tresorerie = await tresorerieDe(tx, null, rv.modePaiement);
    const numero = numeroOperation('RL', rv.createdAt, rv.numeroSeq);
    const libelle = libelleProposee(
      `Reversement de loyers — ${nom(rv.proprietaire)}`,
      null,
    );
    return {
      journalId: r.journalId ?? (await journalDe(tx, tresorerie, code)),
      date: rv.datePaiement ?? e.date,
      libelle,
      reference: numero,
      lignes: lignesSimples(
        depuisDecimal(rv.montant),
        libelle,
        await this.compteTiers(tx, 'proprietaire', rv.proprietaireId),
        tresorerie,
      ),
    };
  }

  // ---------------------------------------------------------------- outils

  /**
   * Le compte tiers d'une fiche de l'ERP (créé au besoin), sur son compte collectif : le sien, sinon celui de son type.
   */
  private async compteTiers(
    tx: PrismaTransaction,
    type: TypeTiersLocatif,
    ficheId: string,
  ): Promise<CompteLigne> {
    const code = await this.tiers.assurer(type, ficheId, null, tx);
    const t = await tx.compteTiers.findUniqueOrThrow({
      where: { code },
      select: { compteCollectifNumero: true },
    });
    const collectif =
      t.compteCollectifNumero ??
      (await tx.collectifTiers.findUnique({ where: { type } }))?.compteNumero;
    if (!collectif) {
      throw new ErreurComptabilisation(
        `Aucun compte collectif n’est choisi pour les ${PLURIEL[type]} : réglez-le dans Paramètres comptables › À rattacher.`,
      );
    }
    return { compteNumero: collectif, tiersCode: code };
  }

  /** Les honoraires d'un encaissement, au taux du bien (sinon le taux par défaut de Finances), avec la TVA de la règle. */
  private async honoraires(
    tx: PrismaTransaction,
    montant: number,
    tauxBien: Prisma.Decimal | null,
  ) {
    const taux = tauxBien === null ? await this.tauxDefaut() : Number(tauxBien);
    if (!(taux > 0)) return null;
    const code = 'honoraires_gestion';
    const r = await regle(tx, code);
    const produit = contrepartieDeRegle(r, code);
    produit.sectionCode =
      produit.sectionCode ?? (await sectionActivite(tx, 'locatif'));
    const taxe = this.taxe(r);
    return {
      montants: honorairesGestion(
        montant,
        taux,
        taxe ? Number(r.taxe!.taux) : 0,
      ),
      produit,
      taxe,
    };
  }

  private taxe(r: Regle): CompteLigne | null {
    if (!r.taxe) return null;
    if (r.taxe.statut !== 'actif') {
      throw new ErreurComptabilisation(
        `La taxe ${r.taxe.code} de la règle « ${intituleRegle(r.code)} » est en sommeil : choisissez-en une autre.`,
      );
    }
    return { compteNumero: r.taxe.compteNumero };
  }

  /** Le compte d'une retenue sur caution : celui de la règle ; sur un compte collectif sans tiers, le propriétaire. */
  private async retenue(tx: PrismaTransaction, proprietaireId: string) {
    const code = 'caution_retenue';
    const r = await regle(tx, code);
    const compte = contrepartieDeRegle(r, code);
    if (r.compte?.collectif && !compte.tiersCode) {
      compte.tiersCode = (
        await this.compteTiers(tx, 'proprietaire', proprietaireId)
      ).tiersCode;
    }
    return { compte, journalId: r.journalId };
  }

  /** Le journal d'une retenue qui ne passe par aucune caisse : celui de la règle de la retenue, sinon des cautions. */
  private async journalRetenue(
    tx: PrismaTransaction,
    journalRetenue: string | null,
  ): Promise<string> {
    const journalId =
      journalRetenue ?? (await regle(tx, 'caution')).journalId ?? null;
    if (!journalId) {
      throw new ErreurComptabilisation(
        `Une retenue ne passe par aucune caisse : choisissez un journal (opérations diverses) dans la règle « ${intituleRegle('caution_retenue')} ».`,
      );
    }
    return journalId;
  }

  private async journalCaution(
    tx: PrismaTransaction,
    tresorerie: { id: string; nom: string },
  ) {
    return (
      (await regle(tx, 'caution')).journalId ??
      (await journalDe(tx, tresorerie, 'caution'))
    );
  }

  private async tauxDefaut(): Promise<number> {
    const v = await this.settings.getRawValue('finances.tauxGestionDefaut');
    return typeof v === 'number' && v >= 0 && v <= 100
      ? v
      : TAUX_GESTION_DEFAUT;
  }

  // ---------------------------------------------------------------- écran

  /** Les numéros et pages des opérations locatives d'origine, lus en une fois. */
  static async references(
    prisma: PrismaService,
    evenements: readonly EvenementComptable[],
  ): Promise<Map<string, ReferenceSource>> {
    const ids = (source: string) =>
      evenements.filter((e) => e.source === source).map((e) => e.sourceId);
    const [loyers, reglements, cautions, sejours, reversements] =
      await Promise.all([
        prisma.paiementLoyer.findMany({
          where: { id: { in: ids('paiement_loyer') } },
          select: {
            id: true,
            bailLocatif: {
              select: { referenceInterne: true, bienLocatifId: true },
            },
          },
        }),
        prisma.paiementSejour.findMany({
          where: { id: { in: ids('paiement_sejour') } },
          select: {
            id: true,
            sejour: { select: { id: true, referenceInterne: true } },
          },
        }),
        prisma.mouvementCaution.findMany({
          where: { id: { in: ids('caution_bail') } },
          select: {
            id: true,
            bailLocatif: {
              select: { referenceInterne: true, bienLocatifId: true },
            },
          },
        }),
        prisma.sejourLocatif.findMany({
          where: { id: { in: ids('caution_sejour') } },
          select: { id: true, referenceInterne: true },
        }),
        prisma.reversementLoyer.findMany({
          where: { id: { in: ids('reversement_loyer') } },
          select: { id: true, createdAt: true, numeroSeq: true },
        }),
      ]);
    const m = new Map<string, ReferenceSource>();
    for (const l of [...loyers, ...cautions])
      m.set(l.id, {
        numero: l.bailLocatif.referenceInterne,
        lien: `/locatif/biens/${l.bailLocatif.bienLocatifId}`,
      });
    for (const r of reglements)
      m.set(r.id, {
        numero: r.sejour.referenceInterne,
        lien: `/locatif/sejours/${r.sejour.id}`,
      });
    for (const s of sejours)
      m.set(s.id, {
        numero: s.referenceInterne,
        lien: `/locatif/sejours/${s.id}`,
      });
    for (const r of reversements)
      m.set(r.id, {
        numero: numeroOperation('RL', r.createdAt, r.numeroSeq),
        lien: '/finances/reversements?onglet=loyers',
      });
    return m;
  }
}
