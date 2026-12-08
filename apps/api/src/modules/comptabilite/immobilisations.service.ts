import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  PrismaService,
  type PrismaTransaction,
} from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CompanyProfileService } from '../company/company-profile.service';
import { aujourdhui, isoJour, lireJour } from './comptabilite.regles';
import { normaliserNumero } from './comptes.regles';
import {
  renderEtatImmobilisations,
  renderTableauAmortissement,
} from './etats-pdf';
import type { PeriodeEtat } from './etats.service';
import {
  codeImmobilisation,
  compteAmortissementPropose,
  comptesProposes,
  cumulAu,
  erreurImmobilisation,
  finDuMois,
  lignesDotation,
  lignesSortie,
  moisDe,
  planAmortissement,
  planParAnnee,
  type LigneEcritureImmo,
} from './immobilisations.regles';
import { depuisDecimal, numeroPiece } from './pieces.regles';
import { PiecesService } from './pieces.service';
import { moisAvant, moisEnLettres } from './tva.regles';

type Utilisateur = { id: string };
type Client = PrismaTransaction | PrismaService;

const francs = (centimes: number) => centimes / 100;
const decimal = (centimes: number) => (centimes / 100).toFixed(2);
const centimes = (francs: number) => Math.round(francs * 100);
const ORIGINE = 'immobilisation';

export interface SaisieImmobilisation {
  designation: string;
  compteNumero: string;
  compteAmortissementNumero?: string | null;
  compteDotationNumero?: string | null;
  sectionCode?: string | null;
  materielId?: string | null;
  parentId?: string | null;
  dateAcquisition: string;
  dateMiseEnService: string;
  valeurOrigine: number;
  valeurResiduelle?: number;
  dureeMois?: number | null;
  comptabiliseDepuis?: string;
  fournisseur?: string | null;
  reference?: string | null;
  notes?: string | null;
}

const SELECTION = {
  id: true,
  numero: true,
  designation: true,
  compteNumero: true,
  compteAmortissementNumero: true,
  compteDotationNumero: true,
  section: { select: { id: true, code: true, intitule: true } },
  materiel: {
    select: { id: true, numero: true, designation: true, statut: true },
  },
  parent: { select: { id: true, numero: true, designation: true } },
  dateAcquisition: true,
  dateMiseEnService: true,
  valeurOrigine: true,
  valeurResiduelle: true,
  dureeMois: true,
  comptabiliseDepuis: true,
  fournisseur: true,
  reference: true,
  notes: true,
  statut: true,
  dateSortie: true,
  prixCession: true,
  motifSortie: true,
  pieceSortie: {
    select: {
      id: true,
      numero: true,
      journal: { select: { code: true } },
      exercice: { select: { code: true } },
      contrePassePar: { select: { id: true } },
    },
  },
  dotations: {
    select: {
      mois: true,
      montant: true,
      piece: {
        select: {
          id: true,
          numero: true,
          journal: { select: { code: true } },
          exercice: { select: { code: true } },
          contrePassePar: { select: { id: true } },
        },
      },
    },
    orderBy: { mois: 'asc' },
  },
  _count: { select: { composants: true } },
} satisfies Prisma.ImmobilisationSelect;

type ImmoLue = Prisma.ImmobilisationGetPayload<{ select: typeof SELECTION }>;

/**
 * Les immobilisations et leurs amortissements. Chaque fiche porte son plan linéaire ; les dotations se passent par mois
 * dans une pièce d'opérations diverses, et chaque mois passé est noté, pour ne jamais le passer deux fois. La sortie
 * (cession, mise au rebut) complète les dotations jusqu'au mois de sortie puis solde la fiche.
 */
