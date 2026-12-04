import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { MAX_TAILLE_IMPORT } from '../terrains/import/lecture-tableur';
import { AppelsLoyerService } from './appels-loyer';
import { ComptabilisationService } from './comptabilisation.service';
import { isoJour } from './comptabilite.regles';
import { lireFichierImport } from './comptes.service';
import { deposerEvenement, type EvenementADeposer } from './evenements.depot';
import { numeroPiece, type CompteDeLigne } from './pieces.regles';
import { PiecesService } from './pieces.service';
import {
  bornesMois,
  erreurBalance,
  erreurDateBascule,
  etatMois,
  lireBalance,
  moisDeReprise,
  sansAccents,
  type ComptesMois,
  type EtatMois,
  type LigneBalance,
  type ReferentielBalance,
} from './reprise.regles';

type Utilisateur = { id: string };

/** Ce qu'il faut pour retrouver une opération de l'ERP dans les événements : sa source, son identifiant, son type. */
type Candidat = EvenementADeposer;

const francs = (centimes: number) => centimes / 100;
const nomPersonne = (p: { firstName: string; lastName: string }) =>
  `${p.firstName} ${p.lastName}`.trim();
const jourFr = (d: Date) => d.toLocaleDateString('fr-FR', { timeZone: 'UTC' });
/** Le type d'un événement sans son numéro de version : « validation-2 » → « validation ». */
const typeDeBase = (type: string) => type.replace(/-\d+$/, '');

export interface MoisReprise extends ComptesMois {
  mois: string;
  libelle: string;
  etat: EtatMois;
}

/**
 * La reprise à la date de bascule : les soldes d'ouverture lus dans la balance de Sage deviennent une pièce du journal
 * des à-nouveaux ; puis, mois par mois depuis la bascule, les opérations de l'ERP qui n'ont pas encore d'événement
 * comptable en reçoivent un, et le moteur les propose. Tout se rejoue sans doublon : la balance remplace la pièce au
 * brouillard, et un mois ne dépose que ce qui manque.
 */
