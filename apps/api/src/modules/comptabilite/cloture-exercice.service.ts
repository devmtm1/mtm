import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  PrismaService,
  type PrismaTransaction,
} from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import {
  comptesSansReport,
  enFrancs,
  erreurAffectation,
  erreurClotureExercice,
  erreurRegularisation,
  lignesAffectation,
  lignesANouveaux,
  lignesExtourne,
  lignesRegularisation,
  resultatExercice,
  TYPES_REGULARISATION,
  TYPES_REGULARISATION_LISTE,
  type EcritureNonLettree,
  type SoldeExercice,
  type TypeRegularisation,
} from './cloture-exercice.regles';
import { ClotureMoisService } from './cloture-mois.service';
import { isoJour, lireJour } from './comptabilite.regles';
import { PiecesService } from './pieces.service';
import { centimes, depuisDecimal, numeroPiece } from './pieces.regles';

type Utilisateur = { id: string };

type EtatControle = 'ok' | 'bloquant';

export interface ControleExercice {
  code: 'precedent' | 'mois' | 'brouillard' | 'suivant' | 'reports';
  libelle: string;
  etat: EtatControle;
  resume: string;
  lien: string | null;
}

/** Une régularisation saisie : la charge ou le produit à corriger, et son compte. */
export interface SaisieRegularisation {
  exerciceId: string;
  type: TypeRegularisation;
  journalId: string;
  compteGestion: string;
  montant: string | number;
  libelle: string;
  tiersCode?: string | null;
  sectionCode?: string | null;
}

export interface SaisieAffectation {
  journalId: string;
  date: string;
  lignes: Array<{
    compteNumero: string;
    tiersCode?: string | null;
    montant: string | number;
  }>;
}

const francs = (c: number) => c / 100;

const UN_JOUR = 86_400_000;

/**
 * La clôture de l'exercice (étape 16), comme Sage 100 : les régularisations de fin d'année (extournées au premier jour
 * de l'exercice suivant), le résultat, le verrouillage de l'exercice et les à-nouveaux de l'exercice suivant ; puis,
 * après l'assemblée, l'affectation du résultat. Tant que l'exercice n'est pas clôturé, les états de l'exercice suivant
 * reprennent des à-nouveaux provisoires, recalculés à chaque lecture (voir EtatsService).
 */
