import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  PrismaService,
  type PrismaTransaction,
} from '../../database/prisma.service';
import { TAUX_GESTION_DEFAUT } from '../finances/flux.service';
import { SettingsService } from '../settings/settings.service';
import {
  ORDRE_CONTROLES,
  attenduProprietaire,
  bilanControles,
  refusFermeture,
  joursCaisseManquants,
  joursEnClair,
  soldesAGarder,
  type Controle,
  type DetailControle,
} from './cloture-mois.regles';
import {
  NOMS_MOIS,
  aujourdhui,
  erreurCloturePeriode,
  erreurReouverturePeriode,
  isoJour,
} from './comptabilite.regles';
import { ExercicesService } from './exercices.service';
import { ImmobilisationsService } from './immobilisations.service';
import { TvaService } from './tva.service';

/** Au-delà, la liste d'un contrôle se résume : la page où corriger donne le reste. */
const DETAILS_MAX = 12;

const centimes = (v: Prisma.Decimal | number | string | null | undefined) =>
  Math.round(Number(v ?? 0) * 100);
/** 1234567,5 F → « 1 234 567,50 F » ; les centimes seulement s'il y en a. */
const enFrancs = (c: number) => {
  const entier = Math.trunc(Math.abs(c) / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const reste = Math.abs(c) % 100;
  return `${c < 0 ? '−' : ''}${entier}${reste ? ',' + String(reste).padStart(2, '0') : ''} F`;
};
const dateFr = (iso: string) => iso.split('-').reverse().join('/');
const nom = (p: { firstName: string; lastName: string }) =>
  `${p.firstName} ${p.lastName}`.trim();

/**
 * La clôture du mois (étape 15) : les contrôles à mettre au vert avant de fermer un mois (rien au brouillard, aucune
 * opération de l'ERP en attente ou en erreur, caisses clôturées chaque jour, banques rapprochées au dernier jour,
 * dotations aux amortissements et TVA passées, comptes des propriétaires égaux à ce que la gestion leur doit), et les
 * soldes du mois gardés à la fermeture pour la rapidité des états.
 */
@Injectable()
export class ClotureMoisService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly immobilisations: ImmobilisationsService,
    private readonly tva: TvaService,
    private readonly exercices: ExercicesService,
  ) {}

  /**
   * Ferme un mois : refusé tant qu'un contrôle est rouge ; les soldes du mois sont gardés dans la même transaction que
   * la fermeture.
   */
  async fermer(periodeId: string, user: { id: string }) {
    const periode = await this.prisma.periodeComptable.findUnique({
      where: { id: periodeId },
      select: { libelle: true, statut: true },
    });
    if (!periode) throw new NotFoundException('Mois introuvable.');
    if (periode.statut !== 'cloturee') {
      const { bloquants } = bilanControles(await this.controles(periodeId));
      const refus = refusFermeture(periode.libelle, bloquants);
      if (refus) throw new BadRequestException(refus);
    }
    return this.exercices.cloturerPeriode(periodeId, user, (tx) =>
      this.garderSoldes(tx, periodeId),
    );
  }

  /** L'écran d'un mois : sa situation, ses contrôles (s'il est ouvert) et la liste des mois pour en changer. */
  async situation(periodeId?: string) {
    const periode = periodeId
      ? await this.prisma.periodeComptable.findUnique({
          where: { id: periodeId },
          include: { exercice: true },
        })
      : await this.periodeParDefaut();
    if (!periode) throw new NotFoundException('Mois introuvable.');
    const periodes = await this.prisma.periodeComptable.findMany({
      where: { exerciceId: periode.exerciceId },
      select: { numero: true, statut: true, fin: true },
    });
    const refusOrdre = erreurCloturePeriode(
      periodes,
      periode.numero,
      periode.exercice.statut,
    );
    const ouvert = periode.statut !== 'cloturee';
    const controles = ouvert ? await this.controles(periode.id) : [];
    const { peutFermer } = bilanControles(controles);
    const clotureePar = periode.clotureeParId
      ? await this.prisma.user.findUnique({
          where: { id: periode.clotureeParId },
          select: { firstName: true, lastName: true },
        })
      : null;
    return {
      periode: {
        id: periode.id,
        libelle: periode.libelle,
        mois: isoJour(periode.debut).slice(0, 7),
        du: isoJour(periode.debut),
        au: isoJour(periode.fin),
        statut: periode.statut,
        clotureeLe: periode.clotureeLe?.toISOString() ?? null,
        clotureePar: clotureePar ? nom(clotureePar) : null,
        motifReouverture: periode.motifReouverture,
      },
      exercice: {
        id: periode.exercice.id,
        code: periode.exercice.code,
        statut: periode.exercice.statut,
      },
      controles,
      /** Ce qui empêche la fermeture hors contrôles : mois pas fini, mois précédents ouverts, exercice clôturé. */
      refusOrdre: ouvert ? refusOrdre : null,
      peutFermer: ouvert && !refusOrdre && peutFermer,
      peutRouvrir:
        !ouvert &&
        !erreurReouverturePeriode(
          periodes,
          periode.numero,
          periode.exercice.statut,
        ),
      choix: await this.choix(),
    };
  }

  /** Les contrôles d'un mois, dans l'ordre d'affichage. */
  async controles(periodeId: string): Promise<Controle[]> {
    const periode = await this.prisma.periodeComptable.findUniqueOrThrow({
      where: { id: periodeId },
      include: { exercice: true },
    });
    const du = isoJour(periode.debut);
    const au = isoJour(periode.fin);
    const mois = du.slice(0, 7);
    const nomMois = NOMS_MOIS[periode.debut.getUTCMonth()].toLowerCase();
    const liste = await Promise.all([
      this.brouillard(periode.id, periode.libelle),
      this.evenements(periode.fin),
      this.caisses(du, au, nomMois),
      this.banques(periode.fin, au),
      this.dotations(mois),
      this.tvaDuMois(mois),
      this.mandants(periode.exerciceId, periode.fin),
    ]);
    return liste.sort(
      (a, b) =>
        ORDRE_CONTROLES.indexOf(a.code) - ORDRE_CONTROLES.indexOf(b.code),
    );
  }

  /**
   * Garde les soldes du mois, par compte et par tiers : les écritures validées du mois, additionnées. Appelé dans la
   * transaction de la clôture ; la réouverture les efface.
   */
  async garderSoldes(tx: PrismaTransaction, periodeId: string) {
    await tx.soldeMensuel.deleteMany({ where: { periodeId } });
    const lignes = await tx.$queryRaw<
      Array<{
        compteNumero: string;
        tiersId: string | null;
        debit: Prisma.Decimal;
        credit: Prisma.Decimal;
      }>
    >`
      SELECT l."compteNumero", l."tiersId",
             COALESCE(SUM(l."debit"), 0) AS "debit", COALESCE(SUM(l."credit"), 0) AS "credit"
        FROM "compta_lignes" l
        JOIN "compta_pieces" p ON p."id" = l."pieceId"
       WHERE p."periodeId" = ${periodeId} AND p."statut" = 'validee'
       GROUP BY 1, 2`;
    const aGarder = soldesAGarder(
      lignes.map((l) => ({
        compteNumero: l.compteNumero,
        tiersId: l.tiersId,
        debit: Number(l.debit),
        credit: Number(l.credit),
      })),
    );
    if (aGarder.length > 0) {
      await tx.soldeMensuel.createMany({
        data: aGarder.map((l) => ({
          periodeId,
          compteNumero: l.compteNumero,
          tiersId: l.tiersId,
          debit: new Prisma.Decimal(l.debit.toFixed(2)),
          credit: new Prisma.Decimal(l.credit.toFixed(2)),
        })),
      });
    }
    await tx.periodeComptable.update({
      where: { id: periodeId },
      data: { soldesGardesLe: new Date() },
    });
    return aGarder.length;
  }

  // ---------------------------------------------------------------- les contrôles

  private async brouillard(
    periodeId: string,
    libelle: string,
  ): Promise<Controle> {
    const pieces = await this.prisma.pieceComptable.findMany({
      where: { periodeId, statut: 'brouillard' },
      select: {
        id: true,
        date: true,
        libelle: true,
        journal: { select: { code: true } },
      },
      orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
    });
    const n = pieces.length;
    return {
      code: 'brouillard',
      libelle: 'Rien au brouillard',
      etat: n ? 'bloquant' : 'ok',
      resume: n
        ? `${n === 1 ? 'une pièce' : `${n} pièces`} au brouillard en ${libelle.toLowerCase()}`
        : 'Toutes les pièces du mois sont validées.',
      details: this.limiter(
        pieces.map((p) => ({
          libelle: `${p.journal.code} · ${p.libelle}`,
          valeur: dateFr(isoJour(p.date)),
          lien: `/comptabilite/pieces/${p.id}`,
        })),
      ),
      lien: '/comptabilite/pieces',
    };
  }

  private async evenements(fin: Date): Promise<Controle> {
    const evenements = await this.prisma.evenementComptable.findMany({
      where: { statut: { in: ['a_traiter', 'erreur'] }, date: { lte: fin } },
      select: {
        libelle: true,
        date: true,
        statut: true,
        erreur: true,
        montant: true,
      },
      orderBy: { date: 'asc' },
    });
    const erreurs = evenements.filter((e) => e.statut === 'erreur').length;
    const attente = evenements.length - erreurs;
    const morceaux = [
      erreurs ? `${erreurs} en erreur` : '',
      attente ? `${attente} pas encore passée${attente > 1 ? 's' : ''}` : '',
    ].filter(Boolean);
    return {
      code: 'evenements',
      libelle: 'Opérations de l’ERP passées en comptabilité',
      etat: evenements.length ? 'bloquant' : 'ok',
      resume: evenements.length
        ? `opérations de l’ERP à comptabiliser jusqu’au ${dateFr(isoJour(fin))} : ${morceaux.join(', ')}`
        : 'Toutes les opérations validées dans l’ERP sont en comptabilité.',
      details: this.limiter(
        evenements.map((e) => ({
          libelle: e.libelle,
          valeur:
            e.statut === 'erreur'
              ? (e.erreur ?? 'En erreur')
              : `${dateFr(isoJour(e.date))} · ${enFrancs(centimes(e.montant))}`,
          lien: '/comptabilite/a-comptabiliser',
        })),
      ),
      lien: '/comptabilite/a-comptabiliser',
    };
  }

  private async caisses(
    du: string,
    au: string,
    nomMois: string,
  ): Promise<Controle> {
    const caisses = await this.prisma.compteTresorerie.findMany({
      where: { actif: true, type: 'caisse' },
      select: {
        id: true,
        nom: true,
        dateSoldeInitial: true,
        cloturesCaisse: {
          where: { date: { gte: new Date(du), lte: new Date(au) } },
          select: { date: true, decision: true },
        },
      },
      orderBy: { nom: 'asc' },
    });
    const details: DetailControle[] = [];
    for (const c of caisses) {
      // Un mois en cours ne compte que les jours déjà finis.
      const hier = isoJour(new Date(Date.now() - 86_400_000));
      const manquants = joursCaisseManquants({
        du,
        au: au < hier ? au : hier,
        depuis: isoJour(c.dateSoldeInitial),
        faites: new Set(c.cloturesCaisse.map((x) => isoJour(x.date))),
      });
      if (manquants.length) {
        details.push({
          libelle: `${c.nom} : pas clôturée ${joursEnClair(manquants, nomMois)}`,
          lien: '/finances/tresorerie',
        });
      }
      const ouverts = c.cloturesCaisse.filter((x) =>
        ['en_attente', 'a_corriger'].includes(x.decision),
      );
      for (const x of ouverts) {
        details.push({
          libelle: `${c.nom} : écart du ${dateFr(isoJour(x.date))} ${x.decision === 'a_corriger' ? 'à corriger' : 'en attente de décision'}`,
          lien: '/finances/tresorerie',
        });
      }
    }
    return {
      code: 'caisses',
      libelle: 'Caisses clôturées chaque jour',
      etat: details.length ? 'bloquant' : 'ok',
      resume: details.length
        ? `caisses : ${details.length} point${details.length > 1 ? 's' : ''} à régler (jours sans clôture ou écarts non tranchés)`
        : caisses.length
          ? 'Chaque caisse est clôturée chaque jour du mois, sans écart en suspens.'
          : 'Aucune caisse à clôturer.',
      details: this.limiter(details),
      lien: '/finances/tresorerie',
    };
  }

  private async banques(fin: Date, au: string): Promise<Controle> {
    const comptes = await this.prisma.compteTresorerie.findMany({
      where: {
        actif: true,
        type: { not: 'caisse' },
        compteGeneralNumero: { not: null },
      },
      select: {
        id: true,
        nom: true,
        compteGeneralNumero: true,
        etatsRapprochement: {
          where: { au: fin },
          select: { ecart: true, soldeComptable: true },
        },
        _count: { select: { releves: { where: { date: { lte: fin } } } } },
      },
      orderBy: { nom: 'asc' },
    });
    const details: DetailControle[] = [];
    let concernes = 0;
    for (const c of comptes) {
      const numero = c.compteGeneralNumero!;
      const solde = await this.prisma.ligneEcriture.aggregate({
        where: {
          compteNumero: numero,
          piece: { statut: 'validee', date: { lte: fin } },
        },
        _sum: { debit: true, credit: true },
        _count: true,
      });
      // Un compte sans écriture ni relevé jusque-là n'a rien à rapprocher.
      if (solde._count === 0 && c._count.releves === 0) continue;
      concernes += 1;
      const soldeComptable =
        centimes(solde._sum.debit) - centimes(solde._sum.credit);
      const lien = '/comptabilite/rapprochement';
      const etat = c.etatsRapprochement[0];
      if (!etat) {
        details.push({
          libelle: `${c.nom} (${numero}) : pas d’état de rapprochement au ${dateFr(au)}`,
          lien,
        });
      } else if (centimes(etat.ecart) !== 0) {
        details.push({
          libelle: `${c.nom} (${numero}) : écart de rapprochement`,
          valeur: enFrancs(centimes(etat.ecart)),
          lien,
        });
      } else if (centimes(etat.soldeComptable) !== soldeComptable) {
        details.push({
          libelle: `${c.nom} (${numero}) : des écritures ont changé depuis l’état du ${dateFr(au)}, à refaire`,
          valeur: `${enFrancs(centimes(etat.soldeComptable))} → ${enFrancs(soldeComptable)}`,
          lien,
        });
      }
    }
    return {
      code: 'banques',
      libelle: 'Banques rapprochées au dernier jour',
      etat: details.length ? 'bloquant' : 'ok',
      resume: details.length
        ? `banques : ${details.length} compte${details.length > 1 ? 's' : ''} à rapprocher au ${dateFr(au)}`
        : concernes
          ? `Chaque banque a son état de rapprochement au ${dateFr(au)}, sans écart.`
          : 'Aucun compte de banque à rapprocher.',
      details,
      lien: '/comptabilite/rapprochement',
    };
  }

  private async dotations(mois: string): Promise<Controle> {
    const p = await this.immobilisations.previsionDotations(mois);
    const n = p.lignes.length;
    return {
      code: 'dotations',
      libelle: 'Dotations aux amortissements passées',
      etat: n ? 'bloquant' : 'ok',
      resume: n
        ? `dotations aux amortissements à passer jusqu’à ${p.libelleMois} : ${enFrancs(Math.round(p.total * 100))} sur ${n} fiche${n > 1 ? 's' : ''}`
        : 'Les dotations du mois sont passées.',
      details: this.limiter(
        p.lignes.map((l) => ({
          libelle: `${l.numero} · ${l.designation}`,
          valeur: `${l.mois.length + l.avantExercice.length} mois · ${enFrancs(Math.round(l.montant * 100))}`,
          lien: `/comptabilite/immobilisations/${l.id}`,
        })),
      ),
      lien: '/comptabilite/immobilisations',
    };
  }

  private async tvaDuMois(mois: string): Promise<Controle> {
    const e = await this.tva.etat(mois);
    const s = e.synthese;
    const aLiquider = s.tvaCollectee !== 0 || s.tvaDeductible !== 0;
    const l = e.liquidation && !e.liquidation.annulee ? e.liquidation : null;
    const lien = `/comptabilite/tva?mois=${mois}`;
    let resume = 'Pas de TVA ce mois-ci.';
    let bloquant = false;
    if (l && !l.aJour) {
      bloquant = true;
      resume = `TVA de ${e.libelleMois} : des pièces ont changé depuis la liquidation, à refaire`;
    } else if (l) {
      resume = `TVA de ${e.libelleMois} liquidée (pièce ${l.piece}).`;
    } else if (aLiquider) {
      bloquant = true;
      resume = `TVA de ${e.libelleMois} à liquider`;
    }
    return {
      code: 'tva',
      libelle: 'TVA du mois liquidée',
      etat: bloquant ? 'bloquant' : 'ok',
      resume,
      details: bloquant
        ? [
            {
              libelle: 'TVA collectée',
              valeur: enFrancs(Math.round(s.tvaCollectee * 100)),
            },
            {
              libelle: 'TVA déductible',
              valeur: enFrancs(Math.round(s.tvaDeductible * 100)),
            },
          ]
        : [],
      lien,
    };
  }

  /**
   * Les comptes des propriétaires (mandants) : pour chacun, le solde de son compte tiers sur son compte collectif à la
   * fin du mois, dans l'exercice (à-nouveaux compris), comparé à ce que la gestion lui doit à la même date.
   */
  private async mandants(exerciceId: string, fin: Date): Promise<Controle> {
    const collectifDefaut = (
      await this.prisma.collectifTiers.findUnique({
        where: { type: 'proprietaire' },
      })
    )?.compteNumero;
    const tiers = await this.prisma.compteTiers.findMany({
      where: { type: 'proprietaire', proprietaireId: { not: null } },
      select: {
        id: true,
        code: true,
        intitule: true,
        proprietaireId: true,
        compteCollectifNumero: true,
      },
    });
    const soldes = new Map<string, number>();
    for (const t of tiers) {
      const collectif = t.compteCollectifNumero ?? collectifDefaut;
      if (!collectif) continue;
      const s = await this.prisma.ligneEcriture.aggregate({
        where: {
          tiersId: t.id,
          compteNumero: collectif,
          piece: { statut: 'validee', exerciceId, date: { lte: fin } },
        },
        _sum: { debit: true, credit: true },
      });
      soldes.set(t.id, centimes(s._sum.credit) - centimes(s._sum.debit));
    }
    const attendus = await this.attendus(
      tiers.map((t) => t.proprietaireId!),
      fin,
    );
    const details: DetailControle[] = [];
    let suivis = 0;
    for (const t of tiers) {
      const compta = soldes.get(t.id) ?? 0;
      const attendu = attendus.get(t.proprietaireId!) ?? 0;
      if (compta === 0 && attendu === 0) continue;
      suivis += 1;
      if (compta !== attendu) {
        details.push({
          libelle: `${t.code} · ${t.intitule}`,
          valeur: `comptabilité ${enFrancs(compta)}, gestion ${enFrancs(attendu)}`,
          lien: `/comptabilite/tiers/${t.code}`,
        });
      }
    }
    return {
      code: 'mandants',
      libelle: 'Comptes des propriétaires égaux au reste à reverser',
      etat: details.length ? 'bloquant' : 'ok',
      resume: details.length
        ? `comptes des propriétaires : ${details.length} différent${details.length > 1 ? 's' : ''} de ce que la gestion leur doit`
        : suivis
          ? suivis > 1
            ? `Les ${suivis} comptes de propriétaires égalent ce que la gestion leur doit.`
            : 'Le compte du propriétaire égale ce que la gestion lui doit.'
          : 'Aucun propriétaire avec des fonds à reverser.',
      details: this.limiter(details),
      lien: '/comptabilite/tiers',
    };
  }

  /** Ce que la gestion doit à chaque propriétaire à une date : loyers, séjours et ventes encaissés, moins les reversements. */
  private async attendus(proprietaires: string[], fin: Date) {
    const resultat = new Map<string, number>();
    if (proprietaires.length === 0) return resultat;
    const [tauxDefaut, tauxTva, biens, dossiers, rvLoyers, rvVentes] =
      await Promise.all([
        this.tauxGestionDefaut(),
        this.tauxTvaHonoraires(),
        this.prisma.bienLocatif.findMany({
          where: { proprietaireId: { in: proprietaires } },
          select: {
            proprietaireId: true,
            tauxGestion: true,
            baux: {
              select: {
                paiements: {
                  where: {
                    statut: 'valide',
                    datePaiement: { lte: this.finDeJournee(fin) },
                  },
                  select: { montant: true },
                },
              },
            },
            sejours: {
              select: {
                paiements: {
                  where: { datePaiement: { lte: this.finDeJournee(fin) } },
                  select: { montant: true },
                },
              },
            },
          },
        }),
        this.prisma.dossierVente.findMany({
          where: {
            statut: { not: 'annule' },
            terrain: {
              proprietaireId: { in: proprietaires },
              produitDirect: false,
              commission: { not: null },
            },
          },
          select: {
            prixVente: true,
            terrain: { select: { proprietaireId: true, commission: true } },
            paiements: {
              where: {
                statut: 'valide',
                datePaiement: { lte: this.finDeJournee(fin) },
              },
              select: { montant: true },
            },
          },
        }),
        this.prisma.reversementLoyer.groupBy({
          by: ['proprietaireId'],
          where: {
            proprietaireId: { in: proprietaires },
            statut: 'paye',
            datePaiement: { lte: fin },
          },
          _sum: { montant: true },
        }),
        this.prisma.reversementProprietaire.groupBy({
          by: ['proprietaireId'],
          where: {
            proprietaireId: { in: proprietaires },
            statut: 'paye',
            datePaiement: { lte: fin },
          },
          _sum: { montant: true },
        }),
      ]);
    const reverse = new Map<string, number>();
    for (const r of [...rvLoyers, ...rvVentes])
      reverse.set(
        r.proprietaireId,
        (reverse.get(r.proprietaireId) ?? 0) + centimes(r._sum.montant),
      );
    for (const id of proprietaires) {
      const encaissementsLocatifs = biens
        .filter((b) => b.proprietaireId === id)
        .flatMap((b) => {
          const taux =
            b.tauxGestion === null ? tauxDefaut : Number(b.tauxGestion);
          return [
            ...b.baux.flatMap((x) => x.paiements),
            ...b.sejours.flatMap((x) => x.paiements),
          ].map((p) => ({ montant: centimes(p.montant), taux }));
        });
      const ventes = dossiers
        .filter(
          (d) => d.terrain?.proprietaireId === id && Number(d.prixVente) > 0,
        )
        .map((d) => ({
          commission: centimes(d.terrain!.commission),
          prixVente: centimes(d.prixVente),
          encaisse: d.paiements.reduce((t, p) => t + centimes(p.montant), 0),
        }));
      resultat.set(
        id,
        attenduProprietaire({
          encaissementsLocatifs,
          tauxTva,
          ventes,
          reverse: reverse.get(id) ?? 0,
        }),
      );
    }
    return resultat;
  }

  // ---------------------------------------------------------------- outils

  /** Le mois à clôturer en premier : le plus ancien mois ouvert et terminé, sinon le mois en cours. */
  private async periodeParDefaut() {
    const termine = await this.prisma.periodeComptable.findFirst({
      where: {
        statut: { not: 'cloturee' },
        fin: { lt: aujourdhui() },
        exercice: { statut: 'ouvert' },
      },
      orderBy: { debut: 'asc' },
      include: { exercice: true },
    });
    if (termine) return termine;
    return this.prisma.periodeComptable.findFirst({
      where: { debut: { lte: aujourdhui() }, fin: { gte: aujourdhui() } },
      include: { exercice: true },
    });
  }

  /** Les mois de chaque exercice, pour en changer. */
  private async choix() {
    const exercices = await this.prisma.exerciceComptable.findMany({
      orderBy: { debut: 'desc' },
      select: {
        code: true,
        periodes: {
          orderBy: { numero: 'asc' },
          select: { id: true, libelle: true, statut: true },
        },
      },
    });
    return exercices.map((e) => ({ exercice: e.code, periodes: e.periodes }));
  }

  private limiter(details: DetailControle[]): DetailControle[] {
    if (details.length <= DETAILS_MAX) return details;
    return [
      ...details.slice(0, DETAILS_MAX),
      { libelle: `… et ${details.length - DETAILS_MAX} autres` },
    ];
  }

  /** Les paiements portent une heure : tout le dernier jour compte. */
  private finDeJournee(fin: Date) {
    return new Date(fin.getTime() + 86_400_000 - 1);
  }

  /** Le taux de gestion par défaut, comme la comptabilisation des loyers le lit. */
  private async tauxGestionDefaut(): Promise<number> {
    const v = await this.settings.getRawValue('finances.tauxGestionDefaut');
    return typeof v === 'number' && v >= 0 && v <= 100
      ? v
      : TAUX_GESTION_DEFAUT;
  }

  /** La TVA sur les honoraires : celle de la règle « Honoraires de gestion », sinon pas de TVA. */
  private async tauxTvaHonoraires(): Promise<number> {
    const regle = await this.prisma.regleComptabilisation.findUnique({
      where: { code: 'honoraires_gestion' },
      select: { taxe: { select: { taux: true, statut: true } } },
    });
    return regle?.taxe?.statut === 'actif' ? Number(regle.taxe.taux) : 0;
  }
}

export type SituationClotureMois = Awaited<
  ReturnType<ClotureMoisService['situation']>
>;