@Injectable()
export class RepriseService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pieces: PiecesService,
    private readonly comptabilisation: ComptabilisationService,
    private readonly audit: AuditService,
    private readonly appels: AppelsLoyerService,
  ) {}

  // ---------------------------------------------------------------- état

  async etat() {
    const [journal, piece] = await Promise.all([
      this.journalAN(),
      this.pieceReprise(),
    ]);
    if (!piece)
      return {
        journal: journal && { code: journal.code, intitule: journal.intitule },
        bascule: null,
        piece: null,
        piecesAnterieures: 0,
        mois: [] as MoisReprise[],
      };
    const [piecesAnterieures, mois] = await Promise.all([
      this.prisma.pieceComptable.count({
        where: { date: { lt: piece.date }, origine: { not: 'reprise' } },
      }),
      this.etatsDesMois(piece.date),
    ]);
    return {
      journal: journal && { code: journal.code, intitule: journal.intitule },
      bascule: isoJour(piece.date),
      piece: {
        id: piece.id,
        statut: piece.statut,
        exerciceId: piece.exerciceId,
        journal: piece.journal.code,
        numero:
          piece.numero === null
            ? null
            : numeroPiece(
                piece.journal.code,
                piece.exercice.code,
                piece.numero,
              ),
        lignes: piece._count.lignes,
        totalDebit: Number(piece.totalDebit),
        totalCredit: Number(piece.totalCredit),
        creeeLe: piece.createdAt.toISOString(),
      },
      piecesAnterieures,
      mois,
    };
  }

  // ---------------------------------------------------------------- balance d'ouverture

  /**
   * Lit la balance d'ouverture. Sans `appliquer`, rien n'est écrit : on voit les soldes, les lignes refusées et les
   * totaux. Avec, la balance doit être sans rejet et équilibrée ; elle devient une pièce au brouillard du journal des
   * à-nouveaux, datée de la bascule, qui remplace celle d'un chargement précédent encore au brouillard.
   */
  async chargerBalance(
    fichier: { buffer: Buffer; originalname: string; size: number },
    options: { date: string; appliquer: boolean },
    user: Utilisateur,
  ) {
    if (fichier.size > MAX_TAILLE_IMPORT)
      throw new BadRequestException('Le fichier dépasse 5 Mo.');
    const erreurDate = erreurDateBascule(options.date);
    if (erreurDate) throw new BadRequestException(erreurDate);
    const date = new Date(`${options.date}T00:00:00.000Z`);

    const [lignes, referentiel] = await Promise.all([
      lireFichierImport(fichier),
      this.referentiel(),
    ]);
    const lecture = lireBalance(lignes, referentiel);
    const erreur = erreurBalance(lecture);
    const apercu = {
      lignesLues: lecture.lignesLues,
      longueurFixe: lecture.longueurFixe,
      rejets: lecture.rejets,
      lignes: lecture.lignes.map((l) => ({
        ...l,
        debit: francs(l.debit),
        credit: francs(l.credit),
      })),
      totaux: {
        debit: francs(lecture.totaux.debit),
        credit: francs(lecture.totaux.credit),
        ecart: francs(lecture.totaux.ecart),
      },
      erreur,
    };
    if (!options.appliquer) return { ...apercu, applique: false };
    if (erreur) throw new BadRequestException(erreur);

    const journal = await this.journalAN();
    if (!journal)
      throw new BadRequestException(
        'Créez d’abord un journal d’à-nouveaux (type « À-nouveaux »), dans Paramètres comptables › Journaux.',
      );
    const { pieceId, remplacee } = await this.prisma.$transaction(
      async (tx) => {
        // Deux chargements simultanés passent l'un après l'autre.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('compta_reprise'))`;
        const precedente = await tx.pieceComptable.findFirst({
          where: { origine: 'reprise', contrePassePar: null },
          orderBy: { createdAt: 'desc' },
          select: { id: true, statut: true, date: true },
        });
        if (precedente?.statut === 'validee')
          throw new ConflictException(
            `Les soldes d’ouverture au ${jourFr(precedente.date)} sont déjà validés. Pour les reprendre, contre-passez d’abord leur pièce dans la saisie.`,
          );
        if (precedente)
          await tx.pieceComptable.delete({ where: { id: precedente.id } });
        const id = await this.pieces.creerProposee(tx, {
          journalId: journal.id,
          date,
          libelle: `Soldes d’ouverture au ${jourFr(date)} — reprise de la balance`,
          reference: fichier.originalname.slice(0, 100),
          lignes: lecture.lignes.map((l: LigneBalance) => ({
            ...l,
            libelle: 'Solde d’ouverture',
          })),
          origine: 'reprise',
        });
        return { pieceId: id, remplacee: !!precedente };
      },
      { timeout: 120_000 },
    );
    await this.audit.record({
      userId: user.id,
      action: 'comptabilite.reprise.balance',
      entityType: 'PieceComptable',
      entityId: pieceId,
      newValue: {
        date: options.date,
        fichier: fichier.originalname,
        lignes: lecture.lignes.length,
        debit: apercu.totaux.debit,
        credit: apercu.totaux.credit,
        remplacee,
      },
    });
    return { ...apercu, applique: true, pieceId, remplacee };
  }

  // ---------------------------------------------------------------- reprise d'un mois

  /**
   * Reprend un mois : chaque opération de l'ERP du mois qui n'a pas d'événement comptable en reçoit un, puis le moteur
   * propose les pièces. Les soldes d'ouverture doivent être validés, et le mois précédent complet : la reprise avance
   * dans l'ordre, et chaque mois se contrôle avant le suivant. Rejouer un mois ne dépose que ce qui manque encore.
   */
  async reprendreMois(mois: string, user: Utilisateur) {
    const piece = await this.pieceReprise();
    if (!piece)
      throw new BadRequestException(
        'Chargez d’abord la balance d’ouverture à la date de bascule.',
      );
    if (piece.statut !== 'validee')
      throw new BadRequestException(
        'Validez d’abord la pièce des soldes d’ouverture : la reprise des mois part de soldes contrôlés.',
      );
    const liste = moisDeReprise(piece.date, new Date());
    const index = liste.indexOf(mois);
    if (index < 0)
      throw new BadRequestException(
        `Ce mois n’est pas à reprendre : la reprise va de ${libelleMois(liste[0])} à ${libelleMois(liste[liste.length - 1])}.`,
      );
    if (index > 0) {
      const precedent = await this.comptesMois(liste[index - 1]);
      if (etatMois(precedent) !== 'complet')
        throw new BadRequestException(
          `Terminez d’abord ${libelleMois(liste[index - 1])} : chaque opération comptabilisée, et chaque pièce validée ou écartée.`,
        );
    }

    const manquants = await this.manquants(mois);
    await this.prisma.$transaction(
      async (tx) => {
        for (const e of manquants) await deposerEvenement(tx, e);
      },
      { timeout: 120_000 },
    );
    // Les événements du mois, dans l'ordre du moteur : une annulation passe après sa version.
    const { debut, fin } = bornesMois(mois);
    const aTraiter = await this.prisma.evenementComptable.findMany({
      where: { statut: 'a_traiter', date: { gte: debut, lt: fin } },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
    let comptabilises = 0;
    let echecs = 0;
    for (const { id } of aTraiter) {
      const r = await this.comptabilisation.traiterUn(id);
      if (r === 'comptabilise') comptabilises++;
      if (r === 'erreur') echecs++;
    }
    await this.audit.record({
      userId: user.id,
      action: 'comptabilite.reprise.mois',
      entityType: 'PieceComptable',
      entityId: piece.id,
      newValue: {
        mois,
        deposes: manquants.length,
        comptabilises,
        echecs,
      },
    });
    const etat = await this.comptesMois(mois);
    return {
      mois,
      libelle: libelleMois(mois),
      deposes: manquants.length,
      comptabilises,
      echecs,
      ...etat,
      etat: etatMois(etat),
    };
  }

  // ---------------------------------------------------------------- outils

  private journalAN() {
    return this.prisma.journalComptable.findFirst({
      where: { type: 'a_nouveaux', statut: 'actif' },
      orderBy: { code: 'asc' },
    });
  }

  /** La pièce des soldes d'ouverture en vigueur : la dernière chargée, sauf si elle a été contre-passée. */
  private pieceReprise() {
    return this.prisma.pieceComptable.findFirst({
      where: { origine: 'reprise', contrePassePar: null },
      orderBy: { createdAt: 'desc' },
      include: {
        journal: { select: { code: true } },
        exercice: { select: { code: true } },
        _count: { select: { lignes: true } },
      },
    });
  }

  private async etatsDesMois(bascule: Date): Promise<MoisReprise[]> {
    const resultat: MoisReprise[] = [];
    for (const mois of moisDeReprise(bascule, new Date())) {
      const c = await this.comptesMois(mois);
      resultat.push({
        mois,
        libelle: libelleMois(mois),
        ...c,
        etat: etatMois(c),
      });
    }
    return resultat;
  }

  private async comptesMois(mois: string): Promise<ComptesMois> {
    const { debut, fin } = bornesMois(mois);
    const dates = { gte: debut, lt: fin };
    const [manquants, aTraiter, erreurs, brouillard] = await Promise.all([
      this.manquants(mois).then((m) => m.length),
      this.prisma.evenementComptable.count({
        where: { statut: 'a_traiter', date: dates },
      }),
      this.prisma.evenementComptable.count({
        where: { statut: 'erreur', date: dates },
      }),
      this.prisma.pieceComptable.count({
        where: { statut: 'brouillard', origine: 'evenement', date: dates },
      }),
    ]);
    return { manquants, aTraiter, erreurs, brouillard };
  }

  /** Les opérations du mois, dans leur état d'aujourd'hui, qui n'ont pas encore d'événement comptable. */
  private async manquants(mois: string): Promise<Candidat[]> {
    const candidats = await this.candidats(mois);
    if (candidats.length === 0) return [];
    const deposes = await this.prisma.evenementComptable.findMany({
      where: {
        sourceId: { in: [...new Set(candidats.map((c) => c.sourceId))] },
      },
      select: { source: true, sourceId: true, type: true },
    });
    const connus = new Set(
      deposes.map((d) => `${d.source}:${d.sourceId}:${typeDeBase(d.type)}`),
    );
    return candidats.filter(
      (c) => !connus.has(`${c.source}:${c.sourceId}:${c.type}`),
    );
  }

  /**
   * Les opérations de l'ERP du mois qui donnent une pièce, avec le type, la date, le libellé et le montant que leur
   * service dépose aujourd'hui : une opération reprise ne se distingue pas d'une opération du jour.
   */
  private async candidats(mois: string): Promise<Candidat[]> {
    const { debut, fin } = bornesMois(mois);
    const dates = { gte: debut, lt: fin };
    const p = this.prisma;
    const [
      operations,
      mouvements,
      loyers,
      sejours,
      cautionsBail,
      cautionsVersees,
      cautionsRendues,
      reversementsLoyers,
      paiementsVente,
      reversementsVente,
      factures,
      reglementsMission,
      depenses,
      paiementsChantier,
    ] = await Promise.all([
      p.operationFinanciere.findMany({
        where: { statut: 'validee', date: dates },
        select: { id: true, date: true, libelle: true, montant: true },
      }),
      p.mouvementFonds.findMany({
        where: { statut: 'confirme', date: dates },
        select: { id: true, date: true, motif: true, montant: true },
      }),
      p.paiementLoyer.findMany({
        where: { statut: 'valide', datePaiement: dates },
        select: {
          id: true,
          datePaiement: true,
          montant: true,
          bailLocatif: { select: { referenceInterne: true } },
        },
      }),
      p.paiementSejour.findMany({
        where: { datePaiement: dates },
        select: {
          id: true,
          datePaiement: true,
          montant: true,
          type: true,
          sejour: { select: { referenceInterne: true } },
        },
      }),
      p.mouvementCaution.findMany({
        where: { date: dates },
        select: { id: true, date: true, type: true, montant: true },
      }),
      p.sejourLocatif.findMany({
        where: {
          cautionVerseeLe: dates,
          cautionStatut: { not: 'non_versee' },
          cautionMontant: { gt: 0 },
        },
        select: {
          id: true,
          referenceInterne: true,
          cautionVerseeLe: true,
          cautionMontant: true,
        },
      }),
      p.sejourLocatif.findMany({
        where: { cautionRestitueeLe: dates, cautionMontant: { gt: 0 } },
        select: {
          id: true,
          referenceInterne: true,
          cautionRestitueeLe: true,
          cautionMontant: true,
        },
      }),
      p.reversementLoyer.findMany({
        where: { statut: 'paye', datePaiement: dates },
        select: {
          id: true,
          datePaiement: true,
          montant: true,
          proprietaire: { select: { firstName: true, lastName: true } },
        },
      }),
      p.paiement.findMany({
        where: { statut: 'valide', datePaiement: dates },
        select: { id: true, datePaiement: true, mode: true, montant: true },
      }),
      p.reversementProprietaire.findMany({
        where: { statut: 'paye', datePaiement: dates },
        select: {
          id: true,
          datePaiement: true,
          montant: true,
          proprietaire: { select: { firstName: true, lastName: true } },
        },
      }),
      p.missionVerification.findMany({
        where: { factureEmiseLe: dates, montantDevis: { gt: 0 } },
        select: {
          id: true,
          factureEmiseLe: true,
          factureReference: true,
          montantDevis: true,
        },
      }),
      p.paiementMission.findMany({
        where: { datePaiement: dates },
        select: {
          id: true,
          datePaiement: true,
          mode: true,
          montantEnvoye: true,
        },
      }),
      p.depenseChantier.findMany({
        where: { statut: 'valide', date: dates },
        select: { id: true, date: true, libelle: true, montant: true },
      }),
      p.paiementChantier.findMany({
        where: { statut: 'valide', date: dates },
        select: { id: true, date: true, mode: true, montant: true },
      }),
    ]);

    const c: Candidat[] = [];
    // Les loyers appelés du mois, si l'appel des loyers est réglé.
    c.push(...(await this.appels.aDeposer({ debut, fin })).versions);
    for (const o of operations)
      c.push({
        source: 'operation_financiere',
        sourceId: o.id,
        type: 'validation',
        date: o.date,
        libelle: o.libelle,
        montant: o.montant,
      });
    for (const m of mouvements)
      c.push({
        source: 'mouvement_fonds',
        sourceId: m.id,
        type: 'confirmation',
        date: m.date,
        libelle: m.motif,
        montant: m.montant,
      });
    for (const l of loyers)
      c.push({
        source: 'paiement_loyer',
        sourceId: l.id,
        type: 'validation',
        date: l.datePaiement,
        libelle: `Loyer — bail ${l.bailLocatif.referenceInterne}`,
        montant: l.montant,
      });
    for (const s of sejours)
      c.push({
        source: 'paiement_sejour',
        sourceId: s.id,
        type: 'encaissement',
        date: s.datePaiement,
        libelle: `Séjour ${s.sejour.referenceInterne} — ${s.type}`,
        montant: s.montant,
      });
    for (const m of cautionsBail)
      c.push({
        source: 'caution_bail',
        sourceId: m.id,
        type: m.type,
        date: m.date,
        libelle: `Caution (${m.type})`,
        montant: m.montant,
      });
    for (const s of cautionsVersees)
      c.push({
        source: 'caution_sejour',
        sourceId: s.id,
        type: 'versement',
        date: s.cautionVerseeLe!,
        libelle: `Caution du séjour ${s.referenceInterne}`,
        montant: s.cautionMontant!,
      });
    for (const s of cautionsRendues)
      c.push({
        source: 'caution_sejour',
        sourceId: s.id,
        type: 'restitution',
        date: s.cautionRestitueeLe!,
        libelle: `Restitution de la caution du séjour ${s.referenceInterne}`,
        montant: s.cautionMontant!,
      });
    for (const r of reversementsLoyers)
      c.push({
        source: 'reversement_loyer',
        sourceId: r.id,
        type: 'paiement',
        date: r.datePaiement!,
        libelle: `Reversement de loyers — ${nomPersonne(r.proprietaire)}`,
        montant: r.montant,
      });
    for (const v of paiementsVente)
      c.push({
        source: 'paiement_vente',
        sourceId: v.id,
        type: 'validation',
        date: v.datePaiement,
        libelle: `Paiement d’un acheteur (${v.mode})`,
        montant: v.montant,
      });
    for (const r of reversementsVente)
      c.push({
        source: 'reversement_vente',
        sourceId: r.id,
        type: 'paiement',
        date: r.datePaiement!,
        libelle: `Reversement de vente — ${nomPersonne(r.proprietaire) || '—'}`,
        montant: r.montant,
      });
    for (const f of factures)
      c.push({
        source: 'facture_mission',
        sourceId: f.id,
        type: 'emission',
        date: f.factureEmiseLe!,
        libelle: `Facture ${f.factureReference ?? ''}`.trim(),
        montant: f.montantDevis!,
      });
    for (const r of reglementsMission)
      c.push({
        source: 'paiement_mission',
        sourceId: r.id,
        type: 'encaissement',
        date: r.datePaiement,
        libelle: `Règlement de mission (${r.mode})`,
        montant: r.montantEnvoye,
      });
    for (const d of depenses)
      c.push({
        source: 'depense_chantier',
        sourceId: d.id,
        type: 'validation',
        date: d.date,
        libelle: `Dépense de chantier : ${d.libelle}`,
        montant: d.montant,
      });
    for (const r of paiementsChantier)
      c.push({
        source: 'paiement_chantier',
        sourceId: r.id,
        type: 'validation',
        date: r.date,
        libelle: `Paiement de chantier (${r.mode})`,
        montant: r.montant,
      });
    return c;
  }

  /** Le plan, le plan tiers et les sections, pour contrôler la balance ligne à ligne. */
  private async referentiel(): Promise<ReferentielBalance> {
    const [comptes, tiers, sections] = await Promise.all([
      this.prisma.compteGeneral.findMany({
        select: {
          numero: true,
          classe: true,
          statut: true,
          collectif: true,
          analytiqueObligatoire: true,
        },
      }),
      this.prisma.compteTiers.findMany({
        select: { code: true, statut: true, intitule: true },
      }),
      this.prisma.sectionAnalytique.findMany({
        select: { code: true, statut: true },
      }),
    ]);
    // Un compte qui a des sous-comptes est un compte de total : il ne reçoit pas d'écriture.
    const numeros = new Set(comptes.map((c) => c.numero));
    const totaux = new Set<string>();
    for (const n of numeros)
      for (let i = 1; i < n.length; i++)
        if (numeros.has(n.slice(0, i))) totaux.add(n.slice(0, i));
    const parNom = new Map<string, string[]>();
    for (const t of tiers) {
      const cle = sansAccents(t.intitule);
      parNom.set(cle, [...(parNom.get(cle) ?? []), t.code]);
    }
    return {
      comptes: new Map<string, CompteDeLigne>(
        comptes.map((c) => [
          c.numero,
          { ...c, aDesSousComptes: totaux.has(c.numero) },
        ]),
      ),
      tiers: new Map(tiers.map((t) => [t.code, t])),
      tiersParNom: parNom,
      sections: new Map(sections.map((s) => [s.code, s])),
    };
  }
}

const MOIS = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
];

/** « 2026-12 » → « décembre 2026 ». */
function libelleMois(mois: string): string {
  const [a, m] = mois.split('-').map(Number);
  return `${MOIS[m - 1]} ${a}`;
}
