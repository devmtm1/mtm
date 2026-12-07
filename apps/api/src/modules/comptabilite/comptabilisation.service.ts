import {
  BadRequestException,
  ConflictException,
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { EvenementComptable } from '@prisma/client';
import {
  PrismaService,
  type PrismaTransaction,
} from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { numeroOperation } from '../finances/tresorerie.calculs';
import { isoJour } from './comptabilite.regles';
import { PropositionsActivites } from './comptabilisation-activites';
import {
  PropositionsLocatif,
  type ReferenceSource,
} from './comptabilisation-locatif';
import {
  ErreurComptabilisation,
  compteCinq,
  compteTiersDe,
  contrePassation,
  contrepartieDeRegle,
  journalDe,
  regle as regleDe,
  sectionActivite,
  tresorerieDe,
  type Proposition,
  type Resultat,
} from './comptabilisation.outils';
import {
  REGLES,
  codeRegleMouvement,
  codeRegleOperation,
  estAnnulation,
  libelleProposee,
  lignesOperation,
  lignesSimples,
  messageErreur,
  type CompteLigne,
  type LigneProposee,
  type StatutEvenement,
} from './comptabilisation.regles';
import { normaliserNumero } from './comptes.regles';
import { TiersService } from './tiers.service';
import { erreurMotif, depuisDecimal } from './pieces.regles';
import { PiecesService } from './pieces.service';
import { normaliserCode } from './referentiels.regles';

type Utilisateur = { id: string };

const LIENS: Record<string, string> = {
  operation_financiere: '/finances/operations',
  mouvement_fonds: '/finances/tresorerie',
};

const LIBELLES_SOURCE: Record<string, string> = {
  operation_financiere: 'Opération financière',
  mouvement_fonds: 'Mouvement de fonds',
  paiement_loyer: 'Loyer encaissé',
  appel_loyer: 'Appel de loyer',
  paiement_sejour: 'Règlement de séjour',
  caution_bail: 'Caution de bail',
  caution_sejour: 'Caution de séjour',
  reversement_loyer: 'Reversement de loyers',
  paiement_vente: 'Paiement d’un acheteur',
  reversement_vente: 'Reversement de vente',
  facture_mission: 'Facture de mission',
  paiement_mission: 'Règlement de mission',
  depense_chantier: 'Dépense de chantier',
  paiement_chantier: 'Paiement de chantier',
};

/**
 * Le moteur de comptabilisation : chaque opération de l'ERP qui touche l'argent dépose un événement ; le moteur en fait
 * une pièce au brouillard, selon les rattachements (catégorie → compte 6 ou 7, caisse ou banque → compte 5 et journal)
 * et les règles de comptabilisation. La comptable contrôle et valide. Un événement qui ne peut pas devenir une pièce
 * reste en erreur, avec ce qu'il faut régler : rien ne se perd, rien ne se comptabilise deux fois.
 */
@Injectable()
export class ComptabilisationService {
  private readonly logger = new Logger(ComptabilisationService.name);
  private enCours = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly pieces: PiecesService,
    private readonly audit: AuditService,
    private readonly locatif: PropositionsLocatif,
    private readonly activites: PropositionsActivites,
    private readonly tiers: TiersService,
  ) {}

  // ---------------------------------------------------------------- traitement

  /** Traite les événements en attente, les plus anciens d'abord. Deux passages simultanés ne se gênent pas. */
  async traiter(
    limite = 200,
  ): Promise<{ comptabilises: number; erreurs: number }> {
    if (this.enCours) return { comptabilises: 0, erreurs: 0 };
    this.enCours = true;
    try {
      const enAttente = await this.prisma.evenementComptable.findMany({
        where: { statut: 'a_traiter' },
        orderBy: { createdAt: 'asc' },
        take: limite,
        select: { id: true },
      });
      let comptabilises = 0;
      let erreurs = 0;
      for (const { id } of enAttente) {
        const r = await this.traiterUn(id);
        if (r === 'comptabilise') comptabilises++;
        if (r === 'erreur') erreurs++;
      }
      return { comptabilises, erreurs };
    } finally {
      this.enCours = false;
    }
  }

  /** Un événement, dans sa transaction : il est verrouillé, et ne devient une pièce qu'une fois. */
  async traiterUn(
    id: string,
  ): Promise<'comptabilise' | 'ignore' | 'erreur' | 'deja'> {
    try {
      const fait = await this.prisma.$transaction(async (tx) => {
        const [verrou] = await tx.$queryRaw<{ id: string }[]>`
          SELECT "id" FROM "compta_evenements" WHERE "id" = ${id} FOR UPDATE SKIP LOCKED`;
        if (!verrou) return 'deja' as const;
        const e = await tx.evenementComptable.findUniqueOrThrow({
          where: { id },
        });
        if (e.statut !== 'a_traiter') return 'deja' as const;
        let pieceId = e.pieceId;
        if (!pieceId) {
          const resultat = await this.proposer(tx, e);
          // L'opération a été annulée avant d'être comptabilisée : il n'y a rien à écrire, et on le dit.
          if ('rien' in resultat) {
            await tx.evenementComptable.update({
              where: { id },
              data: {
                statut: 'ignore',
                erreur: `Rien à comptabiliser : ${resultat.rien}`,
                traiteLe: new Date(),
                tentatives: { increment: 1 },
              },
            });
            return 'ignore' as const;
          }
          pieceId = await this.pieces.creerProposee(tx, resultat);
        }
        await tx.evenementComptable.update({
          where: { id },
          data: {
            statut: 'comptabilise',
            pieceId,
            erreur: null,
            traiteLe: new Date(),
            tentatives: { increment: 1 },
          },
        });
        return 'comptabilise' as const;
      });
      return fait;
    } catch (erreur) {
      if (!(erreur instanceof HttpException)) {
        this.logger.error(`Événement ${id} : ${messageErreur(erreur)}`);
      }
      await this.prisma.evenementComptable.updateMany({
        where: { id, statut: 'a_traiter' },
        data: {
          statut: 'erreur',
          erreur: messageErreur(erreur),
          traiteLe: new Date(),
          tentatives: { increment: 1 },
        },
      });
      return 'erreur';
    }
  }

  /** Remet un événement en erreur (ou ignoré) dans la file, et le traite aussitôt : on a réglé ce qui manquait. */
  async retraiter(id: string, user: Utilisateur) {
    const e = await this.evenement(id);
    if (e.statut !== 'erreur' && e.statut !== 'ignore') {
      throw new ConflictException(
        'Seul un événement en erreur ou ignoré se retraite.',
      );
    }
    await this.prisma.evenementComptable.update({
      where: { id },
      data: { statut: 'a_traiter', erreur: null },
    });
    const resultat = await this.traiterUn(id);
    await this.tracer(user, 'comptabilite.evenement.retraite', id, {
      resultat,
    });
    return this.vueEvenement(await this.evenement(id));
  }

  /** Écarte un événement qui ne doit pas passer en comptabilité : la décision est motivée et tracée, il reste visible. */
  async ignorer(id: string, motif: string, user: Utilisateur) {
    const erreur = erreurMotif(motif);
    if (erreur) throw new BadRequestException(erreur);
    const e = await this.evenement(id);
    if (e.statut !== 'erreur' && e.statut !== 'a_traiter') {
      throw new ConflictException(
        'Seul un événement en attente ou en erreur s’ignore.',
      );
    }
    await this.prisma.evenementComptable.update({
      where: { id },
      data: { statut: 'ignore', erreur: `Ignoré : ${motif.trim()}` },
    });
    await this.tracer(user, 'comptabilite.evenement.ignore', id, {
      motif: motif.trim(),
    });
    return this.vueEvenement(await this.evenement(id));
  }

  // ---------------------------------------------------------------- écran « À comptabiliser »

  async tableau() {
    const [groupes, pieces, evenements] = await Promise.all([
      this.prisma.evenementComptable.groupBy({
        by: ['statut'],
        _count: { _all: true },
      }),
      this.prisma.pieceComptable.findMany({
        where: { statut: 'brouillard', origine: 'evenement' },
        include: {
          journal: { select: { code: true, intitule: true } },
          evenement: true,
        },
        orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
        take: 500,
      }),
      this.prisma.evenementComptable.findMany({
        where: { statut: { in: ['a_traiter', 'erreur', 'ignore'] } },
        orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
        take: 500,
      }),
    ]);
    const compteurs: Record<StatutEvenement, number> = {
      a_traiter: 0,
      comptabilise: 0,
      erreur: 0,
      ignore: 0,
    };
    for (const g of groupes)
      compteurs[g.statut as StatutEvenement] = g._count._all;
    const references = await this.references([
      ...evenements,
      ...pieces
        .map((p) => p.evenement)
        .filter((e): e is EvenementComptable => !!e),
    ]);
    return {
      compteurs: { ...compteurs, proposees: pieces.length },
      pieces: pieces.map((p) => ({
        id: p.id,
        date: isoJour(p.date),
        journal: p.journal,
        libelle: p.libelle,
        reference: p.reference,
        // Le montant de l’opération, pas le total des débits (un loyer avec honoraires en a plusieurs).
        montant: depuisDecimal(p.evenement?.montant ?? p.totalDebit) / 100,
        contrePassation: !!p.contrePasseDeId,
        source: p.evenement ? this.source(p.evenement, references) : null,
      })),
      evenements: evenements.map((e) => this.vueEvenement(e, references)),
    };
  }

  // ---------------------------------------------------------------- règles

  /** Les règles, dans l'ordre de l'écran ; celles qui manquent sont créées vides. */
  async regles() {
    await this.prisma.regleComptabilisation.createMany({
      data: REGLES.map((r) => ({ code: r.code })),
      skipDuplicates: true,
    });
    const regles = await this.prisma.regleComptabilisation.findMany({
      include: {
        journal: { select: { id: true, code: true, intitule: true } },
        compte: { select: { numero: true, intitule: true } },
        tiers: { select: { code: true, intitule: true } },
        section: { select: { code: true, intitule: true } },
        taxe: { select: { code: true, intitule: true, taux: true } },
      },
    });
    const parCode = new Map(regles.map((r) => [r.code, r]));
    return REGLES.map((d) => {
      const r = parCode.get(d.code)!;
      return {
        code: d.code,
        intitule: d.intitule,
        aide: d.aide,
        contrepartie: d.contrepartie,
        avecTaxe: !!d.taxe,
        avecDepuis: !!d.depuis,
        depuis: r.depuis ? isoJour(r.depuis) : null,
        journal: r.journal,
        compte: r.compte,
        tiers: r.tiers,
        section: r.section,
        taxe: r.taxe
          ? {
              code: r.taxe.code,
              intitule: r.taxe.intitule,
              taux: Number(r.taxe.taux),
            }
          : null,
        /** Une règle qui exige un compte de contrepartie et n'en a pas : ses événements iront en erreur. */
        incomplete: d.contrepartie && !r.compteNumero,
      };
    });
  }

  async modifierRegle(
    code: string,
    dto: {
      journalId?: string | null;
      compteNumero?: string | null;
      tiersCode?: string | null;
      sectionCode?: string | null;
      taxeCode?: string | null;
      depuis?: string | null;
    },
    user: Utilisateur,
  ) {
    const definition = REGLES.find((r) => r.code === code);
    if (!definition) throw new NotFoundException('Cette règle n’existe pas.');
    await this.regles();
    const depuis = await this.depuisDeRegle(code, definition.depuis, dto);
    const numero = dto.compteNumero ? normaliserNumero(dto.compteNumero) : null;
    const tiersCode = dto.tiersCode?.trim().toUpperCase() || null;
    const sectionCode = dto.sectionCode
      ? normaliserCode(dto.sectionCode) || null
      : null;
    const taxeCode = dto.taxeCode?.trim().toUpperCase() || null;
    if (taxeCode && !definition.taxe)
      throw new BadRequestException(
        `La règle « ${definition.intitule} » ne porte pas de taxe.`,
      );
    const taxe = taxeCode
      ? await this.prisma.codeTaxe.findUnique({ where: { code: taxeCode } })
      : null;
    if (taxeCode && !taxe)
      throw new BadRequestException(`La taxe ${taxeCode} n’existe pas.`);
    if (taxe && taxe.statut !== 'actif')
      throw new BadRequestException(`La taxe ${taxe.code} est en sommeil.`);
    if (taxe && taxe.type !== 'tva_collectee')
      throw new BadRequestException(
        'Sur des honoraires, la taxe est une TVA collectée.',
      );
    const [journal, compte, tiers, section] = await Promise.all([
      dto.journalId
        ? this.prisma.journalComptable.findUnique({
            where: { id: dto.journalId },
          })
        : null,
      numero
        ? this.prisma.compteGeneral.findUnique({ where: { numero } })
        : null,
      tiersCode
        ? this.prisma.compteTiers.findUnique({ where: { code: tiersCode } })
        : null,
      sectionCode
        ? this.prisma.sectionAnalytique.findUnique({
            where: { code: sectionCode },
          })
        : null,
    ]);
    if (dto.journalId && !journal)
      throw new BadRequestException('Ce journal n’existe pas.');
    if (numero && !compte)
      throw new BadRequestException(
        `Le compte ${numero} n’existe pas dans le plan.`,
      );
    if (compte && compte.statut !== 'actif')
      throw new BadRequestException(
        `Le compte ${compte.numero} est en sommeil.`,
      );
    if (compte && compte.classe > 8)
      throw new BadRequestException(
        'Un compte de classe 9 ne sert pas aux écritures générales.',
      );
    if (tiersCode && !tiers)
      throw new BadRequestException(`Le tiers ${tiersCode} n’existe pas.`);
    if (tiers && !compte?.collectif)
      throw new BadRequestException(
        'Un tiers ne va que sur un compte collectif (401, 411, 421…).',
      );
    if (sectionCode && !section)
      throw new BadRequestException(`La section ${sectionCode} n’existe pas.`);
    await this.prisma.regleComptabilisation.update({
      where: { code },
      data: {
        journalId: journal?.id ?? null,
        compteNumero: compte?.numero ?? null,
        tiersId: tiers?.id ?? null,
        sectionId: section?.id ?? null,
        taxeId: taxe?.id ?? null,
        ...(definition.depuis ? { depuis } : {}),
        modifieParId: user.id,
      },
    });
    await this.tracer(
      user,
      'comptabilite.regle.updated',
      code,
      {
        journal: journal?.code ?? null,
        compte: compte?.numero ?? null,
        tiers: tiers?.code ?? null,
        section: section?.code ?? null,
        taxe: taxe?.code ?? null,
        ...(definition.depuis
          ? { depuis: depuis ? isoJour(depuis) : null }
          : {}),
      },
      'RegleComptabilisation',
    );
    return (await this.regles()).find((r) => r.code === code)!;
  }

  /**
   * La date de départ de l'appel des loyers. Elle va avec le compte d'attente ; elle ne change plus une fois des loyers
   * appelés (les pièces passées en dépendent) ; et elle tombe après le dernier loyer déjà comptabilisé à l'encaissement,
   * sinon ce loyer serait compté deux fois chez le locataire.
   */
  private async depuisDeRegle(
    code: string,
    avecDepuis: boolean | undefined,
    dto: { compteNumero?: string | null; depuis?: string | null },
  ): Promise<Date | null> {
    if (!avecDepuis) {
      if (dto.depuis)
        throw new BadRequestException(
          'Cette règle ne porte pas de date de départ.',
        );
      return null;
    }
    const depuis = dto.depuis ? new Date(`${dto.depuis}T00:00:00.000Z`) : null;
    if (dto.depuis && Number.isNaN(depuis!.getTime()))
      throw new BadRequestException('La date s’écrit AAAA-MM-JJ.');
    if (dto.compteNumero && !depuis)
      throw new BadRequestException(
        'Indiquez à partir de quelle échéance les loyers sont appelés.',
      );
    if (depuis && !dto.compteNumero)
      throw new BadRequestException(
        'Choisissez le compte d’attente des loyers appelés.',
      );
    const actuelle = await this.prisma.regleComptabilisation.findUnique({
      where: { code },
      select: { compteNumero: true, depuis: true },
    });
    const change =
      (actuelle?.depuis?.getTime() ?? null) !== (depuis?.getTime() ?? null) ||
      (actuelle?.compteNumero ?? null) !==
        (dto.compteNumero ? normaliserNumero(dto.compteNumero) : null);
    if (
      change &&
      (await this.prisma.evenementComptable.count({
        where: { source: 'appel_loyer' },
      })) > 0
    )
      throw new ConflictException(
        'Des loyers sont déjà appelés : le compte d’attente et la date de départ ne changent plus. Pour corriger, passez une écriture d’opérations diverses.',
      );
    if (depuis) {
      const [dernier] = await this.prisma.$queryRaw<{ jour: Date }[]>`
        SELECT max(coalesce(ech."dateEcheance", p."datePaiement")) AS jour
        FROM "compta_evenements" ev
        JOIN "paiements_loyer" p ON p."id" = ev."sourceId"
        LEFT JOIN "echeances_loyer" ech ON ech."id" = p."echeanceId"
        WHERE ev."source" = 'paiement_loyer' AND ev."pieceId" IS NOT NULL
          AND p."type" <> 'regularisation'`;
      if (dernier?.jour && dernier.jour >= depuis)
        throw new BadRequestException(
          `Un loyer à échéance du ${dernier.jour.toLocaleDateString('fr-FR', { timeZone: 'UTC' })} est déjà comptabilisé à l’encaissement : l’appel des loyers part d’une date postérieure.`,
        );
    }
    return depuis;
  }

  // ---------------------------------------------------------------- propositions

  private async proposer(
    tx: PrismaTransaction,
    e: EvenementComptable,
  ): Promise<Resultat> {
    // Avant la date de bascule, l'opération est déjà dans les soldes d'ouverture repris de Sage : l'écrire à nouveau
    // la compterait deux fois.
    const reprise = await tx.pieceComptable.findFirst({
      where: { origine: 'reprise', contrePassePar: null },
      orderBy: { createdAt: 'desc' },
      select: { date: true },
    });
    const jourBascule = reprise?.date.toLocaleDateString('fr-FR', {
      timeZone: 'UTC',
    });
    if (reprise && e.date < reprise.date)
      return {
        rien: `l’opération est antérieure à la bascule du ${jourBascule} ; elle est comprise dans les soldes d’ouverture.`,
      };
    // L'annulation, après la bascule, d'une opération d'avant : il n'y a pas de pièce à contre-passer, mais les soldes
    // d'ouverture la comptent. L'ignorer laisserait des soldes faux sans que personne ne le voie.
    if (reprise && /^(rejet|suppression|annulation-\d+)$/.test(e.type)) {
      const origine = await tx.evenementComptable.findFirst({
        where: {
          source: e.source,
          sourceId: e.sourceId,
          id: { not: e.id },
          date: { lt: reprise.date },
          pieceId: null,
        },
        select: { date: true },
      });
      if (origine)
        throw new ErreurComptabilisation(
          `L’opération annulée, du ${origine.date.toLocaleDateString('fr-FR', { timeZone: 'UTC' })}, est antérieure à la bascule du ${jourBascule} : elle est dans les soldes d’ouverture, sans pièce à contre-passer. Passez l’annulation à la main en opérations diverses, puis ignorez cet événement.`,
        );
    }
    if (e.source === 'operation_financiere')
      return this.proposerOperation(tx, e.sourceId);
    if (e.source === 'mouvement_fonds')
      return this.proposerMouvement(tx, e.sourceId);
    if (PropositionsActivites.gere(e.source))
      return this.activites.proposer(tx, e);
    return this.locatif.proposer(tx, e);
  }

  private async proposerOperation(
    tx: PrismaTransaction,
    id: string,
  ): Promise<Proposition> {
    const op = await tx.operationFinanciere.findUnique({
      where: { id },
      include: { compte: true },
    });
    if (!op) throw new ErreurComptabilisation('L’opération n’existe plus.');
    if (op.statut !== 'validee')
      throw new ErreurComptabilisation('L’opération n’est pas validée.');
    const reference = numeroOperation('OP', op.createdAt, op.numeroSeq);

    // Une annulation contre-passe la pièce de l'opération d'origine, si elle en a une.
    if (op.corrigeId) {
      const origine = await tx.operationFinanciere.findUnique({
        where: { id: op.corrigeId },
      });
      const annulation = estAnnulation(
        {
          sens: op.sens,
          montant: depuisDecimal(op.montant),
          corrigeId: op.corrigeId,
        },
        origine
          ? { sens: origine.sens, montant: depuisDecimal(origine.montant) }
          : null,
      );
      if (annulation) {
        const contre = await contrePassation(
          tx,
          { source: 'operation_financiere', sourceId: op.corrigeId },
          {
            date: op.date,
            libelle: op.libelle,
            reference,
            motif: op.motifCorrection,
            motifParDefaut: 'Annulation de l’opération dans Finances',
          },
        );
        if (contre) return contre;
      }
    }

    const code = codeRegleOperation(op.sens, op.nature);
    const regle = await regleDe(tx, code);
    const tresorerie = await tresorerieDe(tx, op.compte, op.modePaiement);
    const journalId =
      regle.journalId ?? (await journalDe(tx, tresorerie, code));

    let contrepartie: CompteLigne;
    const definition = REGLES.find((r) => r.code === code)!;
    if (code.endsWith('_frais_proprietaire')) {
      // Frais avancés pour un propriétaire : sa créance sur lui, pas une charge de MTM.
      if (op.entityType !== 'proprietaire' || !op.entityId)
        throw new ErreurComptabilisation(
          'Cette opération sur les frais d’un propriétaire ne dit pas lequel : choisissez-le dans l’opération.',
        );
      contrepartie = await compteTiersDe(
        this.tiers,
        tx,
        'proprietaire',
        op.entityId,
      );
    } else if (definition.contrepartie) {
      contrepartie = contrepartieDeRegle(regle, code);
    } else {
      const rattachement = await tx.rattachementCategorie.findUnique({
        where: { sens_categorie: { sens: op.sens, categorie: op.categorie } },
        include: { section: { select: { code: true, statut: true } } },
      });
      const compteNumero = rattachement?.compteNumero ?? regle.compte?.numero;
      if (!compteNumero) {
        throw new ErreurComptabilisation(
          `La catégorie « ${op.categorie} » (${op.sens === 'recette' ? 'recette' : 'dépense'}) n’a pas de compte : rattachez-la dans Paramètres comptables › Rattachements.`,
        );
      }
      contrepartie = {
        compteNumero,
        tiersCode: regle.tiers?.code ?? null,
        sectionCode:
          rattachement?.section?.code ??
          regle.section?.code ??
          (await sectionActivite(tx, op.activite)),
      };
    }
    return {
      journalId,
      date: op.date,
      libelle: libelleProposee(op.libelle, null),
      reference,
      lignes: lignesOperation({
        sens: op.sens,
        montant: depuisDecimal(op.montant),
        libelle: op.libelle.slice(0, 200),
        tresorerie: { compteNumero: tresorerie.compteNumero },
        contrepartie,
      }),
    };
  }

  private async proposerMouvement(
    tx: PrismaTransaction,
    id: string,
  ): Promise<Proposition> {
    const m = await tx.mouvementFonds.findUnique({
      where: { id },
      include: { compteSource: true, compteDestination: true },
    });
    if (!m)
      throw new ErreurComptabilisation('Le mouvement de fonds n’existe plus.');
    if (m.statut !== 'confirme')
      throw new ErreurComptabilisation(
        'Le mouvement de fonds n’est pas confirmé.',
      );
    const code = codeRegleMouvement(
      m.type,
      !!m.compteSource,
      !!m.compteDestination,
    );
    if (!REGLES.some((r) => r.code === code))
      throw new ErreurComptabilisation(
        `Type de mouvement inconnu : ${m.type}.`,
      );
    const regle = await regleDe(tx, code);
    const montant = depuisDecimal(m.montant);
    const libelle = m.motif.slice(0, 200);
    const source = m.compteSource ? compteCinq(m.compteSource) : null;
    const destination = m.compteDestination
      ? compteCinq(m.compteDestination)
      : null;

    let lignes: LigneProposee[];
    let tresorerie: { id: string; nom: string };
    if (source && destination) {
      lignes = lignesSimples(montant, libelle, destination, source);
      tresorerie = m.compteSource!;
    } else if (source) {
      lignes = lignesSimples(
        montant,
        libelle,
        contrepartieDeRegle(regle, code),
        source,
      );
      tresorerie = m.compteSource!;
    } else if (destination) {
      lignes = lignesSimples(
        montant,
        libelle,
        destination,
        contrepartieDeRegle(regle, code),
      );
      tresorerie = m.compteDestination!;
    } else {
      throw new ErreurComptabilisation(
        'Le mouvement de fonds ne touche aucun compte de trésorerie.',
      );
    }
    return {
      journalId: regle.journalId ?? (await journalDe(tx, tresorerie, code)),
      date: m.date,
      libelle: libelleProposee(libelle, null),
      reference: numeroOperation('MF', m.createdAt, m.numeroSeq),
      lignes,
    };
  }

  // ---------------------------------------------------------------- outils

  private async evenement(id: string) {
    const e = await this.prisma.evenementComptable.findUnique({
      where: { id },
    });
    if (!e) throw new NotFoundException('Cet événement n’existe pas.');
    return e;
  }

  /** Les numéros lisibles et les pages des opérations d'origine (OP-2026-000123, MF-2026-000004, BL-…), lus en une fois. */
  private async references(
    evenements: EvenementComptable[],
  ): Promise<Map<string, ReferenceSource>> {
    const ids = (source: string) =>
      evenements.filter((e) => e.source === source).map((e) => e.sourceId);
    const [ops, mouvements, locatif, activites] = await Promise.all([
      this.prisma.operationFinanciere.findMany({
        where: { id: { in: ids('operation_financiere') } },
        select: { id: true, createdAt: true, numeroSeq: true },
      }),
      this.prisma.mouvementFonds.findMany({
        where: { id: { in: ids('mouvement_fonds') } },
        select: { id: true, createdAt: true, numeroSeq: true },
      }),
      PropositionsLocatif.references(this.prisma, evenements),
      PropositionsActivites.references(this.prisma, evenements),
    ]);
    for (const [id, ref] of activites) locatif.set(id, ref);
    for (const o of ops)
      locatif.set(o.id, {
        numero: numeroOperation('OP', o.createdAt, o.numeroSeq),
        lien: LIENS.operation_financiere,
      });
    for (const m of mouvements)
      locatif.set(m.id, {
        numero: numeroOperation('MF', m.createdAt, m.numeroSeq),
        lien: LIENS.mouvement_fonds,
      });
    return locatif;
  }

  private source(
    e: EvenementComptable,
    references?: Map<string, ReferenceSource>,
  ) {
    const ref = references?.get(e.sourceId);
    return {
      type: e.source,
      libelle: LIBELLES_SOURCE[e.source] ?? e.source,
      numero: ref?.numero ?? null,
      lien: ref?.lien ?? LIENS[e.source] ?? null,
    };
  }

  private vueEvenement(
    e: EvenementComptable,
    references?: Map<string, ReferenceSource>,
  ) {
    return {
      id: e.id,
      statut: e.statut as StatutEvenement,
      date: isoJour(e.date),
      libelle: e.libelle,
      montant: depuisDecimal(e.montant) / 100,
      erreur: e.erreur,
      tentatives: e.tentatives,
      pieceId: e.pieceId,
      traiteLe: e.traiteLe,
      source: this.source(e, references),
    };
  }

  private async tracer(
    user: Utilisateur,
    action: string,
    entityId: string,
    valeur: Record<string, unknown>,
    entityType = 'EvenementComptable',
  ) {
    await this.audit.record({
      userId: user.id,
      action,
      entityType,
      entityId,
      newValue: valeur,
    });
  }
}
