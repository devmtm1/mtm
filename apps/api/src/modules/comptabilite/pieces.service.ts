import {
  BadRequestException,
  ConflictException,
  HttpException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { validateUploadedAsset } from '../../common/storage/asset-validation';
import { CloudinaryService } from '../../common/storage/cloudinary.service';
import {
  PrismaService,
  type PrismaTransaction,
} from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { isoJour, lireJour } from './comptabilite.regles';
import { normaliserNumero } from './comptes.regles';
import type {
  ContrePasserDto,
  CreerModeleDto,
  EnregistrerPieceDto,
  ListerPiecesDto,
} from './dto/pieces.dto';
import { ExercicesService } from './exercices.service';
import {
  LIBELLES_STATUT_PIECE,
  centimes,
  depuisDecimal,
  erreurEquilibre,
  erreurJournalDeLaPiece,
  erreurLigne,
  erreurMotif,
  lignesContrePassees,
  numeroPiece,
  totaux,
  versDecimal,
  type CompteDeLigne,
  type StatutPiece,
} from './pieces.regles';
import { normaliserCode } from './referentiels.regles';
import { ReferentielsService } from './referentiels.service';

type Utilisateur = { id: string };
type Client = PrismaTransaction | PrismaService;

/** Une ligne prête à écrire : ses montants en centimes et ses liens résolus. */
interface LignePrete {
  ordre: number;
  compteNumero: string;
  tiersId: string | null;
  sectionId: string | null;
  libelle: string;
  debit: number;
  credit: number;
  echeance: Date | null;
}

const INCLUDE_LISTE = {
  journal: { select: { id: true, code: true, intitule: true } },
  exercice: { select: { code: true } },
  contrePasseDe: {
    select: {
      id: true,
      numero: true,
      journal: { select: { code: true } },
      exercice: { select: { code: true } },
    },
  },
  contrePassePar: {
    select: {
      id: true,
      numero: true,
      journal: { select: { code: true } },
      exercice: { select: { code: true } },
    },
  },
} as const;

const INCLUDE_DETAIL = {
  ...INCLUDE_LISTE,
  journal: {
    select: {
      id: true,
      code: true,
      intitule: true,
      type: true,
      compteNumero: true,
      statut: true,
    },
  },
  periode: { select: { id: true, libelle: true, statut: true } },
  lignes: {
    orderBy: { ordre: 'asc' },
    include: {
      compte: { select: { numero: true, intitule: true } },
      tiers: { select: { id: true, code: true, intitule: true } },
      section: { select: { id: true, code: true, intitule: true } },
    },
  },
} as const satisfies Prisma.PieceComptableInclude;

type PieceListee = Prisma.PieceComptableGetPayload<{
  include: typeof INCLUDE_LISTE;
}>;
type PieceDetaillee = Prisma.PieceComptableGetPayload<{
  include: typeof INCLUDE_DETAIL;
}>;
type RefPiece = {
  id: string;
  numero: number | null;
  journal: { code: string };
  exercice: { code: string };
};

/** Une ligne de modèle de saisie, telle qu'elle est gardée en base. */
export interface LigneModele {
  compteNumero: string;
  tiersCode: string | null;
  sectionCode: string | null;
  libelle: string | null;
  sens: 'debit' | 'credit';
  /** En francs, avec deux décimales au plus, ou null si le montant change à chaque fois. */
  montant: string | null;
}

/**
 * La saisie des pièces, comme dans Sage 100 : une pièce s'écrit au brouillard, ligne à ligne, et s'y corrige ; validée,
 * elle reçoit son numéro, sans trou, dans son journal et son exercice, et ne se modifie plus. La base refuse elle-même
 * qu'on touche à une écriture validée : une erreur se corrige par une contre-passation.
 */
@Injectable()
export class PiecesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly exercices: ExercicesService,
    private readonly referentiels: ReferentielsService,
    private readonly cloudinary: CloudinaryService,
  ) {}

  // ---------------------------------------------------------------- lecture

  async lister(filtre: ListerPiecesDto) {
    const page = filtre.page ?? 1;
    const taille = filtre.taille ?? 50;
    const where: Prisma.PieceComptableWhereInput = {
      journalId: filtre.journalId,
      exerciceId: filtre.exerciceId,
      periodeId: filtre.periodeId,
    };
    const q = filtre.q?.trim();
    if (q) {
      const ou: Prisma.PieceComptableWhereInput[] = [
        { libelle: { contains: q, mode: 'insensitive' } },
        { reference: { contains: q, mode: 'insensitive' } },
        { lignes: { some: { compteNumero: { startsWith: q } } } },
        {
          lignes: {
            some: { tiers: { code: { startsWith: q.toUpperCase() } } },
          },
        },
      ];
      // « HA-2026-00012 », « 12 » : le numéro de la pièce.
      const numero = /(\d{1,6})$/.exec(q)?.[1];
      if (numero) {
        const code = /^([A-Za-z0-9]+)-/.exec(q)?.[1]?.toUpperCase();
        ou.push({
          numero: Number(numero),
          ...(code && code !== numero ? { journal: { code } } : {}),
        });
      }
      where.OR = ou;
    }
    const [pieces, total, parStatut] = await Promise.all([
      this.prisma.pieceComptable.findMany({
        where: { ...where, statut: filtre.statut },
        include: INCLUDE_LISTE,
        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
        skip: (page - 1) * taille,
        take: taille,
      }),
      this.prisma.pieceComptable.count({
        where: { ...where, statut: filtre.statut },
      }),
      this.prisma.pieceComptable.groupBy({
        by: ['statut'],
        where,
        _count: { _all: true },
      }),
    ]);
    const compte = (s: StatutPiece) =>
      parStatut.find((g) => g.statut === s)?._count._all ?? 0;
    return {
      total,
      page,
      taille,
      compteurs: {
        brouillard: compte('brouillard'),
        validee: compte('validee'),
      },
      pieces: pieces.map((p) => this.vueListe(p)),
    };
  }

  async detail(id: string) {
    const piece = await this.prisma.pieceComptable.findUnique({
      where: { id },
      include: INCLUDE_DETAIL,
    });
    if (!piece) throw new NotFoundException('Cette pièce n’existe pas.');
    const personnes = await this.personnes(
      [piece.createdById, piece.valideeParId].filter((v): v is string => !!v),
    );
    const t = totaux(
      piece.lignes.map((l) => ({
        debit: depuisDecimal(l.debit),
        credit: depuisDecimal(l.credit),
      })),
    );
    return {
      ...this.vueListe(piece),
      periode: piece.periode,
      ecart: t.ecart / 100,
      justificatifUrl: piece.justificatifKey
        ? this.cloudinary.url(
            piece.justificatifKey,
            piece.justificatifType ?? 'raw',
            false,
          )
        : null,
      justificatifNom: piece.justificatifNom,
      motifContrePassation: piece.motifContrePassation,
      creePar: personnes.get(piece.createdById ?? '') ?? null,
      creeLe: piece.createdAt.toISOString(),
      valideePar: personnes.get(piece.valideeParId ?? '') ?? null,
      valideeLe: piece.valideeLe?.toISOString() ?? null,
      lignes: piece.lignes.map((l) => ({
        id: l.id,
        ordre: l.ordre,
        compteNumero: l.compte.numero,
        compteIntitule: l.compte.intitule,
        tiers: l.tiers,
        section: l.section,
        libelle: l.libelle,
        debit: depuisDecimal(l.debit) / 100,
        credit: depuisDecimal(l.credit) / 100,
        echeance: l.echeance ? isoJour(l.echeance) : null,
      })),
    };
  }

  // ---------------------------------------------------------------- brouillard

  async creer(dto: EnregistrerPieceDto, user: Utilisateur) {
    const { journal, periode, date, lignes } = await this.preparer(dto);
    const t = totaux(lignes);
    const piece = await this.prisma.pieceComptable.create({
      data: {
        journalId: journal.id,
        exerciceId: periode.exerciceId,
        periodeId: periode.id,
        date,
        libelle: dto.libelle.trim(),
        reference: dto.reference?.trim() || null,
        totalDebit: versDecimal(t.debit),
        totalCredit: versDecimal(t.credit),
        createdById: user.id,
        lignes: { create: lignes.map((l) => this.donneesLigne(l)) },
      },
    });
    await this.tracer(user, 'comptabilite.piece.created', piece.id, {
      journal: journal.code,
      date: dto.date,
      libelle: piece.libelle,
      debit: t.debit / 100,
      credit: t.credit / 100,
    });
    return this.detail(piece.id);
  }

  async modifier(id: string, dto: EnregistrerPieceDto, user: Utilisateur) {
    const { journal, periode, date, lignes } = await this.preparer(dto);
    const t = totaux(lignes);
    await this.prisma.$transaction(async (tx) => {
      const actuelle = await this.verrouiller(tx, id);
      this.auBrouillard(actuelle.statut, 'se modifie');
      await tx.ligneEcriture.deleteMany({ where: { pieceId: id } });
      await tx.pieceComptable.update({
        where: { id },
        data: {
          journalId: journal.id,
          exerciceId: periode.exerciceId,
          periodeId: periode.id,
          date,
          libelle: dto.libelle.trim(),
          reference: dto.reference?.trim() || null,
          totalDebit: versDecimal(t.debit),
          totalCredit: versDecimal(t.credit),
          lignes: { create: lignes.map((l) => this.donneesLigne(l)) },
        },
      });
    });
    await this.tracer(user, 'comptabilite.piece.updated', id, {
      journal: journal.code,
      date: dto.date,
      lignes: lignes.length,
      debit: t.debit / 100,
      credit: t.credit / 100,
    });
    return this.detail(id);
  }

  async supprimer(id: string, user: Utilisateur) {
    const piece = await this.prisma.$transaction(async (tx) => {
      const actuelle = await this.verrouiller(tx, id);
      this.auBrouillard(actuelle.statut, 'se supprime');
      // Une pièce proposée par le moteur qu'on supprime : son événement passe en « ignoré », il ne se perd pas et
      // peut être retraité.
      await tx.evenementComptable.updateMany({
        where: { pieceId: id },
        data: {
          statut: 'ignore',
          pieceId: null,
          erreur: `La pièce proposée a été supprimée le ${new Date().toLocaleDateString('fr-FR')} : retraitez l’événement pour la proposer à nouveau.`,
        },
      });
      await tx.pieceComptable.delete({ where: { id } });
      return actuelle;
    });
    await this.retirerFichier(piece.justificatifKey, piece.justificatifType);
    await this.tracer(user, 'comptabilite.piece.deleted', id, {
      libelle: piece.libelle,
      date: isoJour(piece.date),
    });
    return { supprimee: true };
  }

  // ---------------------------------------------------------------- validation

  /**
   * Valide une pièce du brouillard : ses lignes sont recontrôlées (un compte a pu être mis en sommeil entre-temps), le
   * mois doit être ouvert, la pièce équilibrée. Le numéro est pris dans la même transaction : si quoi que ce soit
   * échoue, il n'est pas consommé, et la numérotation reste sans trou.
   */
  async valider(id: string, user: Utilisateur) {
    const numero = await this.prisma.$transaction(async (tx) => {
      const piece = await this.verrouiller(tx, id);
      this.auBrouillard(piece.statut, 'se valide');
      return this.validerDans(tx, piece.id, user.id);
    });
    await this.tracer(user, 'comptabilite.piece.validated', id, {
      numero: numero.affiche,
    });
    return this.detail(id);
  }

  /** Valide plusieurs pièces du brouillard, une à une : celles qui échouent disent pourquoi, les autres passent. */
  async validerLot(ids: string[], user: Utilisateur) {
    const validees: { id: string; numero: string }[] = [];
    const refusees: { id: string; message: string }[] = [];
    for (const id of [...new Set(ids)]) {
      try {
        const numero = await this.prisma.$transaction(async (tx) => {
          const piece = await this.verrouiller(tx, id);
          this.auBrouillard(piece.statut, 'se valide');
          return this.validerDans(tx, piece.id, user.id);
        });
        validees.push({ id, numero: numero.affiche });
        await this.tracer(user, 'comptabilite.piece.validated', id, {
          numero: numero.affiche,
          lot: true,
        });
      } catch (erreur) {
        if (!(erreur instanceof HttpException)) throw erreur;
        refusees.push({ id, message: erreur.message });
      }
    }
    return { validees, refusees };
  }

  /**
   * Une pièce proposée par le moteur de comptabilisation, au brouillard, dans la transaction du moteur. Les lignes sont
   * contrôlées comme une saisie : une erreur (compte inconnu, tiers manquant, mois clôturé) remonte avec son message.
   */
  async creerProposee(
    tx: PrismaTransaction,
    p: {
      journalId: string;
      date: Date;
      libelle: string;
      reference: string | null;
      lignes: ReadonlyArray<{
        compteNumero: string;
        tiersCode: string | null;
        sectionCode: string | null;
        libelle: string;
        debit: number;
        credit: number;
        echeance?: Date | null;
      }>;
      contrePasseDeId?: string | null;
      motifContrePassation?: string | null;
      /** Une régularisation de fin d'exercice, à extourner à la clôture ; ou la régularisation que la pièce extourne. */
      aExtourner?: boolean;
      extourneDeId?: string | null;
      /**
       * Les pièces de la clôture de l'exercice (à-nouveaux, extournes) se datent du premier jour de l'exercice suivant,
       * même si ce mois est déjà clôturé : l'exercice, lui, doit être ouvert.
       */
      horsMoisClotures?: boolean;
      /** evenement (par défaut) | reprise (les soldes d'ouverture de la bascule) | rapprochement (une ligne du relevé) |
       *  liquidation_tva (la TVA d'un mois soldée) | immobilisation (dotations, sortie d'une immobilisation). */
      origine?:
        | 'evenement'
        | 'reprise'
        | 'rapprochement'
        | 'liquidation_tva'
        | 'immobilisation'
        | 'regularisation'
        | 'a_nouveaux'
        | 'extourne'
        | 'affectation';
    },
  ): Promise<string> {
    const journal = await tx.journalComptable.findUnique({
      where: { id: p.journalId },
    });
    if (!journal) throw new BadRequestException('Ce journal n’existe pas.');
    if (journal.statut !== 'actif')
      throw new BadRequestException(
        `Le journal ${journal.code} est en sommeil.`,
      );
    const periode = p.horsMoisClotures
      ? await this.exercices.periodeExerciceOuvertPour(p.date)
      : await this.exercices.periodeOuvertePour(p.date);
    const lignes = await this.resoudre(
      tx,
      p.lignes.map((l) => ({ ...l, echeance: l.echeance ?? null })),
    );
    const erreur =
      erreurEquilibre(lignes) ??
      erreurJournalDeLaPiece(
        journal,
        lignes.map((l) => l.compteNumero),
      );
    if (erreur) throw new BadRequestException(erreur);
    const t = totaux(lignes);
    const piece = await tx.pieceComptable.create({
      data: {
        journalId: journal.id,
        exerciceId: periode.exerciceId,
        periodeId: periode.id,
        date: p.date,
        libelle: p.libelle.slice(0, 200),
        reference: p.reference?.slice(0, 100) ?? null,
        totalDebit: versDecimal(t.debit),
        totalCredit: versDecimal(t.credit),
        origine: p.origine ?? 'evenement',
        contrePasseDeId: p.contrePasseDeId ?? null,
        motifContrePassation: p.motifContrePassation ?? null,
        aExtourner: p.aExtourner ?? false,
        extourneDeId: p.extourneDeId ?? null,
        lignes: { create: lignes.map((l) => this.donneesLigne(l)) },
      },
    });
    return piece.id;
  }

  /**
   * Crée et valide une pièce dans la transaction donnée (une ligne du relevé bancaire comptabilisée depuis l'écran de
   * rapprochement) : mêmes contrôles qu'une saisie, numéro pris dans la même transaction.
   */
  async creerValidee(
    tx: PrismaTransaction,
    p: Parameters<PiecesService['creerProposee']>[1],
    valideeParId: string,
  ): Promise<{ id: string; numero: string }> {
    const id = await this.creerProposee(tx, p);
    await tx.pieceComptable.update({
      where: { id },
      data: { createdById: valideeParId },
    });
    const numero = await this.validerDans(
      tx,
      id,
      valideeParId,
      p.horsMoisClotures === true,
    );
    return { id, numero: numero.affiche };
  }

  /**
   * Contre-passe une pièce validée : une nouvelle pièce, dans le même journal, aux lignes inversées, validée aussitôt.
   * Une pièce ne se contre-passe qu'une fois, et jamais une contre-passation.
   */
  async contrePasser(id: string, dto: ContrePasserDto, user: Utilisateur) {
    const motifErreur = erreurMotif(dto.motif);
    if (motifErreur) throw new BadRequestException(motifErreur);
    const date = this.jour(dto.date);
    const periode = await this.exercices.periodeOuvertePour(date);

    const nouvelle = await this.prisma.$transaction(async (tx) => {
      const origine = await this.verrouiller(tx, id);
      if (origine.statut !== 'validee')
        throw new BadRequestException(
          'Seule une pièce validée se contre-passe : une pièce au brouillard se corrige ou se supprime.',
        );
      if (origine.contrePasseDeId)
        throw new BadRequestException(
          'Cette pièce est déjà une contre-passation : elle ne se contre-passe pas à son tour.',
        );
      const deja = await tx.pieceComptable.findUnique({
        where: { contrePasseDeId: id },
        select: { id: true },
      });
      if (deja)
        throw new ConflictException('Cette pièce est déjà contre-passée.');

      const lignes = await tx.ligneEcriture.findMany({
        where: { pieceId: id },
        orderBy: { ordre: 'asc' },
      });
      const inversees = lignesContrePassees(
        lignes.map((l) => ({
          ordre: l.ordre,
          compteNumero: l.compteNumero,
          tiersId: l.tiersId,
          sectionId: l.sectionId,
          libelle: l.libelle,
          debit: depuisDecimal(l.debit),
          credit: depuisDecimal(l.credit),
          echeance: l.echeance,
        })),
      );
      const ref = await tx.pieceComptable.findUniqueOrThrow({
        where: { id },
        select: {
          numero: true,
          journal: { select: { code: true } },
          exercice: { select: { code: true } },
        },
      });
      const t = totaux(inversees);
      const creee = await tx.pieceComptable.create({
        data: {
          journalId: origine.journalId,
          exerciceId: periode.exerciceId,
          periodeId: periode.id,
          date,
          libelle:
            `Contre-passation de ${numeroPiece(ref.journal.code, ref.exercice.code, ref.numero!)}`.slice(
              0,
              200,
            ),
          reference: origine.reference,
          totalDebit: versDecimal(t.debit),
          totalCredit: versDecimal(t.credit),
          contrePasseDeId: id,
          motifContrePassation: dto.motif.trim(),
          createdById: user.id,
          lignes: { create: inversees.map((l) => this.donneesLigne(l)) },
        },
      });
      const numero = await this.validerDans(tx, creee.id, user.id);
      return {
        id: creee.id,
        numero,
        origine: numeroPiece(ref.journal.code, ref.exercice.code, ref.numero!),
      };
    });
    await this.tracer(user, 'comptabilite.piece.reversed', id, {
      piece: nouvelle.origine,
      contrePassation: nouvelle.numero.affiche,
      motif: dto.motif.trim(),
    });
    return this.detail(nouvelle.id);
  }

  // ---------------------------------------------------------------- justificatif

  /** Au brouillard, le justificatif se remplace ; validée, la pièce reçoit celui qui manquait, sans le remplacer. */
  async joindreJustificatif(
    id: string,
    file: Express.Multer.File | undefined,
    user: Utilisateur,
  ) {
    if (!file) throw new BadRequestException('Un fichier est obligatoire.');
    const piece = await this.prisma.pieceComptable.findUnique({
      where: { id },
      select: { statut: true, justificatifKey: true, justificatifType: true },
    });
    if (!piece) throw new NotFoundException('Cette pièce n’existe pas.');
    if (piece.statut === 'validee' && piece.justificatifKey) {
      throw new BadRequestException(
        'Le justificatif d’une pièce validée ne se remplace pas.',
      );
    }
    validateUploadedAsset(file, 'document');
    const envoye = await this.cloudinary.upload(
      file,
      'comptabilite/justificatifs',
      false,
    );
    await this.prisma.pieceComptable.update({
      where: { id },
      data: {
        justificatifKey: envoye.publicId,
        justificatifType: envoye.resourceType,
        justificatifNom: file.originalname?.slice(0, 200) ?? null,
      },
    });
    await this.retirerFichier(piece.justificatifKey, piece.justificatifType);
    await this.tracer(user, 'comptabilite.piece.attachment', id, {
      fichier: file.originalname,
    });
    return this.detail(id);
  }

  // ---------------------------------------------------------------- modèles de saisie

  async modeles() {
    const modeles = await this.prisma.modeleSaisie.findMany({
      orderBy: { intitule: 'asc' },
      include: {
        journal: { select: { id: true, code: true, intitule: true } },
      },
    });
    return modeles.map((m) => ({
      id: m.id,
      intitule: m.intitule,
      journal: m.journal,
      libelle: m.libelle,
      lignes: m.lignes as unknown as LigneModele[],
    }));
  }

  async creerModele(dto: CreerModeleDto, user: Utilisateur) {
    if (dto.lignes.length < 2)
      throw new BadRequestException('Un modèle compte au moins deux lignes.');
    const lignes: LigneModele[] = dto.lignes.map((l) => {
      const montant = l.montant ? centimes(l.montant) : null;
      return {
        compteNumero: normaliserNumero(l.compteNumero),
        tiersCode: l.tiersCode?.trim().toUpperCase() || null,
        sectionCode: l.sectionCode ? normaliserCode(l.sectionCode) : null,
        libelle: l.libelle?.trim() || null,
        sens: l.sens,
        montant: montant ? versDecimal(montant) : null,
      };
    });
    const numeros = [...new Set(lignes.map((l) => l.compteNumero))];
    const connus = await this.prisma.compteGeneral.findMany({
      where: { numero: { in: numeros } },
      select: { numero: true },
    });
    const absent = numeros.find((n) => !connus.some((c) => c.numero === n));
    if (absent)
      throw new BadRequestException(
        `Le compte ${absent} n’existe pas dans le plan.`,
      );
    try {
      const modele = await this.prisma.modeleSaisie.create({
        data: {
          intitule: dto.intitule.trim(),
          journalId: dto.journalId ?? null,
          libelle: dto.libelle?.trim() || null,
          lignes: lignes as unknown as Prisma.InputJsonValue,
          createdById: user.id,
        },
      });
      await this.tracer(
        user,
        'comptabilite.modele.created',
        modele.id,
        {
          intitule: modele.intitule,
          lignes: lignes.length,
        },
        'ModeleSaisie',
      );
      return (await this.modeles()).find((m) => m.id === modele.id);
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2002'
      )
        throw new ConflictException(
          `Le modèle « ${dto.intitule.trim()} » existe déjà.`,
        );
      throw e;
    }
  }

  async supprimerModele(id: string, user: Utilisateur) {
    const modele = await this.prisma.modeleSaisie.findUnique({ where: { id } });
    if (!modele) throw new NotFoundException('Ce modèle n’existe pas.');
    await this.prisma.modeleSaisie.delete({ where: { id } });
    await this.tracer(
      user,
      'comptabilite.modele.deleted',
      id,
      {
        intitule: modele.intitule,
      },
      'ModeleSaisie',
    );
    return { supprime: true };
  }

  // ---------------------------------------------------------------- outils

  /**
   * Contrôle une saisie et résout ses liens : journal actif, date dans un mois ouvert, lignes conformes. Les lignes
   * sans compte ni montant (le bas de la grille) sont ignorées. Une pièce au brouillard peut ne pas être équilibrée :
   * c'est la validation qui l'exige.
   */
  private async preparer(dto: EnregistrerPieceDto) {
    const journal = await this.prisma.journalComptable.findUnique({
      where: { id: dto.journalId },
    });
    if (!journal) throw new BadRequestException('Ce journal n’existe pas.');
    if (journal.statut !== 'actif')
      throw new BadRequestException(
        `Le journal ${journal.code} est en sommeil.`,
      );
    const date = this.jour(dto.date);
    const periode = await this.exercices.periodeOuvertePour(date);

    const saisies = dto.lignes
      .map((l) => ({
        compteNumero: normaliserNumero(l.compteNumero ?? ''),
        tiersCode: l.tiersCode?.trim().toUpperCase() || null,
        sectionCode: l.sectionCode
          ? normaliserCode(l.sectionCode) || null
          : null,
        libelle: l.libelle?.trim() || dto.libelle.trim(),
        debit: centimes(l.debit),
        credit: centimes(l.credit),
        echeance: l.echeance ?? null,
      }))
      .filter((l) => l.compteNumero || l.debit || l.credit || l.tiersCode);
    if (saisies.length === 0)
      throw new BadRequestException('La pièce n’a aucune ligne.');

    const lignes = await this.resoudre(this.prisma, saisies);
    return { journal, periode, date, lignes };
  }

  /** Les comptes, tiers et sections des lignes, lus en une fois, puis chaque ligne contrôlée. */
  private async resoudre(
    client: Client,
    saisies: ReadonlyArray<{
      compteNumero: string;
      tiersCode: string | null;
      sectionCode: string | null;
      libelle: string;
      debit: number | null;
      credit: number | null;
      echeance: string | Date | null;
    }>,
  ): Promise<LignePrete[]> {
    const numeros = [
      ...new Set(saisies.map((l) => l.compteNumero).filter(Boolean)),
    ];
    const codesTiers = [
      ...new Set(
        saisies.map((l) => l.tiersCode).filter((c): c is string => !!c),
      ),
    ];
    const codesSections = [
      ...new Set(
        saisies.map((l) => l.sectionCode).filter((c): c is string => !!c),
      ),
    ];
    const [comptes, totaux, tiers, sections] = await Promise.all([
      client.compteGeneral.findMany({ where: { numero: { in: numeros } } }),
      numeros.length
        ? client.$queryRaw<{ numero: string }[]>`
            SELECT c."numero" FROM "compta_comptes" c
            WHERE c."numero" = ANY(${numeros}::text[])
              AND EXISTS (SELECT 1 FROM "compta_comptes" s
                          WHERE s."numero" LIKE c."numero" || '%' AND s."numero" <> c."numero")`
        : Promise.resolve([]),
      client.compteTiers.findMany({
        where: { code: { in: codesTiers } },
        select: { id: true, code: true, statut: true },
      }),
      client.sectionAnalytique.findMany({
        where: { code: { in: codesSections } },
        select: { id: true, code: true, statut: true },
      }),
    ]);
    const estTotal = new Set(totaux.map((t) => t.numero));
    const parNumero = new Map<string, CompteDeLigne>(
      comptes.map((c) => [
        c.numero,
        {
          numero: c.numero,
          classe: c.classe,
          aDesSousComptes: estTotal.has(c.numero),
          statut: c.statut,
          collectif: c.collectif,
          analytiqueObligatoire: c.analytiqueObligatoire,
        },
      ]),
    );
    const parCodeTiers = new Map(tiers.map((t) => [t.code, t]));
    const parCodeSection = new Map(sections.map((s) => [s.code, s]));

    return saisies.map((l, i) => {
      const ordre = i + 1;
      if (l.debit === null || l.credit === null)
        throw new BadRequestException(
          `Ligne ${ordre} : un montant est un nombre positif, avec deux décimales au plus.`,
        );
      const t = l.tiersCode ? (parCodeTiers.get(l.tiersCode) ?? null) : null;
      const s = l.sectionCode
        ? (parCodeSection.get(l.sectionCode) ?? null)
        : null;
      const erreur = erreurLigne({
        compteNumero: l.compteNumero,
        compte: parNumero.get(l.compteNumero) ?? null,
        tiersCode: l.tiersCode,
        tiers: t,
        sectionCode: l.sectionCode,
        section: s,
        debit: l.debit,
        credit: l.credit,
      });
      if (erreur) throw new BadRequestException(`Ligne ${ordre} : ${erreur}`);
      const echeance =
        l.echeance instanceof Date
          ? l.echeance
          : l.echeance
            ? this.jour(l.echeance)
            : null;
      return {
        ordre,
        compteNumero: l.compteNumero,
        tiersId: t?.id ?? null,
        sectionId: s?.id ?? null,
        libelle: l.libelle.slice(0, 200),
        debit: l.debit,
        credit: l.credit,
        echeance,
      };
    });
  }

  /** Valide, dans la transaction donnée, une pièce déjà verrouillée ; renvoie son numéro. */
  private async validerDans(
    tx: PrismaTransaction,
    id: string,
    valideeParId?: string,
    horsMoisClotures = false,
  ) {
    const piece = await tx.pieceComptable.findUniqueOrThrow({
      where: { id },
      include: {
        journal: true,
        exercice: { select: { code: true, statut: true } },
        lignes: {
          orderBy: { ordre: 'asc' },
          include: {
            tiers: { select: { code: true } },
            section: { select: { code: true } },
          },
        },
      },
    });
    // Le mois ne peut pas se clôturer pendant qu'on y valide une pièce (la clôture verrouille les mois en écriture).
    const [periode] = await tx.$queryRaw<{ statut: string; libelle: string }[]>`
      SELECT "statut", "libelle" FROM "compta_periodes" WHERE "id" = ${piece.periodeId} FOR SHARE`;
    if (
      piece.exercice.statut !== 'ouvert' ||
      (periode?.statut !== 'ouverte' && !horsMoisClotures)
    ) {
      throw new BadRequestException(
        `${periode?.libelle ?? 'Ce mois'} est clôturé : la pièce ne peut pas y être validée. Changez sa date.`,
      );
    }
    const lignes = await this.resoudre(
      tx,
      piece.lignes.map((l) => ({
        compteNumero: l.compteNumero,
        tiersCode: l.tiers?.code ?? null,
        sectionCode: l.section?.code ?? null,
        libelle: l.libelle,
        debit: depuisDecimal(l.debit),
        credit: depuisDecimal(l.credit),
        echeance: l.echeance,
      })),
    );
    const erreur =
      erreurEquilibre(lignes) ??
      erreurJournalDeLaPiece(
        piece.journal,
        lignes.map((l) => l.compteNumero),
      );
    if (erreur) throw new BadRequestException(erreur);

    const numero = await this.referentiels.prochainNumero(
      piece.journalId,
      piece.exerciceId,
      tx,
    );
    const t = totaux(lignes);
    await tx.pieceComptable.update({
      where: { id },
      data: {
        statut: 'validee',
        numero,
        totalDebit: versDecimal(t.debit),
        totalCredit: versDecimal(t.credit),
        valideeLe: new Date(),
        valideeParId: valideeParId ?? null,
      },
    });
    return {
      numero,
      affiche: numeroPiece(piece.journal.code, piece.exercice.code, numero),
    };
  }

  /** Verrouille la pièce pour la durée de la transaction : deux actions simultanées passent l'une après l'autre. */
  private async verrouiller(tx: PrismaTransaction, id: string) {
    await tx.$queryRaw`SELECT "id" FROM "compta_pieces" WHERE "id" = ${id} FOR UPDATE`;
    const piece = await tx.pieceComptable.findUnique({ where: { id } });
    if (!piece) throw new NotFoundException('Cette pièce n’existe pas.');
    return piece;
  }

  private auBrouillard(statut: string, action: string) {
    if (statut !== 'brouillard')
      throw new BadRequestException(
        `Une pièce validée ne ${action} plus : contre-passez-la.`,
      );
  }

  private donneesLigne(l: LignePrete) {
    return {
      ordre: l.ordre,
      compteNumero: l.compteNumero,
      tiersId: l.tiersId,
      sectionId: l.sectionId,
      libelle: l.libelle,
      debit: versDecimal(l.debit),
      credit: versDecimal(l.credit),
      echeance: l.echeance,
    };
  }

  private jour(valeur: string): Date {
    const date = lireJour(valeur);
    if (!date)
      throw new BadRequestException('Cette date n’existe pas au calendrier.');
    return date;
  }

  private ref(p: RefPiece | null) {
    if (!p) return null;
    return {
      id: p.id,
      numero:
        p.numero !== null
          ? numeroPiece(p.journal.code, p.exercice.code, p.numero)
          : null,
    };
  }

  private vueListe(p: PieceListee | PieceDetaillee) {
    return {
      id: p.id,
      numero:
        p.numero !== null
          ? numeroPiece(p.journal.code, p.exercice.code, p.numero)
          : null,
      statut: p.statut,
      libelleStatut: LIBELLES_STATUT_PIECE[p.statut as StatutPiece] ?? p.statut,
      journal: p.journal,
      exercice: p.exercice.code,
      date: isoJour(p.date),
      libelle: p.libelle,
      reference: p.reference,
      totalDebit: depuisDecimal(p.totalDebit) / 100,
      totalCredit: depuisDecimal(p.totalCredit) / 100,
      origine: p.origine,
      justificatif: Boolean(p.justificatifKey),
      contrePasseDe: this.ref(p.contrePasseDe),
      contrePassePar: this.ref(p.contrePassePar),
    };
  }

  private async retirerFichier(key: string | null, type: string | null) {
    if (!key) return;
    try {
      await this.cloudinary.destroy(key, type ?? 'raw', false);
    } catch {
      /* un fichier orphelin ne bloque jamais la comptabilité */
    }
  }

  private async tracer(
    user: Utilisateur,
    action: string,
    entityId: string,
    valeur: Record<string, unknown>,
    entityType = 'PieceComptable',
  ) {
    await this.audit.record({
      userId: user.id,
      action,
      entityType,
      entityId,
      newValue: valeur,
    });
  }

  private async personnes(ids: string[]) {
    if (ids.length === 0) return new Map<string, { id: string; nom: string }>();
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