@Injectable()
export class ClotureExerciceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly pieces: PiecesService,
    private readonly clotureMois: ClotureMoisService,
  ) {}

  // ---------------------------------------------------------------- lecture

  /** L'exercice à clôturer (par défaut, le plus ancien encore ouvert) : contrôles, résultat, régularisations. */
  async situation(exerciceId?: string) {
    const exercices = await this.prisma.exerciceComptable.findMany({
      orderBy: { debut: 'asc' },
      select: { id: true, code: true, statut: true },
    });
    if (!exercices.length)
      throw new NotFoundException(
        'Aucun exercice comptable : créez-le d’abord.',
      );
    const id =
      exerciceId ??
      exercices.find((e) => e.statut === 'ouvert')?.id ??
      exercices.at(-1)!.id;
    const exercice = await this.prisma.exerciceComptable.findUnique({
      where: { id },
      include: {
        periodes: {
          orderBy: { numero: 'asc' },
          select: { libelle: true, statut: true },
        },
      },
    });
    if (!exercice) throw new NotFoundException('Cet exercice n’existe pas.');

    const voisins = await this.voisins(this.prisma, exercice);
    const soldes = await this.soldes(this.prisma, exercice.id);
    const brouillards = await this.prisma.pieceComptable.count({
      where: { exerciceId: exercice.id, statut: 'brouillard' },
    });
    const ouvert = exercice.statut === 'ouvert';
    const etat = {
      code: exercice.code,
      statut: exercice.statut,
      moisOuverts: exercice.periodes
        .filter((p) => p.statut !== 'cloturee')
        .map((p) => p.libelle),
      precedentOuvert:
        voisins.precedent?.statut === 'ouvert' ? voisins.precedent.code : null,
      suivant: voisins.suivant?.code ?? null,
      brouillards,
      sansReport: comptesSansReport(soldes),
    };
    const resultat = ouvert
      ? resultatExercice(soldes)
      : depuisDecimalSigne(exercice.resultat);
    const parClasse = (classe: number) =>
      soldes
        .filter((s) => s.classe === classe)
        .reduce((t, s) => t + s.debit - s.credit, 0);

    const pieceAN = exercice.aNouveauxPieceId
      ? await this.refPiece(exercice.aNouveauxPieceId)
      : null;
    const affectation = exercice.affectationPieceId
      ? await this.refPiece(exercice.affectationPieceId)
      : null;
    const cloturePar = exercice.clotureParId
      ? await this.prisma.user.findUnique({
          where: { id: exercice.clotureParId },
          select: { firstName: true, lastName: true },
        })
      : null;

    return {
      exercice: {
        id: exercice.id,
        code: exercice.code,
        libelle: exercice.libelle,
        debut: isoJour(exercice.debut),
        fin: isoJour(exercice.fin),
        statut: exercice.statut,
        clotureLe: exercice.clotureLe,
        cloturePar: cloturePar
          ? `${cloturePar.firstName} ${cloturePar.lastName}`.trim()
          : null,
      },
      resultat: {
        charges: francs(parClasse(6)),
        produits: francs(-parClasse(7)),
        horsActivitesOrdinaires: francs(-parClasse(8)),
        resultat: francs(resultat),
        definitif: !ouvert,
      },
      controles: ouvert ? this.controles(etat) : [],
      refus: ouvert ? erreurClotureExercice(etat) : null,
      peutCloturer: ouvert && erreurClotureExercice(etat) === null,
      regularisations: await this.regularisations(exercice.id),
      types: TYPES_REGULARISATION_LISTE.map((t) => ({
        type: t,
        ...TYPES_REGULARISATION[t],
      })),
      suivant: voisins.suivant
        ? {
            id: voisins.suivant.id,
            code: voisins.suivant.code,
            debut: isoJour(voisins.suivant.debut),
            fin: isoJour(voisins.suivant.fin),
          }
        : null,
      aNouveaux: pieceAN,
      affectation,
      peutAffecter:
        !ouvert && !affectation && resultat !== 0 && voisins.suivant !== null,
      choix: exercices,
    };
  }

  private controles(e: {
    moisOuverts: string[];
    precedentOuvert: string | null;
    suivant: string | null;
    brouillards: number;
    sansReport: string[];
  }): ControleExercice[] {
    const c = (
      code: ControleExercice['code'],
      libelle: string,
      ok: boolean,
      resumeOk: string,
      resumeKo: string,
      lien: string | null,
    ): ControleExercice => ({
      code,
      libelle,
      etat: ok ? 'ok' : 'bloquant',
      resume: ok ? resumeOk : resumeKo,
      lien: ok ? null : lien,
    });
    return [
      c(
        'precedent',
        'Exercice précédent clôturé',
        !e.precedentOuvert,
        'Les exercices précédents sont clôturés.',
        `L’exercice ${e.precedentOuvert} est encore ouvert.`,
        '/comptabilite/cloture-exercice',
      ),
      c(
        'mois',
        'Tous les mois clôturés',
        e.moisOuverts.length === 0,
        'Les douze mois sont clôturés.',
        `${e.moisOuverts.length} mois encore ouvert${e.moisOuverts.length > 1 ? 's' : ''} : ${e.moisOuverts.join(', ').toLowerCase()}.`,
        '/comptabilite/cloture-mois',
      ),
      c(
        'brouillard',
        'Rien au brouillard',
        e.brouillards === 0,
        'Toutes les pièces de l’exercice sont validées.',
        `${e.brouillards} pièce${e.brouillards > 1 ? 's' : ''} au brouillard.`,
        '/comptabilite/pieces',
      ),
      c(
        'reports',
        'Comptes de bilan reportés',
        e.sansReport.length === 0,
        'Chaque compte de bilan avec un solde passe à l’exercice suivant.',
        `${e.sansReport.join(', ')} : un solde, mais aucun report à nouveau.`,
        '/comptabilite/plan',
      ),
      c(
        'suivant',
        'Exercice suivant créé',
        e.suivant !== null,
        `Les à-nouveaux iront dans l’exercice ${e.suivant}.`,
        'L’exercice suivant n’existe pas encore : il reçoit les à-nouveaux.',
        '/comptabilite/exercices',
      ),
    ];
  }

  /** Les régularisations de l'exercice, avec leur extourne une fois l'exercice clôturé. */
  private async regularisations(exerciceId: string) {
    const pieces = await this.prisma.pieceComptable.findMany({
      where: { exerciceId, origine: 'regularisation' },
      orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
      include: {
        journal: { select: { code: true } },
        exercice: { select: { code: true } },
        extournePar: {
          select: {
            id: true,
            numero: true,
            journal: { select: { code: true } },
            exercice: { select: { code: true } },
          },
        },
      },
    });
    return pieces.map((p) => ({
      id: p.id,
      date: isoJour(p.date),
      libelle: p.libelle,
      statut: p.statut,
      numero:
        p.numero !== null
          ? numeroPiece(p.journal.code, p.exercice.code, p.numero)
          : null,
      montant: francs(depuisDecimal(p.totalDebit)),
      aExtourner: p.aExtourner,
      extourne: p.extournePar
        ? {
            id: p.extournePar.id,
            numero:
              p.extournePar.numero !== null
                ? numeroPiece(
                    p.extournePar.journal.code,
                    p.extournePar.exercice.code,
                    p.extournePar.numero,
                  )
                : null,
          }
        : null,
    }));
  }

  // ---------------------------------------------------------------- régularisations

  /** Une régularisation de fin d'exercice : une pièce au brouillard au dernier jour, à valider dans la saisie. */
  async creerRegularisation(dto: SaisieRegularisation, user: Utilisateur) {
    const modele = TYPES_REGULARISATION[dto.type];
    if (!modele)
      throw new BadRequestException('Ce type de régularisation n’existe pas.');
    const exercice = await this.prisma.exerciceComptable.findUnique({
      where: { id: dto.exerciceId },
    });
    if (!exercice) throw new NotFoundException('Cet exercice n’existe pas.');
    if (exercice.statut !== 'ouvert')
      throw new BadRequestException(`L’exercice ${exercice.code} est clôturé.`);
    const montant = centimes(dto.montant);
    const compteGestion = dto.compteGestion.trim();
    const erreur =
      montant === null
        ? 'Le montant n’est pas valable.'
        : erreurRegularisation({ type: dto.type, compteGestion, montant });
    if (erreur) throw new BadRequestException(erreur);
    const libelle = dto.libelle.trim();
    if (!libelle) throw new BadRequestException('Le libellé est obligatoire.');

    const id = await this.prisma.$transaction((tx) =>
      this.pieces.creerProposee(tx, {
        journalId: dto.journalId,
        date: exercice.fin,
        libelle: `${modele.libelle} — ${libelle}`,
        reference: `REGUL ${exercice.code}`,
        lignes: lignesRegularisation({
          type: dto.type,
          compteGestion,
          montant: montant!,
          libelle,
          tiersCode: dto.tiersCode?.trim().toUpperCase() || null,
          sectionCode: dto.sectionCode?.trim().toUpperCase() || null,
        }),
        origine: 'regularisation',
        aExtourner: modele.extourne,
      }),
    );
    await this.prisma.pieceComptable.update({
      where: { id },
      data: { createdById: user.id },
    });
    await this.audit.record({
      userId: user.id,
      action: 'comptabilite.exercice.regularisation',
      entityType: 'PieceComptable',
      entityId: id,
      newValue: {
        exercice: exercice.code,
        type: dto.type,
        compte: compteGestion,
        montant: francs(montant!),
      },
    });
    return { id };
  }

  // ---------------------------------------------------------------- clôture

  /**
   * Clôture l'exercice, en une seule transaction : les à-nouveaux de l'exercice suivant (validés, datés de son premier
   * jour), l'extourne des régularisations, le résultat arrêté et l'exercice verrouillé. Si le premier mois de l'exercice
   * suivant est déjà clôturé, ses soldes gardés sont recalculés.
   */
  async cloturer(exerciceId: string, user: Utilisateur) {
    const bilan = await this.prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM "compta_exercices" WHERE id = ${exerciceId} FOR UPDATE`;
        const exercice = await tx.exerciceComptable.findUnique({
          where: { id: exerciceId },
          include: {
            periodes: {
              orderBy: { numero: 'asc' },
              select: { libelle: true, statut: true },
            },
          },
        });
        if (!exercice)
          throw new NotFoundException('Cet exercice n’existe pas.');
        const voisins = await this.voisins(tx, exercice);
        const soldes = await this.soldes(tx, exercice.id);
        const erreur = erreurClotureExercice({
          code: exercice.code,
          statut: exercice.statut,
          moisOuverts: exercice.periodes
            .filter((p) => p.statut !== 'cloturee')
            .map((p) => p.libelle),
          precedentOuvert:
            voisins.precedent?.statut === 'ouvert'
              ? voisins.precedent.code
              : null,
          suivant: voisins.suivant?.code ?? null,
          brouillards: await tx.pieceComptable.count({
            where: { exerciceId: exercice.id, statut: 'brouillard' },
          }),
          sansReport: comptesSansReport(soldes),
        });
        if (erreur) throw new BadRequestException(erreur);
        const suivant = voisins.suivant!;
        if (suivant.statut !== 'ouvert')
          throw new BadRequestException(
            `L’exercice ${suivant.code} est clôturé : il ne peut plus recevoir les à-nouveaux.`,
          );

        const resultat = resultatExercice(soldes);
        // La reprise de la bascule a déjà ouvert l'exercice suivant avec les soldes de Sage : rien ne s'y ajoute.
        const repris =
          (await tx.pieceComptable.count({
            where: {
              exerciceId: suivant.id,
              statut: 'validee',
              origine: 'reprise',
            },
          })) > 0;
        const lignes = repris
          ? []
          : lignesANouveaux({
              soldes,
              nonLettrees: await this.nonLettrees(tx, exercice.id),
              libelle: `À-nouveaux ${exercice.code}`,
            });
        let aNouveaux: { id: string; numero: string } | null = null;
        if (lignes.length) {
          const journal = await tx.journalComptable.findFirst({
            where: { type: 'a_nouveaux', statut: 'actif' },
            orderBy: { code: 'asc' },
          });
          if (!journal)
            throw new BadRequestException(
              'Aucun journal d’à-nouveaux actif : créez-le dans les journaux.',
            );
          aNouveaux = await this.pieces.creerValidee(
            tx,
            {
              journalId: journal.id,
              date: suivant.debut,
              libelle: `À-nouveaux de l’exercice ${exercice.code}`,
              reference: `AN ${exercice.code}`,
              lignes,
              origine: 'a_nouveaux',
              horsMoisClotures: true,
            },
            user.id,
          );
        }

        const aExtourner = repris
          ? []
          : await tx.pieceComptable.findMany({
              where: {
                exerciceId: exercice.id,
                statut: 'validee',
                aExtourner: true,
                extournePar: null,
              },
              orderBy: [{ date: 'asc' }, { numero: 'asc' }],
              include: {
                lignes: {
                  orderBy: { ordre: 'asc' },
                  include: {
                    tiers: { select: { code: true } },
                    section: { select: { code: true } },
                  },
                },
              },
            });
        for (const r of aExtourner) {
          await this.pieces.creerValidee(
            tx,
            {
              journalId: r.journalId,
              date: suivant.debut,
              libelle: `Extourne — ${r.libelle}`.slice(0, 200),
              reference: r.reference,
              lignes: lignesExtourne(
                r.lignes.map((l) => ({
                  compteNumero: l.compteNumero,
                  tiersCode: l.tiers?.code ?? null,
                  sectionCode: l.section?.code ?? null,
                  libelle: l.libelle,
                  debit: depuisDecimal(l.debit),
                  credit: depuisDecimal(l.credit),
                })),
              ),
              origine: 'extourne',
              extourneDeId: r.id,
              horsMoisClotures: true,
            },
            user.id,
          );
        }

        // Le premier mois de l'exercice suivant, déjà clôturé, garde des soldes qui ignorent ces pièces.
        const premier = await tx.periodeComptable.findFirst({
          where: { exerciceId: suivant.id, debut: suivant.debut },
        });
        if (premier?.statut === 'cloturee' && premier.soldesGardesLe)
          await this.clotureMois.garderSoldes(tx, premier.id);

        await tx.exerciceComptable.update({
          where: { id: exercice.id },
          data: {
            statut: 'cloture',
            clotureLe: new Date(),
            clotureParId: user.id,
            resultat: (resultat / 100).toFixed(2),
            aNouveauxPieceId: aNouveaux?.id ?? null,
          },
        });
        return {
          code: exercice.code,
          repris,
          suivant: suivant.code,
          resultat,
          aNouveaux,
          extournes: aExtourner.length,
        };
      },
      { timeout: 60_000 },
    );
    await this.audit.record({
      userId: user.id,
      action: 'comptabilite.exercice.cloture',
      entityType: 'ExerciceComptable',
      entityId: exerciceId,
      oldValue: { statut: 'ouvert' },
      newValue: {
        statut: 'cloture',
        resultat: francs(bilan.resultat),
        aNouveaux: bilan.aNouveaux?.numero ?? null,
        extournes: bilan.extournes,
      },
    });
    return {
      resultat: francs(bilan.resultat),
      aNouveaux: bilan.aNouveaux,
      extournes: bilan.extournes,
      message: `L’exercice ${bilan.code} est clôturé : ${bilan.resultat >= 0 ? 'bénéfice' : 'perte'} de ${enFrancs(Math.abs(bilan.resultat))}, ${bilan.repris ? `les à-nouveaux de ${bilan.suivant} viennent de la reprise de la bascule` : `à-nouveaux passés dans ${bilan.suivant}`}.`,
    };
  }

  // ---------------------------------------------------------------- affectation

  /** L'affectation du résultat décidée par l'assemblée : une pièce validée dans l'exercice suivant. */
  async affecter(
    exerciceId: string,
    dto: SaisieAffectation,
    user: Utilisateur,
  ) {
    const exercice = await this.prisma.exerciceComptable.findUnique({
      where: { id: exerciceId },
    });
    if (!exercice) throw new NotFoundException('Cet exercice n’existe pas.');
    if (exercice.statut !== 'cloture')
      throw new BadRequestException(
        'Le résultat s’affecte une fois l’exercice clôturé.',
      );
    if (exercice.affectationPieceId)
      throw new BadRequestException(
        `Le résultat de ${exercice.code} est déjà affecté.`,
      );
    const resultat = depuisDecimalSigne(exercice.resultat);
    const lignes = dto.lignes.map((l) => ({
      compteNumero: l.compteNumero.trim(),
      tiersCode: l.tiersCode?.trim().toUpperCase() || null,
      montant: centimes(l.montant) ?? -1,
    }));
    const erreur = erreurAffectation(resultat, lignes);
    if (erreur) throw new BadRequestException(erreur);
    const date = lireJour(dto.date);
    if (!date) throw new BadRequestException('Cette date n’existe pas.');
    const { suivant } = await this.voisins(this.prisma, exercice);
    if (!suivant || date < suivant.debut || date > suivant.fin)
      throw new BadRequestException(
        `L’affectation se date dans l’exercice ${suivant?.code ?? 'suivant'}.`,
      );

    const piece = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "compta_exercices" WHERE id = ${exerciceId} FOR UPDATE`;
      const frais = await tx.exerciceComptable.findUnique({
        where: { id: exerciceId },
        select: { affectationPieceId: true },
      });
      if (frais?.affectationPieceId)
        throw new BadRequestException(
          `Le résultat de ${exercice.code} est déjà affecté.`,
        );
      const p = await this.pieces.creerValidee(
        tx,
        {
          journalId: dto.journalId,
          date,
          libelle: `Affectation du résultat ${exercice.code}`,
          reference: `AFF ${exercice.code}`,
          lignes: lignesAffectation(
            resultat,
            lignes,
            `Affectation du résultat ${exercice.code}`,
          ),
          origine: 'affectation',
        },
        user.id,
      );
      await tx.exerciceComptable.update({
        where: { id: exerciceId },
        data: { affectationPieceId: p.id },
      });
      return p;
    });
    await this.audit.record({
      userId: user.id,
      action: 'comptabilite.exercice.affectation',
      entityType: 'ExerciceComptable',
      entityId: exerciceId,
      newValue: {
        piece: piece.numero,
        lignes: lignes.map((l) => ({
          compte: l.compteNumero,
          montant: francs(l.montant),
        })),
      },
    });
    return { id: piece.id, numero: piece.numero };
  }

  // ---------------------------------------------------------------- outils

  /** L'exercice qui finit juste avant, et celui qui commence juste après. */
  private async voisins(
    client: PrismaService | PrismaTransaction,
    e: { debut: Date; fin: Date },
  ) {
    const [precedent, suivant] = await Promise.all([
      client.exerciceComptable.findFirst({
        where: { fin: { lt: e.debut } },
        orderBy: { fin: 'desc' },
      }),
      client.exerciceComptable.findFirst({
        where: { debut: new Date(e.fin.getTime() + UN_JOUR) },
      }),
    ]);
    return { precedent, suivant };
  }

  /** Les soldes de l'exercice, compte par compte et tiers par tiers (écritures validées). */
  private async soldes(
    client: PrismaService | PrismaTransaction,
    exerciceId: string,
  ): Promise<SoldeExercice[]> {
    const lignes = await client.$queryRaw<
      Array<{
        compteNumero: string;
        classe: number;
        report: string;
        tiersCode: string | null;
        debit: unknown;
        credit: unknown;
      }>
    >`
      SELECT l."compteNumero", c."classe", c."reportANouveau" AS "report", t."code" AS "tiersCode",
             SUM(l."debit") AS "debit", SUM(l."credit") AS "credit"
        FROM "compta_lignes" l
        JOIN "compta_pieces" p ON p."id" = l."pieceId"
        JOIN "compta_comptes" c ON c."numero" = l."compteNumero"
        LEFT JOIN "compta_tiers" t ON t."id" = l."tiersId"
       WHERE p."exerciceId" = ${exerciceId} AND p."statut" = 'validee'
       GROUP BY 1, 2, 3, 4
       ORDER BY 1, 4`;
    return lignes.map((l) => ({
      compteNumero: l.compteNumero,
      classe: Number(l.classe),
      report: l.report,
      tiersCode: l.tiersCode,
      debit: depuisDecimal(String(l.debit)),
      credit: depuisDecimal(String(l.credit)),
    }));
  }

  /** Les écritures pas (ou pas entièrement) lettrées des comptes de bilan reportés en détail. */
  private async nonLettrees(
    tx: PrismaTransaction,
    exerciceId: string,
  ): Promise<EcritureNonLettree[]> {
    const lignes = await tx.$queryRaw<
      Array<{
        compteNumero: string;
        tiersCode: string | null;
        libelle: string;
        debit: unknown;
        credit: unknown;
        echeance: Date | null;
      }>
    >`
      SELECT l."compteNumero", t."code" AS "tiersCode", l."libelle", l."debit", l."credit", l."echeance"
        FROM "compta_lignes" l
        JOIN "compta_pieces" p ON p."id" = l."pieceId"
        JOIN "compta_comptes" c ON c."numero" = l."compteNumero"
        LEFT JOIN "compta_tiers" t ON t."id" = l."tiersId"
        LEFT JOIN "compta_lignes_lettrees" ll ON ll."ligneId" = l."id"
        LEFT JOIN "compta_lettrages" le ON le."id" = ll."lettrageId"
       WHERE p."exerciceId" = ${exerciceId} AND p."statut" = 'validee'
         AND c."classe" <= 5 AND c."reportANouveau" = 'detail'
         AND (le."id" IS NULL OR NOT le."complet")
       ORDER BY l."compteNumero", t."code", p."date", p."numero", l."ordre"`;
    return lignes.map((l) => ({
      compteNumero: l.compteNumero,
      tiersCode: l.tiersCode,
      libelle: l.libelle,
      debit: depuisDecimal(String(l.debit)),
      credit: depuisDecimal(String(l.credit)),
      echeance: l.echeance,
    }));
  }

  private async refPiece(id: string) {
    const p = await this.prisma.pieceComptable.findUnique({
      where: { id },
      select: {
        id: true,
        numero: true,
        date: true,
        journal: { select: { code: true } },
        exercice: { select: { code: true } },
      },
    });
    if (!p) return null;
    return {
      id: p.id,
      date: isoJour(p.date),
      numero:
        p.numero !== null
          ? numeroPiece(p.journal.code, p.exercice.code, p.numero)
          : null,
    };
  }
}

/** Un Decimal signé lu en base (le résultat peut être une perte) → centimes. */
function depuisDecimalSigne(v: { toString(): string } | null): number {
  if (v === null) return 0;
  const texte = v.toString();
  const negatif = texte.startsWith('-');
  const c = depuisDecimal(negatif ? texte.slice(1) : texte);
  return negatif ? -c : c;
}
