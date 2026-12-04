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
import { compteDuMode, numeroOperation } from '../finances/tresorerie.calculs';
import { isoJour } from './comptabilite.regles';
import {
  REGLES,
  SECTION_PAR_ACTIVITE,
  codeRegleMouvement,
  codeRegleOperation,
  estAnnulation,
  libelleProposee,
  lignesInversees,
  lignesOperation,
  lignesSimples,
  messageErreur,
  type CompteLigne,
  type LigneProposee,
  type StatutEvenement,
} from './comptabilisation.regles';
import { normaliserNumero } from './comptes.regles';
import { erreurMotif, depuisDecimal, numeroPiece } from './pieces.regles';
import { PiecesService } from './pieces.service';
import { normaliserCode } from './referentiels.regles';

type Utilisateur = { id: string };

interface Proposition {
  journalId: string;
  date: Date;
  libelle: string;
  reference: string | null;
  lignes: LigneProposee[];
  contrePasseDeId?: string | null;
  motifContrePassation?: string | null;
}

/** L'erreur d'un événement : un message pour la comptable, qui dit quoi régler. */
class ErreurComptabilisation extends BadRequestException {}

const LIENS: Record<string, string> = {
  operation_financiere: '/finances/operations',
  mouvement_fonds: '/finances/tresorerie',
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
  async traiterUn(id: string): Promise<'comptabilise' | 'erreur' | 'deja'> {
    try {
      const fait = await this.prisma.$transaction(async (tx) => {
        const [verrou] = await tx.$queryRaw<{ id: string }[]>`
          SELECT "id" FROM "compta_evenements" WHERE "id" = ${id} FOR UPDATE SKIP LOCKED`;
        if (!verrou) return false;
        const e = await tx.evenementComptable.findUniqueOrThrow({
          where: { id },
        });
        if (e.statut !== 'a_traiter') return false;
        const pieceId =
          e.pieceId ??
          (await this.pieces.creerProposee(tx, await this.proposer(tx, e)));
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
        return true;
      });
      return fait ? 'comptabilise' : 'deja';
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
        montant: depuisDecimal(p.totalDebit) / 100,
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
        journal: r.journal,
        compte: r.compte,
        tiers: r.tiers,
        section: r.section,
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
    },
    user: Utilisateur,
  ) {
    if (!REGLES.some((r) => r.code === code))
      throw new NotFoundException('Cette règle n’existe pas.');
    await this.regles();
    const numero = dto.compteNumero ? normaliserNumero(dto.compteNumero) : null;
    const tiersCode = dto.tiersCode?.trim().toUpperCase() || null;
    const sectionCode = dto.sectionCode
      ? normaliserCode(dto.sectionCode) || null
      : null;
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
      },
      'RegleComptabilisation',
    );
    return (await this.regles()).find((r) => r.code === code)!;
  }

  // ---------------------------------------------------------------- propositions

  private async proposer(
    tx: PrismaTransaction,
    e: EvenementComptable,
  ): Promise<Proposition> {
    if (e.source === 'operation_financiere')
      return this.proposerOperation(tx, e.sourceId);
    if (e.source === 'mouvement_fonds')
      return this.proposerMouvement(tx, e.sourceId);
    throw new ErreurComptabilisation(`Source inconnue : ${e.source}.`);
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
        const contre = await this.contrePassation(
          tx,
          op.corrigeId,
          op.date,
          op.libelle,
          reference,
          op.motifCorrection,
        );
        if (contre) return contre;
      }
    }

    const code = codeRegleOperation(op.sens, op.nature);
    const regle = await this.regle(tx, code);
    const tresorerie = await this.tresorerieOperation(tx, op);
    const journalId =
      regle.journalId ?? (await this.journalDe(tx, tresorerie, code));

    let contrepartie: CompteLigne;
    const definition = REGLES.find((r) => r.code === code)!;
    if (definition.contrepartie) {
      contrepartie = this.contrepartieDeRegle(regle, definition.intitule);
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
          (await this.sectionActivite(tx, op.activite)),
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
    const regle = await this.regle(tx, code);
    const montant = depuisDecimal(m.montant);
    const libelle = m.motif.slice(0, 200);
    const source = m.compteSource ? this.compteCinq(m.compteSource) : null;
    const destination = m.compteDestination
      ? this.compteCinq(m.compteDestination)
      : null;
    const intitule = REGLES.find((r) => r.code === code)!.intitule;

    let lignes: LigneProposee[];
    let tresorerie: { id: string; nom: string };
    if (source && destination) {
      lignes = lignesSimples(montant, libelle, destination, source);
      tresorerie = m.compteSource!;
    } else if (source) {
      lignes = lignesSimples(
        montant,
        libelle,
        this.contrepartieDeRegle(regle, intitule),
        source,
      );
      tresorerie = m.compteSource!;
    } else if (destination) {
      lignes = lignesSimples(
        montant,
        libelle,
        destination,
        this.contrepartieDeRegle(regle, intitule),
      );
      tresorerie = m.compteDestination!;
    } else {
      throw new ErreurComptabilisation(
        'Le mouvement de fonds ne touche aucun compte de trésorerie.',
      );
    }
    return {
      journalId:
        regle.journalId ?? (await this.journalDe(tx, tresorerie, code)),
      date: m.date,
      libelle: libelleProposee(libelle, null),
      reference: numeroOperation('MF', m.createdAt, m.numeroSeq),
      lignes,
    };
  }

  /** La contre-passation de la pièce d'une opération, quand elle existe ; sinon null (la correction se comptabilise seule). */
  private async contrePassation(
    tx: PrismaTransaction,
    operationOrigineId: string,
    date: Date,
    libelle: string,
    reference: string,
    motif: string | null,
  ): Promise<Proposition | null> {
    const evenement = await tx.evenementComptable.findFirst({
      where: {
        source: 'operation_financiere',
        sourceId: operationOrigineId,
        pieceId: { not: null },
      },
      include: {
        piece: {
          include: {
            contrePassePar: { select: { id: true } },
            lignes: {
              orderBy: { ordre: 'asc' },
              include: {
                tiers: { select: { code: true } },
                section: { select: { code: true } },
              },
            },
            journal: { select: { code: true } },
            exercice: { select: { code: true } },
          },
        },
      },
    });
    const piece = evenement?.piece;
    if (!piece) return null;
    const lignes = lignesInversees(
      piece.lignes.map((l) => ({
        compteNumero: l.compteNumero,
        tiersCode: l.tiers?.code ?? null,
        sectionCode: l.section?.code ?? null,
        libelle: libelle.slice(0, 200),
        debit: depuisDecimal(l.debit),
        credit: depuisDecimal(l.credit),
      })),
    );
    // La pièce d'origine validée et pas encore contre-passée : la nouvelle s'y rattache, comme une contre-passation.
    const lier = piece.statut === 'validee' && !piece.contrePassePar;
    return {
      journalId: piece.journalId,
      date,
      libelle: lier
        ? `Contre-passation de ${numeroPiece(piece.journal.code, piece.exercice.code, piece.numero!)} — ${libelle}`.slice(
            0,
            200,
          )
        : libelle.slice(0, 200),
      reference,
      lignes,
      contrePasseDeId: lier ? piece.id : null,
      motifContrePassation: lier
        ? motif?.trim() || 'Annulation de l’opération dans Finances'
        : null,
    };
  }

  // ---------------------------------------------------------------- outils

  private async regle(tx: PrismaTransaction, code: string) {
    return tx.regleComptabilisation.upsert({
      where: { code },
      create: { code },
      update: {},
      include: {
        compte: { select: { numero: true } },
        tiers: { select: { code: true } },
        section: { select: { code: true } },
      },
    });
  }

  private contrepartieDeRegle(
    regle: {
      compte: { numero: string } | null;
      tiers: { code: string } | null;
      section: { code: string } | null;
    },
    intitule: string,
  ): CompteLigne {
    if (!regle.compte) {
      throw new ErreurComptabilisation(
        `La règle « ${intitule} » n’a pas de compte de contrepartie : réglez-la dans À comptabiliser › Règles.`,
      );
    }
    return {
      compteNumero: regle.compte.numero,
      tiersCode: regle.tiers?.code ?? null,
      sectionCode: regle.section?.code ?? null,
    };
  }

  /** Le compte de trésorerie d'une opération : celui qu'elle impose, sinon celui qui sert son mode de paiement. */
  private async tresorerieOperation(
    tx: PrismaTransaction,
    op: {
      compte: {
        id: string;
        nom: string;
        compteGeneralNumero: string | null;
      } | null;
      modePaiement: string | null;
    },
  ) {
    let compte = op.compte;
    if (!compte) {
      const comptes = await tx.compteTresorerie.findMany({
        orderBy: { code: 'asc' },
      });
      const id = compteDuMode(op.modePaiement, comptes);
      compte = comptes.find((c) => c.id === id) ?? null;
    }
    if (!compte) {
      throw new ErreurComptabilisation(
        `Aucune caisse ni banque ne sert le mode de paiement « ${op.modePaiement ?? 'non précisé'} » : choisissez le compte sur l’opération, ou déclarez ce mode sur un compte de trésorerie.`,
      );
    }
    return { ...this.compteCinq(compte), id: compte.id, nom: compte.nom };
  }

  private compteCinq(c: {
    nom: string;
    compteGeneralNumero: string | null;
  }): CompteLigne & { compteNumero: string } {
    if (!c.compteGeneralNumero) {
      throw new ErreurComptabilisation(
        `« ${c.nom} » n’est rattaché à aucun compte de classe 5 : faites-le dans Paramètres comptables › Rattachements.`,
      );
    }
    return { compteNumero: c.compteGeneralNumero };
  }

  /** Le journal de trésorerie d'une caisse ou d'une banque, à défaut d'un journal imposé par la règle. */
  private async journalDe(
    tx: PrismaTransaction,
    compte: { id: string; nom: string },
    code: string,
  ) {
    const journal = await tx.journalComptable.findUnique({
      where: { compteTresorerieId: compte.id },
      select: { id: true },
    });
    if (!journal) {
      const intitule = REGLES.find((r) => r.code === code)?.intitule ?? code;
      throw new ErreurComptabilisation(
        `« ${compte.nom} » n’a pas de journal : rattachez-lui un journal de trésorerie, ou choisissez un journal dans la règle « ${intitule} ».`,
      );
    }
    return journal.id;
  }

  /** La section d'une activité, si elle existe et est active (sinon, pas de section). */
  private async sectionActivite(
    tx: PrismaTransaction,
    activite: string,
  ): Promise<string | null> {
    const code = SECTION_PAR_ACTIVITE[activite];
    if (!code) return null;
    const section = await tx.sectionAnalytique.findUnique({
      where: { code },
      select: { statut: true },
    });
    return section?.statut === 'actif' ? code : null;
  }

  private async evenement(id: string) {
    const e = await this.prisma.evenementComptable.findUnique({
      where: { id },
    });
    if (!e) throw new NotFoundException('Cet événement n’existe pas.');
    return e;
  }

  /** Les numéros lisibles des opérations d'origine (OP-2026-000123, MF-2026-000004), lus en une fois. */
  private async references(evenements: EvenementComptable[]) {
    const ids = (source: string) =>
      evenements.filter((e) => e.source === source).map((e) => e.sourceId);
    const [ops, mouvements] = await Promise.all([
      this.prisma.operationFinanciere.findMany({
        where: { id: { in: ids('operation_financiere') } },
        select: { id: true, createdAt: true, numeroSeq: true },
      }),
      this.prisma.mouvementFonds.findMany({
        where: { id: { in: ids('mouvement_fonds') } },
        select: { id: true, createdAt: true, numeroSeq: true },
      }),
    ]);
    return new Map<string, string>([
      ...ops.map(
        (o) =>
          [o.id, numeroOperation('OP', o.createdAt, o.numeroSeq)] as [
            string,
            string,
          ],
      ),
      ...mouvements.map(
        (m) =>
          [m.id, numeroOperation('MF', m.createdAt, m.numeroSeq)] as [
            string,
            string,
          ],
      ),
    ]);
  }

  private source(e: EvenementComptable, references?: Map<string, string>) {
    return {
      type: e.source,
      libelle:
        e.source === 'operation_financiere'
          ? 'Opération financière'
          : 'Mouvement de fonds',
      numero: references?.get(e.sourceId) ?? null,
      lien: LIENS[e.source] ?? null,
    };
  }

  private vueEvenement(
    e: EvenementComptable,
    references?: Map<string, string>,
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
