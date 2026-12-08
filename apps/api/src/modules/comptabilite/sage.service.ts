import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { MAX_TAILLE_IMPORT } from '../terrains/import/lecture-tableur';
import { isoJour, lireJour } from './comptabilite.regles';
import { lireFichierImport } from './comptes.service';
import { EtatsService } from './etats.service';
import { depuisDecimal, numeroPiece } from './pieces.regles';
import {
  CHAMPS_SAGE,
  ENCODAGES,
  FORMATS_DATE,
  FORMAT_PAR_DEFAUT,
  LONGUEURS_SAGE,
  SEPARATEURS,
  comparerBalances,
  encoder,
  erreurFormat,
  fichierBalance,
  fichierEcritures,
  finDuMois,
  lireBalanceSage,
  moisConcordantsDeSuite,
  moisDeLExercice,
  type ChampSage,
  type EcritureSage,
  type EcartCompte,
  type FormatSage,
} from './sage.regles';

type Utilisateur = { id: string };

const francs = (centimes: number) => centimes / 100;
/** Un solde de la balance (en francs, débit et crédit) en centimes signés, positif au débit. */
const soldeCentimes = (s: { debit: number; credit: number }) =>
  Math.round(s.debit * 100) - Math.round(s.credit * 100);

/** Les origines des pièces d'à-nouveaux : Sage a les siennes, on ne les exporte que sur demande. */
const ORIGINES_A_NOUVEAUX = ['a_nouveaux', 'reprise'];

export interface DetailComparaison {
  ecarts: EcartCompte[];
  rejets: { ligne: number; valeur: string; raison: string }[];
  totaux: { erp: number; sage: number };
  longueurFixe: number | null;
  lignesLues: number;
}

/**
 * Les échanges avec Sage 100 pendant la marche en parallèle (étape 19) : le fichier d'écritures à importer dans Sage,
 * la balance au même format, et la comparaison, mois par mois, de la balance de l'ERP avec celle de Sage.
 */
