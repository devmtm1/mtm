import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  PrismaService,
  type PrismaTransaction,
} from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import {
  codeExercice,
  erreurBornesExercice,
  erreurCloturePeriode,
  erreurReouverturePeriode,
  genererPeriodes,
  isoJour,
  libelleExercice,
  lireJour,
  nombreDeMois,
  propositionExercice,
} from './comptabilite.regles';

type Utilisateur = { id: string };

type Personne = { id: string; nom: string };

/** Clé du verrou qui sérialise les créations d'exercice (deux créations simultanées ne peuvent pas se chevaucher). */
const VERROU_EXERCICES = 73_012_026;

/**
 * Exercices comptables et périodes mensuelles. Un exercice se crée avec ses mois, tous ouverts ; les mois se clôturent
 * dans l'ordre, une fois terminés ; seul le dernier mois clôturé se rouvre, avec un motif consigné.
 */
@Injectable()
export class ExercicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async lister() {
    const exercices = await this.prisma.exerciceComptable.findMany({
      orderBy: { debut: 'desc' },
      include: { periodes: { select: { statut: true } } },
    });
    return exercices.map((e) => ({
      id: e.id,
      code: e.code,
      libelle: e.libelle,
      debut: isoJour(e.debut),
      fin: isoJour(e.fin),
      statut: e.statut,
      nombreMois: e.periodes.length,
      moisClotures: e.periodes.filter((p) => p.statut === 'cloturee').length,
    }));
  }

  async detail(id: string) {
    const exercice = await this.prisma.exerciceComptable.findUnique({
      where: { id },
      include: { periodes: { orderBy: { numero: 'asc' } } },
    });
    if (!exercice) throw new NotFoundException('Exercice introuvable');

    const ids = [
      exercice.createdById,
      exercice.clotureParId,
      ...exercice.periodes.map((p) => p.clotureeParId),
    ].filter((v): v is string => Boolean(v));
    const personnes = await this.personnes(ids);
    const etats = exercice.periodes.map((p) => ({
      numero: p.numero,
      statut: p.statut,
      fin: p.fin,
    }));

    return {
      id: exercice.id,
      code: exercice.code,
      libelle: exercice.libelle,
      debut: isoJour(exercice.debut),
      fin: isoJour(exercice.fin),
      statut: exercice.statut,
      creePar: personnes.get(exercice.createdById ?? '') ?? null,
      creeLe: exercice.createdAt.toISOString(),
      periodes: exercice.periodes.map((p) => ({
        id: p.id,
        numero: p.numero,
        libelle: p.libelle,
        debut: isoJour(p.debut),
        fin: isoJour(p.fin),
        statut: p.statut,
        clotureeLe: p.clotureeLe?.toISOString() ?? null,
        clotureePar: personnes.get(p.clotureeParId ?? '') ?? null,
        motifReouverture: p.motifReouverture,
        peutEtreCloturee:
          erreurCloturePeriode(etats, p.numero, exercice.statut) === null,
        peutEtreRouverte:
          erreurReouverturePeriode(etats, p.numero, exercice.statut) === null,
      })),
    };
  }

  /** Les dates à proposer pour le prochain exercice. */
  async proposition() {
    const dernier = await this.prisma.exerciceComptable.findFirst({
      orderBy: { fin: 'desc' },
      select: { fin: true },
    });
    const { debut, fin } = propositionExercice(dernier?.fin ?? null);
    return {
      debut: isoJour(debut),
      fin: isoJour(fin),
      code: codeExercice(debut, fin),
    };
  }

  async creer(dto: { debut: string; fin: string }, user: Utilisateur) {
    const debut = lireJour(dto.debut);
    const fin = lireJour(dto.fin);
    if (!debut || !fin) {
      throw new BadRequestException('Ces dates n’existent pas au calendrier.');
    }
    const erreur = erreurBornesExercice(debut, fin);
    if (erreur) throw new BadRequestException(erreur);

    const code = codeExercice(debut, fin);
    const cree = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${VERROU_EXERCICES})`;
      const chevauche = await tx.exerciceComptable.findFirst({
        where: { debut: { lte: fin }, fin: { gte: debut } },
        select: { code: true },
      });
      if (chevauche) {
        throw new ConflictException(
          `Ces dates recouvrent l’exercice ${chevauche.code} : deux exercices ne peuvent pas se chevaucher.`,
        );
      }
      if (await tx.exerciceComptable.findUnique({ where: { code } })) {
        throw new ConflictException(`L’exercice ${code} existe déjà.`);
      }
      return tx.exerciceComptable.create({
        data: {
          code,
          libelle: libelleExercice(debut, fin),
          debut,
          fin,
          createdById: user.id,
          periodes: { create: genererPeriodes(debut, fin) },
        },
      });
    });

    await this.audit.record({
      userId: user.id,
      action: 'comptabilite.exercice.created',
      entityType: 'ExerciceComptable',
      entityId: cree.id,
      newValue: {
        code,
        debut: dto.debut,
        fin: dto.fin,
        mois: nombreDeMois(debut, fin),
      },
    });
    return this.detail(cree.id);
  }

  /**
   * Ferme un mois. `pendant` s'exécute dans la même transaction, une fois les vérifications faites : la clôture du mois
   * y garde les soldes du mois.
   */
  async cloturerPeriode(
    id: string,
    user: Utilisateur,
    pendant?: (tx: PrismaTransaction) => Promise<unknown>,
  ) {
    const exerciceId = await this.prisma.$transaction(async (tx) => {
      const periode = await this.periodeVerrouillee(tx, id);
      const exercice = await tx.exerciceComptable.findUniqueOrThrow({
        where: { id: periode.exerciceId },
        include: {
          periodes: { select: { numero: true, statut: true, fin: true } },
        },
      });
      const erreur = erreurCloturePeriode(
        exercice.periodes,
        periode.numero,
        exercice.statut,
      );
      if (erreur) throw new BadRequestException(erreur);
      // Une pièce restée au brouillard dans un mois clôturé ne pourrait plus jamais être validée.
      const auBrouillard = await tx.pieceComptable.count({
        where: { periodeId: id, statut: 'brouillard' },
      });
      if (auBrouillard > 0) {
        throw new BadRequestException(
          `${periode.libelle} a encore ${auBrouillard === 1 ? 'une pièce' : `${auBrouillard} pièces`} au brouillard : validez-les ou supprimez-les d’abord.`,
        );
      }
      if (pendant) await pendant(tx);
      await tx.periodeComptable.update({
        where: { id },
        data: {
          statut: 'cloturee',
          clotureeLe: new Date(),
          clotureeParId: user.id,
        },
      });
      return exercice.id;
    });
    await this.audit.record({
      userId: user.id,
      action: 'comptabilite.periode.closed',
      entityType: 'PeriodeComptable',
      entityId: id,
      newValue: { statut: 'cloturee' },
    });
    return this.detail(exerciceId);
  }

  async rouvrirPeriode(id: string, motif: string, user: Utilisateur) {
    const exerciceId = await this.prisma.$transaction(async (tx) => {
      const periode = await this.periodeVerrouillee(tx, id);
      const exercice = await tx.exerciceComptable.findUniqueOrThrow({
        where: { id: periode.exerciceId },
        include: {
          periodes: { select: { numero: true, statut: true, fin: true } },
        },
      });
      const erreur = erreurReouverturePeriode(
        exercice.periodes,
        periode.numero,
        exercice.statut,
      );
      if (erreur) throw new BadRequestException(erreur);
      // Le mois accepte de nouveau des écritures : ses soldes gardés ne valent plus.
      await tx.soldeMensuel.deleteMany({ where: { periodeId: id } });
      await tx.periodeComptable.update({
        where: { id },
        data: {
          statut: 'ouverte',
          clotureeLe: null,
          clotureeParId: null,
          motifReouverture: motif.trim(),
          soldesGardesLe: null,
        },
      });
      return exercice.id;
    });
    await this.audit.record({
      userId: user.id,
      action: 'comptabilite.periode.reopened',
      entityType: 'PeriodeComptable',
      entityId: id,
      oldValue: { statut: 'cloturee' },
      newValue: { statut: 'ouverte', motif: motif.trim() },
    });
    return this.detail(exerciceId);
  }

  /**
   * La période ouverte où tombe cette date, ou une erreur claire. Sert aux étapes suivantes : aucune écriture n'est
   * passée hors d'un exercice, ni dans un mois clôturé.
   */
  async periodeOuvertePour(date: Date) {
    const jourSeul = new Date(
      Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
    );
    const periode = await this.prisma.periodeComptable.findFirst({
      where: { debut: { lte: jourSeul }, fin: { gte: jourSeul } },
      include: { exercice: { select: { statut: true, code: true } } },
    });
    if (!periode) {
      throw new BadRequestException(
        `Aucun exercice comptable ne couvre le ${jourSeul.toLocaleDateString('fr-FR', { timeZone: 'UTC' })} : créez-le d’abord.`,
      );
    }
    if (periode.exercice.statut !== 'ouvert' || periode.statut !== 'ouverte') {
      throw new BadRequestException(
        `${periode.libelle} est clôturé : aucune écriture ne peut y être passée.`,
      );
    }
    return periode;
  }

  /**
   * Le mois d'une pièce de la clôture de l'exercice (à-nouveaux, extournes) : il peut être clôturé, mais son exercice
   * doit être ouvert. Ses soldes gardés sont recalculés ensuite par la clôture.
   */
  async periodeExerciceOuvertPour(date: Date) {
    const jourSeul = new Date(
      Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
    );
    const periode = await this.prisma.periodeComptable.findFirst({
      where: { debut: { lte: jourSeul }, fin: { gte: jourSeul } },
      include: { exercice: { select: { statut: true, code: true } } },
    });
    if (!periode || periode.exercice.statut !== 'ouvert') {
      throw new BadRequestException(
        `Aucun exercice ouvert ne couvre le ${jourSeul.toLocaleDateString('fr-FR', { timeZone: 'UTC' })}.`,
      );
    }
    return periode;
  }

  // ------------------------------------------------------------------ outils

  private async periodeVerrouillee(
    tx: Parameters<Parameters<PrismaService['$transaction']>[0]>[0],
    id: string,
  ) {
    // Verrouille la ligne : deux clôtures simultanées du même exercice passent l'une après l'autre.
    await tx.$queryRaw`SELECT id FROM "compta_periodes" WHERE "exerciceId" = (SELECT "exerciceId" FROM "compta_periodes" WHERE id = ${id}) FOR UPDATE`;
    const periode = await tx.periodeComptable.findUnique({ where: { id } });
    if (!periode) throw new NotFoundException('Mois introuvable');
    return periode;
  }

  private async personnes(ids: string[]): Promise<Map<string, Personne>> {
    if (ids.length === 0) return new Map();
    const users = await this.prisma.user.findMany({
      where: { id: { in: [...new Set(ids)] } },
      select: { id: true, firstName: true, lastName: true },
    });
    return new Map(
      users.map((u) => [
        u.id,
        {
          id: u.id,
          nom: [u.firstName, u.lastName].filter(Boolean).join(' ').trim(),
        },
      ]),
    );
  }
}