@Injectable()
export class ImmobilisationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly pieces: PiecesService,
    private readonly societe: CompanyProfileService,
  ) {}

  // ---------------------------------------------------------------- lecture

  /** Le registre à une date : valeurs, amortissements passés, valeur nette, mois en retard. */
  async liste(auSaisi?: string) {
    const au = this.jour(auSaisi ?? isoJour(aujourdhui()));
    const immos = await this.prisma.immobilisation.findMany({
      select: SELECTION,
      orderBy: { numero: 'asc' },
    });
    const lignes = immos.map((i) => this.resume(i, au));
    const totaux = lignes.reduce(
      (t, l) =>
        l.statut === 'en_service'
          ? {
              valeurOrigine: t.valeurOrigine + l.valeurOrigine,
              amortissements: t.amortissements + l.amortissements,
              vnc: t.vnc + l.vnc,
            }
          : t,
      { valeurOrigine: 0, amortissements: 0, vnc: 0 },
    );
    return {
      au,
      immobilisations: lignes,
      totaux,
      journaux: await this.journauxOd(),
    };
  }

  /** Une fiche : son plan mois par mois (avec ce qui est passé), par année, ses composants et sa sortie. */
  async detail(id: string) {
    const i = await this.lire(this.prisma, id);
    const plan = this.plan(i);
    const actives = this.dotationsActives(i);
    const passees = new Map(actives.map((d) => [d.mois, d]));
    const depuis = moisDe(isoJour(i.comptabiliseDepuis));
    const composants = await this.prisma.immobilisation.findMany({
      where: { parentId: id },
      select: SELECTION,
      orderBy: { numero: 'asc' },
    });
    return {
      ...this.resume(i, isoJour(aujourdhui())),
      plan: plan.map((l) => {
        const d = passees.get(l.mois);
        return {
          mois: l.mois,
          dotation: francs(l.dotation),
          cumul: francs(l.cumul),
          vnc: francs(l.vnc),
          /** avant : déjà dans les comptes à la reprise ; passee : avec sa pièce ; a_passer. */
          etat: l.mois < depuis ? 'avant' : d ? 'passee' : 'a_passer',
          piece: d ? d.piece : null,
        };
      }),
      parAnnee: planParAnnee(plan).map((a) => ({
        ...a,
        dotation: francs(a.dotation),
        cumul: francs(a.cumul),
        vnc: francs(a.vnc),
      })),
      composants: composants.map((c) => this.resume(c, isoJour(aujourdhui()))),
      journaux: await this.journauxOd(),
      propositions: await this.propositions(i.compteNumero),
    };
  }

  /** Les comptes proposés pour un compte d'immobilisation, d'après le plan SYSCOHADA (s'ils sont au plan). */
  async propositions(compteSaisi: string) {
    const numero = normaliserNumero(compteSaisi);
    const p = comptesProposes(numero);
    const candidats = await this.prisma.compteGeneral.findMany({
      where: {
        OR: [
          { numero: { startsWith: '28' } },
          {
            numero: {
              in: [
                p.dotation,
                p.valeurSortie,
                p.produitCession,
                p.creanceCession,
              ],
            },
          },
        ],
      },
      select: { numero: true, intitule: true, statut: true },
    });
    const parNumero = new Map(candidats.map((c) => [c.numero, c]));
    const amortissement = compteAmortissementPropose(numero, (n) =>
      parNumero.has(n),
    );
    const trouver = (n: string | null) =>
      n ? (parNumero.get(n) ?? null) : null;
    return {
      amortissement: trouver(amortissement),
      dotation: trouver(p.dotation),
      valeurSortie: trouver(p.valeurSortie),
      produitCession: trouver(p.produitCession),
      creanceCession: trouver(p.creanceCession),
    };
  }

  /** Les objets du patrimoine matériel pas encore immobilisés ni sortis, pour en faire une fiche. */
  async materielsLibres(recherche?: string) {
    const q = recherche?.trim();
    const numero = q && /^\D*(\d+)$/.exec(q)?.[1];
    const materiels = await this.prisma.materiel.findMany({
      where: {
        immobilisation: null,
        statut: { not: 'sorti' },
        ...(q
          ? {
              OR: [
                { designation: { contains: q, mode: 'insensitive' } },
                ...(numero ? [{ numero: Number(numero) }] : []),
              ],
            }
          : {}),
      },
      select: {
        id: true,
        numero: true,
        designation: true,
        categorie: true,
        dateAchat: true,
        prixAchat: true,
        fournisseur: true,
      },
      orderBy: { numero: 'asc' },
      take: 20,
    });
    return materiels.map((m) => ({
      ...m,
      dateAchat: m.dateAchat ? isoJour(m.dateAchat) : null,
      prixAchat: m.prixAchat === null ? null : Number(m.prixAchat),
    }));
  }

  // ---------------------------------------------------------------- fiches

  async creer(dto: SaisieImmobilisation, user: Utilisateur) {
    const donnees = await this.verifier(dto, null);
    const creee = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('immobilisations:numero'))`;
      const dernier = await tx.immobilisation.aggregate({
        _max: { numero: true },
      });
      return tx.immobilisation.create({
        data: {
          ...donnees,
          numero: (dernier._max.numero ?? 0) + 1,
          createdById: user.id,
        },
        select: { id: true, numero: true },
      });
    });
    await this.tracer(user, 'comptabilite.immobilisation.created', creee.id, {
      numero: codeImmobilisation(creee.numero),
      designation: dto.designation,
      valeurOrigine: dto.valeurOrigine,
    });
    return this.detail(creee.id);
  }

  /**
   * Corrige une fiche. Tant qu'aucune dotation n'est passée, tout se corrige ; ensuite, seuls la désignation, la
   * section, le fournisseur, la référence et les notes : le plan ne bouge plus sous des écritures validées.
   */
  async modifier(id: string, dto: SaisieImmobilisation, user: Utilisateur) {
    const i = await this.lire(this.prisma, id);
    const donnees = await this.verifier(dto, id);
    const verrouillee =
      this.dotationsActives(i).length > 0 ||
      this.statutEffectif(i) !== 'en_service';
    if (verrouillee) {
      const avant = this.valeursFigees(i);
      const apres = {
        compteNumero: donnees.compteNumero,
        compteAmortissementNumero: donnees.compteAmortissementNumero,
        compteDotationNumero: donnees.compteDotationNumero,
        dateMiseEnService: isoJour(donnees.dateMiseEnService),
        valeurOrigine: Number(donnees.valeurOrigine),
        valeurResiduelle: Number(donnees.valeurResiduelle),
        dureeMois: donnees.dureeMois,
        comptabiliseDepuis: isoJour(donnees.comptabiliseDepuis),
      };
      if (JSON.stringify(avant) !== JSON.stringify(apres))
        throw new ConflictException(
          'Des dotations sont déjà passées (ou la fiche est sortie) : les comptes, la valeur, la durée et les dates ne se modifient plus. Contre-passez d’abord les pièces de dotation.',
        );
    }
    await this.prisma.immobilisation.update({
      where: { id },
      data: donnees,
    });
    await this.tracer(user, 'comptabilite.immobilisation.updated', id, {
      numero: codeImmobilisation(i.numero),
      designation: dto.designation,
    });
    return this.detail(id);
  }

  /** Supprime une fiche saisie par erreur : seulement sans dotation, sans sortie et sans composant. */
  async supprimer(id: string, user: Utilisateur) {
    const i = await this.lire(this.prisma, id);
    if (i.dotations.length > 0 || i.pieceSortie || i._count.composants > 0)
      throw new ConflictException(
        'Cette fiche a des dotations, une sortie ou des composants : elle ne se supprime pas.',
      );
    await this.prisma.immobilisation.delete({ where: { id } });
    await this.tracer(user, 'comptabilite.immobilisation.deleted', id, {
      numero: codeImmobilisation(i.numero),
      designation: i.designation,
    });
    return { supprimee: true };
  }

  // ---------------------------------------------------------------- dotations

  /** Ce que « passer les dotations jusqu'à ce mois » écrirait : par fiche, les mois manquants et leur montant. */
  async previsionDotations(jusqua: string) {
    const exercice = await this.exerciceDuMois(this.prisma, jusqua);
    const immos = await this.prisma.immobilisation.findMany({
      select: SELECTION,
      orderBy: { numero: 'asc' },
    });
    const lignes = immos
      .map((i) => this.aPasser(i, jusqua, exercice?.debut ?? null))
      .filter((l) => l.mois.length > 0 || l.avantExercice.length > 0);
    return {
      jusqua,
      libelleMois: moisEnLettres(jusqua),
      exercice: exercice?.code ?? null,
      lignes: lignes.map((l) => ({
        id: l.immo.id,
        numero: codeImmobilisation(l.immo.numero),
        designation: l.immo.designation,
        mois: l.mois,
        montant: francs(l.montant),
        avantExercice: l.avantExercice,
      })),
      total: francs(lignes.reduce((t, l) => t + l.montant, 0)),
      bloquees: lignes.filter((l) => l.avantExercice.length > 0).length,
    };
  }

  /**
   * Passe les dotations de toutes les fiches en service jusqu'à la fin du mois : une pièce validée, au dernier jour du
   * mois, avec pour chaque fiche ses mois manquants de l'exercice. Les mois d'un exercice antérieur se passent d'abord.
   */
  async passerDotations(
    dto: { jusqua: string; journalId: string },
    user: Utilisateur,
  ) {
    await this.journal(dto.journalId);
    const resultat = await this.prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('immobilisations:dotations'))`;
        const exercice = await this.exerciceDuMois(tx, dto.jusqua);
        if (!exercice)
          throw new BadRequestException(
            `Aucun exercice comptable ne couvre ${moisEnLettres(dto.jusqua)} : créez-le d’abord.`,
          );
        const immos = await tx.immobilisation.findMany({
          select: SELECTION,
          orderBy: { numero: 'asc' },
        });
        const lots = immos
          .map((i) => this.aPasser(i, dto.jusqua, exercice.debut))
          .filter((l) => l.mois.length > 0 || l.avantExercice.length > 0);
        const bloquee = lots.find((l) => l.avantExercice.length > 0);
        if (bloquee)
          throw new BadRequestException(
            `${codeImmobilisation(bloquee.immo.numero)} a des dotations d’un exercice antérieur à passer (${moisEnLettres(bloquee.avantExercice[0])}…) : passez d’abord celles de ${moisEnLettres(bloquee.avantExercice.at(-1)!)}.`,
          );
        if (lots.length === 0)
          throw new BadRequestException(
            `Toutes les dotations sont passées jusqu’à ${moisEnLettres(dto.jusqua)}.`,
          );
        const lignes = lots.flatMap((l) =>
          lignesDotation({
            montant: l.montant,
            compteDotation: l.immo.compteDotationNumero!,
            compteAmortissement: l.immo.compteAmortissementNumero!,
            section: l.immo.section?.code ?? null,
            libelle: this.libelleDotation(l.immo, l.mois),
          }),
        );
        const piece = await this.pieces.creerValidee(
          tx,
          {
            journalId: dto.journalId,
            date: lireJour(finDuMois(dto.jusqua))!,
            libelle: `Dotations aux amortissements — ${moisEnLettres(dto.jusqua)}`,
            reference: `AMORT ${dto.jusqua}`,
            lignes: this.versPiece(lignes),
            origine: ORIGINE,
          },
          user.id,
        );
        for (const l of lots) await this.noterDotations(tx, l, piece.id);
        return {
          piece,
          fiches: lots.length,
          total: lots.reduce((t, l) => t + l.montant, 0),
        };
      },
      { timeout: 30_000 },
    );
    await this.tracer(
      user,
      'comptabilite.immobilisation.dotations',
      dto.jusqua,
      {
        piece: resultat.piece.numero,
        fiches: resultat.fiches,
        total: francs(resultat.total),
      },
    );
    return {
      pieceId: resultat.piece.id,
      numero: resultat.piece.numero,
      fiches: resultat.fiches,
      total: francs(resultat.total),
    };
  }

  // ---------------------------------------------------------------- sortie

  /**
   * Sort une immobilisation (cession ou mise au rebut) : une pièce validée qui passe d'abord les dotations manquantes
   * jusqu'au mois de la sortie (compté entier), puis solde la valeur d'origine et les amortissements sur la valeur
   * nette des cessions (81), avec le prix en produit (82) pour une cession.
   */
  async sortir(
    id: string,
    dto: {
      type: 'cession' | 'rebut';
      date: string;
      prix?: number;
      compteContrepartie?: string | null;
      journalId: string;
      motif: string;
    },
    user: Utilisateur,
  ) {
    const date = this.jour(dto.date);
    const motif = dto.motif.trim();
    if (!motif) throw new BadRequestException('Dites pourquoi le bien sort.');
    const prix = dto.type === 'cession' ? centimes(dto.prix ?? 0) : 0;
    await this.journal(dto.journalId);

    const resultat = await this.prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('immobilisations:dotations'))`;
        const i = await this.lire(tx, id);
        if (this.statutEffectif(i) !== 'en_service')
          throw new ConflictException('Cette immobilisation est déjà sortie.');
        const enService = await tx.immobilisation.findMany({
          where: { parentId: id },
          select: SELECTION,
        });
        if (enService.some((c) => this.statutEffectif(c) === 'en_service'))
          throw new BadRequestException(
            'Ses composants sont encore en service : sortez-les d’abord.',
          );
        if (date < isoJour(i.dateAcquisition))
          throw new BadRequestException(
            'La sortie ne peut pas précéder l’acquisition.',
          );
        const mois = moisDe(date);
        const exercice = await this.exerciceDuMois(tx, mois);
        const lot = this.aPasser(i, mois, exercice?.debut ?? null);
        if (lot.avantExercice.length > 0)
          throw new BadRequestException(
            `Des dotations d’un exercice antérieur restent à passer (${moisEnLettres(lot.avantExercice[0])}…) : passez-les d’abord.`,
          );
        const p = await this.propositions(i.compteNumero);
        if (!p.valeurSortie || !p.produitCession)
          throw new BadRequestException(
            'Les comptes de sortie (81x, 82x) manquent au plan comptable.',
          );
        const contrepartie = prix
          ? normaliserNumero(
              dto.compteContrepartie?.trim() || p.creanceCession?.numero || '',
            ) || null
          : null;
        if (prix && !contrepartie)
          throw new BadRequestException(
            'Choisissez le compte qui reçoit le prix (créance sur cession ou trésorerie).',
          );
        const cumul = this.cumulAnterieur(i) + this.cumulActif(i) + lot.montant;
        const libelle = `${dto.type === 'cession' ? 'Cession' : 'Mise au rebut'} ${codeImmobilisation(i.numero)} ${i.designation}`;
        let lignes: LigneEcritureImmo[];
        try {
          lignes = [
            ...lignesDotation({
              montant: lot.montant,
              compteDotation: i.compteDotationNumero ?? '',
              compteAmortissement: i.compteAmortissementNumero ?? '',
              section: i.section?.code ?? null,
              libelle: this.libelleDotation(i, lot.mois),
            }),
            ...lignesSortie({
              valeurOrigine: centimes(Number(i.valeurOrigine)),
              cumulAmorti: cumul,
              prix,
              compteImmobilisation: i.compteNumero,
              compteAmortissement: i.compteAmortissementNumero,
              compteValeurSortie: p.valeurSortie.numero,
              compteProduit: p.produitCession.numero,
              compteContrepartie: contrepartie,
              libelle: libelle.slice(0, 200),
            }),
          ];
        } catch (e) {
          throw new BadRequestException((e as Error).message);
        }
        const piece = await this.pieces.creerValidee(
          tx,
          {
            journalId: dto.journalId,
            date: lireJour(date)!,
            libelle: libelle.slice(0, 200),
            reference: codeImmobilisation(i.numero),
            lignes: this.versPiece(lignes),
            origine: ORIGINE,
          },
          user.id,
        );
        await this.noterDotations(tx, lot, piece.id);
        await tx.immobilisation.update({
          where: { id },
          data: {
            statut: dto.type === 'cession' ? 'cedee' : 'rebut',
            dateSortie: lireJour(date)!,
            prixCession: dto.type === 'cession' ? decimal(prix) : null,
            motifSortie: motif.slice(0, 500),
            pieceSortieId: piece.id,
          },
        });
        return { piece, i, cumul };
      },
      { timeout: 30_000 },
    );
    const { i, piece, cumul } = resultat;
    await this.tracer(user, 'comptabilite.immobilisation.sortie', id, {
      numero: codeImmobilisation(i.numero),
      type: dto.type,
      piece: piece.numero,
      prix: francs(prix),
      vnc: francs(centimes(Number(i.valeurOrigine)) - cumul),
    });
    return {
      pieceId: piece.id,
      numero: piece.numero,
      vnc: francs(centimes(Number(i.valeurOrigine)) - cumul),
      // Le patrimoine matériel garde sa propre sortie, que la Direction fait de son côté.
      materielASortir:
        i.materiel && i.materiel.statut !== 'sorti' ? i.materiel.numero : null,
    };
  }

  // ---------------------------------------------------------------- éditions

  async pdfTableau(id: string, user: Utilisateur) {
    const d = await this.detail(id);
    const contenu = renderTableauAmortissement(
      d,
      await this.periode(d.dateMiseEnService, isoJour(aujourdhui())),
      await this.societe.getSociete(),
    );
    await this.tracer(user, 'comptabilite.immobilisation.exported', id, {
      edition: 'tableau',
    });
    return {
      nom: `amortissement-${d.code}.pdf`,
      type: 'application/pdf',
      contenu,
    };
  }

  async pdfEtat(au: string | undefined, user: Utilisateur) {
    const l = await this.liste(au);
    const contenu = renderEtatImmobilisations(
      l,
      await this.periode(`${l.au.slice(0, 4)}-01-01`, l.au),
      await this.societe.getSociete(),
    );
    await this.tracer(user, 'comptabilite.immobilisation.exported', l.au, {
      edition: 'etat',
    });
    return {
      nom: `immobilisations-${l.au}.pdf`,
      type: 'application/pdf',
      contenu,
    };
  }

  // ---------------------------------------------------------------- calculs

  private plan(i: ImmoLue) {
    return planAmortissement({
      valeurOrigine: centimes(Number(i.valeurOrigine)),
      valeurResiduelle: centimes(Number(i.valeurResiduelle)),
      dureeMois: i.dureeMois,
      debut: moisDe(isoJour(i.dateMiseEnService)),
    });
  }

  private statutEffectif(i: Pick<ImmoLue, 'statut' | 'pieceSortie'>) {
    // Une sortie dont la pièce a été contre-passée est annulée : le bien est de nouveau en service.
    return i.pieceSortie?.contrePassePar ? 'en_service' : i.statut;
  }

  /** Les dotations passées dont la pièce n'a pas été contre-passée. */
  private dotationsActives(i: ImmoLue) {
    return i.dotations
      .filter((d) => !d.piece.contrePassePar)
      .map((d) => ({
        mois: moisDe(isoJour(d.mois)),
        montant: depuisDecimal(d.montant),
        piece: { id: d.piece.id, numero: this.numero(d.piece) },
      }));
  }

  private cumulActif(i: ImmoLue) {
    return this.dotationsActives(i).reduce((t, d) => t + d.montant, 0);
  }

  /** Les amortissements des mois d'avant le suivi ici : déjà dans les comptes à la reprise. */
  private cumulAnterieur(i: ImmoLue) {
    return cumulAu(
      this.plan(i),
      moisAvant(moisDe(isoJour(i.comptabiliseDepuis))),
    );
  }

  /**
   * Les mois à passer pour une fiche jusqu'à un mois : ceux du plan, depuis le début du suivi, pas encore passés. Ceux
   * d'avant l'exercice du mois visé sont mis à part (à passer d'abord dans leur exercice).
   */
  private aPasser(i: ImmoLue, jusqua: string, debutExercice: Date | null) {
    const vide = {
      immo: i,
      mois: [] as string[],
      montant: 0,
      avantExercice: [] as string[],
      dotations: [] as Array<{ mois: string; montant: number }>,
    };
    if (this.statutEffectif(i) !== 'en_service' || !i.dureeMois) return vide;
    const depuis = moisDe(isoJour(i.comptabiliseDepuis));
    const passees = new Set(this.dotationsActives(i).map((d) => d.mois));
    const premier = debutExercice ? moisDe(isoJour(debutExercice)) : null;
    const dus = this.plan(i).filter(
      (l) => l.mois >= depuis && l.mois <= jusqua && !passees.has(l.mois),
    );
    const avant = premier ? dus.filter((l) => l.mois < premier) : [];
    const dans = premier ? dus.filter((l) => l.mois >= premier) : dus;
    return {
      immo: i,
      mois: dans.map((l) => l.mois),
      montant: dans.reduce((t, l) => t + l.dotation, 0),
      avantExercice: avant.map((l) => l.mois),
      dotations: dans.map((l) => ({ mois: l.mois, montant: l.dotation })),
    };
  }

  /** Note les mois passés ; ceux d'une pièce contre-passée laissent la place. */
  private async noterDotations(
    tx: PrismaTransaction,
    lot: ReturnType<ImmobilisationsService['aPasser']>,
    pieceId: string,
  ) {
    if (lot.dotations.length === 0) return;
    const mois = lot.dotations.map((d) => lireJour(`${d.mois}-01`)!);
    await tx.dotationAmortissement.deleteMany({
      where: {
        immobilisationId: lot.immo.id,
        mois: { in: mois },
        piece: { contrePassePar: { isNot: null } },
      },
    });
    await tx.dotationAmortissement.createMany({
      data: lot.dotations.map((d) => ({
        immobilisationId: lot.immo.id,
        mois: lireJour(`${d.mois}-01`)!,
        montant: decimal(d.montant),
        pieceId,
      })),
    });
  }

  /** Une fiche telle qu'on la montre dans le registre, à une date. */
  private resume(i: ImmoLue, au: string) {
    const plan = this.plan(i);
    const statut = this.statutEffectif(i);
    const origine = centimes(Number(i.valeurOrigine));
    const passe = this.cumulAnterieur(i) + this.cumulActif(i);
    const mois = moisDe(au);
    const theorique = cumulAu(plan, mois);
    const depuis = moisDe(isoJour(i.comptabiliseDepuis));
    const passees = new Set(this.dotationsActives(i).map((d) => d.mois));
    // Un mois n'est en retard qu'une fois fini : le 5 décembre, la dotation de décembre n'est pas encore due.
    const dernierFini = au === finDuMois(mois) ? mois : moisAvant(mois);
    const enRetard =
      statut === 'en_service'
        ? plan.filter(
            (l) =>
              l.mois >= depuis && l.mois <= dernierFini && !passees.has(l.mois),
          ).length
        : 0;
    const sortie = i.pieceSortie && !i.pieceSortie.contrePassePar;
    return {
      id: i.id,
      numero: i.numero,
      code: codeImmobilisation(i.numero),
      designation: i.designation,
      compteNumero: i.compteNumero,
      compteAmortissementNumero: i.compteAmortissementNumero,
      compteDotationNumero: i.compteDotationNumero,
      section: i.section,
      materiel: i.materiel,
      parent: i.parent
        ? { ...i.parent, code: codeImmobilisation(i.parent.numero) }
        : null,
      dateAcquisition: isoJour(i.dateAcquisition),
      dateMiseEnService: isoJour(i.dateMiseEnService),
      comptabiliseDepuis: depuis,
      valeurOrigine: francs(origine),
      valeurResiduelle: Number(i.valeurResiduelle),
      dureeMois: i.dureeMois,
      dotationMensuelle: plan.length ? francs(plan[0].dotation) : 0,
      finPlan: plan.at(-1)?.mois ?? null,
      fournisseur: i.fournisseur,
      reference: i.reference,
      notes: i.notes,
      statut,
      /** Les amortissements dans les comptes : la reprise et les dotations passées ici. */
      amortissements: francs(sortie ? 0 : passe),
      amortissementsPlan: francs(theorique),
      vnc: francs(sortie ? 0 : origine - passe),
      moisEnRetard: enRetard,
      verrouillee:
        this.dotationsActives(i).length > 0 || statut !== 'en_service',
      composants: i._count.composants,
      sortie: sortie
        ? {
            date: isoJour(i.dateSortie!),
            prix: i.prixCession === null ? null : Number(i.prixCession),
            motif: i.motifSortie,
            piece: {
              id: i.pieceSortie!.id,
              numero: this.numero(i.pieceSortie!),
            },
          }
        : null,
    };
  }

  private libelleDotation(i: ImmoLue, mois: string[]) {
    const periode =
      mois.length === 0
        ? ''
        : mois.length === 1
          ? moisEnLettres(mois[0])
          : `${moisEnLettres(mois[0])} à ${moisEnLettres(mois.at(-1)!)}`;
    return `Dotation ${codeImmobilisation(i.numero)} ${i.designation} — ${periode}`.slice(
      0,
      200,
    );
  }

  private versPiece(lignes: LigneEcritureImmo[]) {
    return lignes.map((l) => ({
      compteNumero: l.compteNumero,
      tiersCode: null,
      sectionCode: l.section ?? null,
      libelle: l.libelle,
      debit: l.debit,
      credit: l.credit,
    }));
  }

  // ---------------------------------------------------------------- outils

  /** Vérifie une saisie et la prépare pour la base. */
  private async verifier(dto: SaisieImmobilisation, id: string | null) {
    const designation = dto.designation.trim();
    if (!designation)
      throw new BadRequestException('La désignation est obligatoire.');
    const compteNumero = normaliserNumero(dto.compteNumero);
    const amortissable = dto.dureeMois !== null && dto.dureeMois !== undefined;
    const compteAmortissementNumero = amortissable
      ? normaliserNumero(dto.compteAmortissementNumero ?? '') || null
      : null;
    const compteDotationNumero = amortissable
      ? normaliserNumero(dto.compteDotationNumero ?? '') || null
      : null;
    const dateAcquisition = this.jour(dto.dateAcquisition);
    const dateMiseEnService = this.jour(dto.dateMiseEnService);
    const comptabiliseDepuis =
      dto.comptabiliseDepuis ?? moisDe(dateMiseEnService);
    const valeurOrigine = centimes(dto.valeurOrigine);
    const valeurResiduelle = centimes(dto.valeurResiduelle ?? 0);
    const erreur = erreurImmobilisation({
      compteNumero,
      compteAmortissementNumero,
      compteDotationNumero,
      valeurOrigine,
      valeurResiduelle,
      dureeMois: amortissable ? dto.dureeMois! : null,
      dateAcquisition,
      dateMiseEnService,
      comptabiliseDepuis,
    });
    if (erreur) throw new BadRequestException(erreur);

    const numeros = [
      compteNumero,
      compteAmortissementNumero,
      compteDotationNumero,
    ].filter((n): n is string => !!n);
    const comptes = await this.prisma.compteGeneral.findMany({
      where: { numero: { in: numeros } },
      select: { numero: true, statut: true },
    });
    for (const n of numeros) {
      const c = comptes.find((x) => x.numero === n);
      if (!c)
        throw new BadRequestException(`Le compte ${n} n’existe pas au plan.`);
      if (c.statut !== 'actif')
        throw new BadRequestException(`Le compte ${n} est en sommeil.`);
    }

    let sectionId: string | null = null;
    const sectionCode = dto.sectionCode?.trim().toUpperCase();
    if (sectionCode) {
      const s = await this.prisma.sectionAnalytique.findUnique({
        where: { code: sectionCode },
        select: { id: true, statut: true },
      });
      if (!s || s.statut !== 'actif')
        throw new BadRequestException(
          `La section ${sectionCode} n’existe pas ou est en sommeil.`,
        );
      sectionId = s.id;
    }
    if (dto.materielId) {
      const m = await this.prisma.materiel.findUnique({
        where: { id: dto.materielId },
        select: { immobilisation: { select: { id: true } } },
      });
      if (!m)
        throw new BadRequestException('Cet objet du patrimoine n’existe pas.');
      if (m.immobilisation && m.immobilisation.id !== id)
        throw new ConflictException(
          'Cet objet du patrimoine a déjà sa fiche d’immobilisation.',
        );
    }
    if (dto.parentId) {
      if (dto.parentId === id)
        throw new BadRequestException(
          'Une immobilisation n’est pas son propre composant.',
        );
      const parent = await this.prisma.immobilisation.findUnique({
        where: { id: dto.parentId },
        select: { parentId: true },
      });
      if (!parent)
        throw new BadRequestException(
          'L’immobilisation principale n’existe pas.',
        );
      if (parent.parentId)
        throw new BadRequestException(
          'Un composant ne porte pas lui-même de composants.',
        );
    }
    return {
      designation: designation.slice(0, 200),
      compteNumero,
      compteAmortissementNumero,
      compteDotationNumero,
      sectionId,
      materielId: dto.materielId ?? null,
      parentId: dto.parentId ?? null,
      dateAcquisition: lireJour(dateAcquisition)!,
      dateMiseEnService: lireJour(dateMiseEnService)!,
      valeurOrigine: decimal(valeurOrigine),
      valeurResiduelle: decimal(valeurResiduelle),
      dureeMois: amortissable ? dto.dureeMois! : null,
      comptabiliseDepuis: lireJour(`${comptabiliseDepuis}-01`)!,
      fournisseur: dto.fournisseur?.trim() || null,
      reference: dto.reference?.trim() || null,
      notes: dto.notes?.trim() || null,
    };
  }

  private valeursFigees(i: ImmoLue) {
    return {
      compteNumero: i.compteNumero,
      compteAmortissementNumero: i.compteAmortissementNumero,
      compteDotationNumero: i.compteDotationNumero,
      dateMiseEnService: isoJour(i.dateMiseEnService),
      valeurOrigine: Number(i.valeurOrigine),
      valeurResiduelle: Number(i.valeurResiduelle),
      dureeMois: i.dureeMois,
      comptabiliseDepuis: isoJour(i.comptabiliseDepuis),
    };
  }

  private async lire(client: Client, id: string): Promise<ImmoLue> {
    const i = await client.immobilisation.findUnique({
      where: { id },
      select: SELECTION,
    });
    if (!i) throw new NotFoundException('Cette immobilisation n’existe pas.');
    return i;
  }

  private async exerciceDuMois(client: Client, mois: string) {
    const fin = lireJour(finDuMois(mois))!;
    return client.exerciceComptable.findFirst({
      where: { debut: { lte: fin }, fin: { gte: fin } },
      select: { code: true, debut: true },
    });
  }

  private async journal(id: string) {
    const j = await this.prisma.journalComptable.findUnique({
      where: { id },
      select: { type: true, statut: true },
    });
    if (!j || j.type !== 'operations_diverses')
      throw new BadRequestException(
        'Les amortissements se passent dans un journal d’opérations diverses.',
      );
  }

  private async journauxOd() {
    const journaux = await this.prisma.journalComptable.findMany({
      where: { type: 'operations_diverses', statut: 'actif' },
      select: { id: true, code: true, intitule: true },
      orderBy: { code: 'asc' },
    });
    // Le journal OD d'abord : c'est celui qu'on propose.
    return [
      ...journaux.filter((j) => j.code === 'OD'),
      ...journaux.filter((j) => j.code !== 'OD'),
    ];
  }

  private async periode(du: string, au: string): Promise<PeriodeEtat> {
    const exercice = await this.prisma.exerciceComptable.findFirst({
      where: { debut: { lte: lireJour(au)! }, fin: { gte: lireJour(au)! } },
      select: { id: true, code: true, libelle: true, debut: true, fin: true },
    });
    return {
      exercice: {
        id: exercice?.id ?? '',
        code: exercice?.code ?? au.slice(0, 4),
        libelle: exercice?.libelle ?? '',
        debut: exercice ? isoJour(exercice.debut) : du,
        fin: exercice ? isoJour(exercice.fin) : au,
      },
      du,
      au,
      brouillard: false,
    };
  }

  private jour(valeur: string): string {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(valeur) || !lireJour(valeur))
      throw new BadRequestException('La date s’écrit AAAA-MM-JJ.');
    return valeur;
  }

  private numero(p: {
    numero: number | null;
    journal: { code: string };
    exercice: { code: string };
  }): string {
    return p.numero === null
      ? 'brouillard'
      : numeroPiece(p.journal.code, p.exercice.code, p.numero);
  }

  private async tracer(
    user: Utilisateur,
    action: string,
    entityId: string,
    valeur: Record<string, unknown>,
  ) {
    await this.audit.record({
      userId: user.id,
      action,
      entityType: 'Immobilisation',
      entityId,
      newValue: valeur,
    });
  }
}

export type ListeImmobilisations = Awaited<
  ReturnType<ImmobilisationsService['liste']>
>;
export type DetailImmobilisation = Awaited<
  ReturnType<ImmobilisationsService['detail']>
>;