@Injectable()
export class SageService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly etats: EtatsService,
  ) {}

  // ---------------------------------------------------------------- le format

  async format(): Promise<FormatSage> {
    const f = await this.prisma.formatExportSage.findUnique({
      where: { id: 'principal' },
    });
    if (!f) return FORMAT_PAR_DEFAUT;
    return {
      colonnes: f.colonnes.split(',').filter(Boolean) as ChampSage[],
      separateur: f.separateur as FormatSage['separateur'],
      formatDate: f.formatDate as FormatSage['formatDate'],
      separateurDecimal: f.separateurDecimal as FormatSage['separateurDecimal'],
      entete: f.entete,
      longueurCompte: f.longueurCompte,
      encodage: f.encodage as FormatSage['encodage'],
      tronquerTextes: f.tronquerTextes,
    };
  }

  /** Le format, avec ce qu'il faut pour le régler : les colonnes possibles et les choix de chaque réglage. */
  async lireFormat() {
    const [format, ligne] = await Promise.all([
      this.format(),
      this.prisma.formatExportSage.findUnique({
        where: { id: 'principal' },
        select: { updatedAt: true },
      }),
    ]);
    return {
      format,
      parDefaut: !ligne,
      modifieLe: ligne?.updatedAt.toISOString() ?? null,
      champs: CHAMPS_SAGE,
      choix: {
        separateurs: SEPARATEURS,
        formatsDate: FORMATS_DATE,
        encodages: ENCODAGES,
      },
      longueurs: LONGUEURS_SAGE,
    };
  }

  async enregistrerFormat(f: FormatSage, user: Utilisateur) {
    const erreur = erreurFormat(f);
    if (erreur) throw new BadRequestException(erreur);
    const avant = await this.format();
    const donnees = {
      colonnes: f.colonnes.join(','),
      separateur: f.separateur,
      formatDate: f.formatDate,
      separateurDecimal: f.separateurDecimal,
      entete: f.entete,
      longueurCompte: f.longueurCompte,
      encodage: f.encodage,
      tronquerTextes: f.tronquerTextes,
      modifieParId: user.id,
    };
    await this.prisma.formatExportSage.upsert({
      where: { id: 'principal' },
      create: { id: 'principal', ...donnees },
      update: donnees,
    });
    await this.audit.record({
      userId: user.id,
      action: 'comptabilite.format_sage_modifie',
      entityType: 'FormatExportSage',
      entityId: 'principal',
      oldValue: avant,
      newValue: f,
    });
    return this.lireFormat();
  }

  // ---------------------------------------------------------------- le tableau

  /** Pour un exercice : les journaux, les exports déjà faits, et la comparaison de chaque mois. */
  async tableau(exerciceId?: string) {
    const p = await this.etats.periode({ exerciceId });
    const [journaux, exports, comparaisons, format] = await Promise.all([
      this.prisma.journalComptable.findMany({
        where: { statut: 'actif' },
        select: { code: true, intitule: true, type: true },
        orderBy: { code: 'asc' },
      }),
      this.prisma.exportSage.findMany({
        where: { exerciceId: p.exercice.id },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.comparaisonSage.findMany({
        where: { exerciceId: p.exercice.id },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          mois: true,
          nomFichier: true,
          comptesCompares: true,
          ecarts: true,
          totalEcart: true,
          creeParId: true,
          createdAt: true,
        },
      }),
      this.format(),
    ]);
    const auteurs = await this.noms([
      ...exports.map((e) => e.creeParId),
      ...comparaisons.map((c) => c.creeParId),
    ]);
    const derniere = new Map<string, (typeof comparaisons)[number]>();
    const essais = new Map<string, number>();
    for (const c of comparaisons) {
      if (!derniere.has(c.mois)) derniere.set(c.mois, c);
      essais.set(c.mois, (essais.get(c.mois) ?? 0) + 1);
    }
    return {
      exercice: p.exercice,
      format,
      journaux,
      exports: exports.map((e) => ({
        id: e.id,
        du: isoJour(e.du),
        au: isoJour(e.au),
        journaux: e.journaux ? e.journaux.split(',') : null,
        aNouveaux: e.aNouveaux,
        nombrePieces: e.nombrePieces,
        nombreLignes: e.nombreLignes,
        totalDebit: francs(depuisDecimal(e.totalDebit)),
        totalCredit: francs(depuisDecimal(e.totalCredit)),
        nomFichier: e.nomFichier,
        empreinte: e.empreinte,
        par: e.creeParId ? (auteurs.get(e.creeParId) ?? null) : null,
        le: e.createdAt.toISOString(),
      })),
      mois: moisDeLExercice(p.exercice.debut, p.exercice.fin).map((m) => {
        const c = derniere.get(m);
        return {
          mois: m,
          au: finDuMois(m),
          essais: essais.get(m) ?? 0,
          derniere: c
            ? {
                id: c.id,
                nomFichier: c.nomFichier,
                comptesCompares: c.comptesCompares,
                ecarts: c.ecarts,
                totalEcart: francs(depuisDecimal(c.totalEcart)),
                par: c.creeParId ? (auteurs.get(c.creeParId) ?? null) : null,
                le: c.createdAt.toISOString(),
              }
            : null,
        };
      }),
      concordantsDeSuite: moisConcordantsDeSuite(
        new Map([...derniere].map(([m, c]) => [m, { ecarts: c.ecarts }])),
      ),
    };
  }

  // ---------------------------------------------------------------- les exports

  /**
   * Le fichier des écritures validées d'une période, au format réglé. Les à-nouveaux (clôture, reprise) n'y sont que
   * sur demande : Sage a les siens. Chaque export est gardé, avec son empreinte, pour ne pas importer deux fois la même
   * période dans Sage.
   */
  async exporterEcritures(
    f: {
      exerciceId?: string;
      du?: string;
      au?: string;
      journaux?: string[];
      aNouveaux?: boolean;
    },
    user: Utilisateur,
  ): Promise<{ nom: string; type: string; contenu: Buffer }> {
    const p = await this.etats.periode({
      exerciceId: f.exerciceId,
      du: f.du,
      au: f.au,
    });
    const format = await this.format();
    const erreur = erreurFormat(format);
    if (erreur)
      throw new BadRequestException(
        `Le format d’export n’est pas valable : ${erreur}`,
      );
    const journaux = f.journaux?.length
      ? [...new Set(f.journaux.map((j) => j.trim().toUpperCase()))]
      : null;
    const lignes = await this.prisma.ligneEcriture.findMany({
      where: {
        piece: {
          statut: 'validee',
          exerciceId: p.exercice.id,
          date: { gte: lireJour(p.du)!, lte: lireJour(p.au)! },
          // Les à-nouveaux : écrits par une clôture ou la reprise, ou saisis dans un journal d'à-nouveaux.
          journal: {
            ...(journaux ? { code: { in: journaux } } : {}),
            ...(f.aNouveaux ? {} : { type: { not: 'a_nouveaux' } }),
          },
          ...(f.aNouveaux ? {} : { origine: { notIn: ORIGINES_A_NOUVEAUX } }),
        },
      },
      select: {
        ordre: true,
        compteNumero: true,
        libelle: true,
        debit: true,
        credit: true,
        echeance: true,
        tiers: { select: { code: true } },
        section: { select: { code: true } },
        piece: {
          select: {
            id: true,
            date: true,
            numero: true,
            libelle: true,
            reference: true,
            journal: { select: { code: true } },
          },
        },
      },
    });
    if (lignes.length === 0)
      throw new BadRequestException(
        'Aucune écriture validée sur cette période : rien à exporter.',
      );
    lignes.sort(
      (a, b) =>
        a.piece.journal.code.localeCompare(b.piece.journal.code) ||
        a.piece.date.getTime() - b.piece.date.getTime() ||
        (a.piece.numero ?? 0) - (b.piece.numero ?? 0) ||
        a.ordre - b.ordre,
    );
    const ecritures: EcritureSage[] = lignes.map((l) => ({
      journal: l.piece.journal.code,
      date: isoJour(l.piece.date),
      piece: numeroPiece(
        l.piece.journal.code,
        p.exercice.code,
        l.piece.numero ?? 0,
      ),
      reference: l.piece.reference,
      compte: l.compteNumero,
      tiers: l.tiers?.code ?? null,
      libelle: l.libelle || l.piece.libelle,
      debit: depuisDecimal(l.debit),
      credit: depuisDecimal(l.credit),
      echeance: l.echeance ? isoJour(l.echeance) : null,
      section: l.section?.code ?? null,
    }));
    const contenu = encoder(
      fichierEcritures(ecritures, format),
      format.encodage,
    );
    const empreinte = createHash('sha256').update(contenu).digest('hex');
    const totalDebit = ecritures.reduce((t, e) => t + e.debit, 0);
    const totalCredit = ecritures.reduce((t, e) => t + e.credit, 0);
    const nom = `ecritures-sage-${p.exercice.code}-${p.du}-${p.au}.txt`;
    const exp = await this.prisma.exportSage.create({
      data: {
        exerciceId: p.exercice.id,
        du: lireJour(p.du)!,
        au: lireJour(p.au)!,
        journaux: journaux?.join(',') ?? null,
        aNouveaux: f.aNouveaux === true,
        nombrePieces: new Set(lignes.map((l) => l.piece.id)).size,
        nombreLignes: lignes.length,
        totalDebit: francs(totalDebit),
        totalCredit: francs(totalCredit),
        nomFichier: nom,
        empreinte,
        creeParId: user.id,
      },
    });
    await this.audit.record({
      userId: user.id,
      action: 'comptabilite.ecritures_sage_exportees',
      entityType: 'ExportSage',
      entityId: exp.id,
      newValue: {
        du: p.du,
        au: p.au,
        journaux,
        aNouveaux: f.aNouveaux === true,
        lignes: lignes.length,
        empreinte,
      },
    });
    return { nom, type: this.typeTexte(format), contenu };
  }

  /** La balance générale à une date, au format réglé (séparateurs, décimales, numéros), avec un en-tête. */
  async exporterBalance(
    f: { exerciceId?: string; au?: string },
    user: Utilisateur,
  ): Promise<{ nom: string; type: string; contenu: Buffer }> {
    const balance = await this.etats.balance({
      exerciceId: f.exerciceId,
      au: f.au,
      type: 'general',
    });
    const format = await this.format();
    const texte = fichierBalance(
      balance.lignes.map((l) => ({
        compte: l.cle,
        intitule: l.intitule,
        solde: soldeCentimes(l.solde),
      })),
      format,
    );
    const p = balance.periode;
    await this.audit.record({
      userId: user.id,
      action: 'comptabilite.balance_sage_exportee',
      entityType: 'ExerciceComptable',
      entityId: p.exercice.id,
      newValue: { au: p.au },
    });
    return {
      nom: `balance-sage-${p.exercice.code}-${p.au}.txt`,
      type: this.typeTexte(format),
      contenu: encoder(texte, format.encodage),
    };
  }

  // ---------------------------------------------------------------- la comparaison

  /**
   * Compare la balance générale de Sage à la fin d'un mois avec celle de l'ERP à la même date (pièces validées), compte
   * par compte. Chaque essai est gardé ; le dernier d'un mois fait foi.
   */
  async comparer(
    fichier: { buffer: Buffer; originalname: string; size: number },
    options: { exerciceId?: string; mois: string },
    user: Utilisateur,
  ) {
    if (fichier.size > MAX_TAILLE_IMPORT)
      throw new BadRequestException('Le fichier dépasse 5 Mo.');
    const p = await this.etats.periode({ exerciceId: options.exerciceId });
    if (
      !moisDeLExercice(p.exercice.debut, p.exercice.fin).includes(options.mois)
    )
      throw new BadRequestException(
        `Ce mois n’est pas dans l’exercice ${p.exercice.code}.`,
      );
    const au = finDuMois(options.mois);
    const [lignes, balance, plan] = await Promise.all([
      lireFichierImport(fichier),
      this.etats.balance({
        exerciceId: p.exercice.id,
        au: au > p.exercice.fin ? p.exercice.fin : au,
        type: 'general',
      }),
      this.prisma.compteGeneral.findMany({
        select: { numero: true, intitule: true },
      }),
    ]);
    const lecture = lireBalanceSage(lignes, new Set(plan.map((c) => c.numero)));
    if (lecture.soldes.size === 0)
      throw new BadRequestException(
        lecture.rejets[0]?.raison ??
          'Le fichier ne contient aucun solde de compte.',
      );
    const erp = new Map(
      balance.lignes.map((l) => [
        l.cle,
        { intitule: l.intitule, solde: soldeCentimes(l.solde) },
      ]),
    );
    const c = comparerBalances(erp, lecture.soldes);
    // Un compte du plan sans solde dans l’ERP a quand même son intitulé ; null : absent du plan.
    const intitules = new Map(plan.map((x) => [x.numero, x.intitule]));
    for (const e of c.ecarts) e.intitule ??= intitules.get(e.compte) ?? null;
    const detail: DetailComparaison = {
      ecarts: c.ecarts,
      rejets: lecture.rejets,
      totaux: c.totaux,
      longueurFixe: lecture.longueurFixe,
      lignesLues: lecture.lignesLues,
    };
    const enregistree = await this.prisma.comparaisonSage.create({
      data: {
        exerciceId: p.exercice.id,
        mois: options.mois,
        nomFichier: fichier.originalname.slice(0, 200),
        comptesCompares: c.comptesCompares,
        ecarts: c.ecarts.length,
        totalEcart: francs(c.totalEcart),
        detail: JSON.stringify(detail),
        creeParId: user.id,
      },
    });
    await this.audit.record({
      userId: user.id,
      action: 'comptabilite.balance_sage_comparee',
      entityType: 'ComparaisonSage',
      entityId: enregistree.id,
      newValue: {
        mois: options.mois,
        comptes: c.comptesCompares,
        ecarts: c.ecarts.length,
      },
    });
    return this.comparaison(enregistree.id);
  }

  async comparaison(id: string) {
    const c = await this.prisma.comparaisonSage.findUnique({
      where: { id },
      include: { exercice: { select: { id: true, code: true } } },
    });
    if (!c) throw new NotFoundException('Cette comparaison n’existe pas.');
    const detail = JSON.parse(c.detail) as DetailComparaison;
    const auteurs = await this.noms([c.creeParId]);
    return {
      id: c.id,
      exercice: c.exercice,
      mois: c.mois,
      au: finDuMois(c.mois),
      nomFichier: c.nomFichier,
      comptesCompares: c.comptesCompares,
      concordante: c.ecarts === 0,
      totalEcart: francs(depuisDecimal(c.totalEcart)),
      ecarts: detail.ecarts.map((e) => ({
        ...e,
        erp: francs(e.erp),
        sage: francs(e.sage),
        ecart: francs(e.ecart),
      })),
      rejets: detail.rejets,
      totaux: {
        erp: francs(detail.totaux.erp),
        sage: francs(detail.totaux.sage),
      },
      longueurFixe: detail.longueurFixe,
      lignesLues: detail.lignesLues,
      par: c.creeParId ? (auteurs.get(c.creeParId) ?? null) : null,
      le: c.createdAt.toISOString(),
    };
  }

  // ---------------------------------------------------------------- outils

  private typeTexte(f: FormatSage) {
    return `text/plain; charset=${f.encodage}`;
  }

  private async noms(ids: (string | null)[]) {
    const uniques = [...new Set(ids.filter((i): i is string => !!i))];
    if (!uniques.length) return new Map<string, string>();
    const users = await this.prisma.user.findMany({
      where: { id: { in: uniques } },
      select: { id: true, firstName: true, lastName: true },
    });
    return new Map(
      users.map((u) => [u.id, `${u.firstName} ${u.lastName}`.trim()]),
    );
  }
}

export type TableauSage = Awaited<ReturnType<SageService['tableau']>>;
