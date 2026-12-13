import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { lireJour } from './comptabilite.regles';
import { depuisDecimal } from './pieces.regles';
import { EtatsService, type PeriodeEtat } from './etats.service';
import { excelEtatsFinanciers } from './etats-excel';
import {
  POSTES_ACTIF,
  POSTES_FLUX,
  POSTES_PASSIF,
  POSTES_RESULTAT,
  bilan,
  compteDeResultat,
  fluxDeTresorerie,
  libellePoste,
  noteImmobilisations,
  notesAnnexes,
  rubriqueDuCompte,
  rubriqueEnClair,
  ventiler,
  type MouvementCompte,
  type Poste,
  type RubriqueCompte,
  type SoldeCompte,
} from './etats-financiers.regles';

type Utilisateur = { id: string };

const francs = (centimes: number) => centimes / 100;
const centimes = (f: number) => Math.round(f * 100);

/** Ce que les états d'un exercice donnent, en centimes, avant la mise en forme. */
interface Calcul {
  bilan: ReturnType<typeof bilan>;
  resultat: ReturnType<typeof compteDeResultat>;
  flux: Map<string, number>;
  resultatComptes: number;
  sansRubrique: { numero: string; intitule: string; solde: number }[];
  detail: Map<string, { numero: string; intitule: string; montant: number }[]>;
  immobilisations: ReturnType<typeof noteImmobilisations>;
  amortissements: ReturnType<typeof noteImmobilisations>;
  balance: {
    numero: string;
    intitule: string;
    rubrique: string | null;
    ouverture: number;
    debit: number;
    credit: number;
    solde: number;
  }[];
}

const enLignes = (
  postes: ReadonlyArray<Poste>,
  n: ReadonlyMap<string, number>,
  precedent: ReadonlyMap<string, number> | null,
) =>
  postes
    .filter(
      (p) =>
        p.code !== 'FZ' ||
        (n.get('FZ') ?? 0) !== 0 ||
        (precedent?.get('FZ') ?? 0) !== 0,
    )
    .map((p) => ({
      code: p.code,
      libelle: p.libelle,
      total: Boolean(p.somme),
      majeur: Boolean(p.majeur),
      montant: francs(n.get(p.code) ?? 0),
      precedent: precedent ? francs(precedent.get(p.code) ?? 0) : null,
    }));

/**
 * Les états financiers du SYSCOHADA révisé (étape 17) : bilan, compte de résultat, tableau des flux de trésorerie et
 * notes chiffrées, avec la colonne de l'exercice précédent. Ils se calculent sur la balance (pièces validées) ; ceux
 * d'un exercice clôturé s'archivent une fois, figés avec leur empreinte.
 */
@Injectable()
export class EtatsFinanciersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly etats: EtatsService,
  ) {}

  /** Les états à une date de l'exercice (sa fin par défaut). Les états archivés sont relus tels quels. */
  async etatsFinanciers(f: { exerciceId?: string; au?: string }) {
    const p = await this.etats.periode({ exerciceId: f.exerciceId, au: f.au });
    const archive = await this.prisma.etatsFinanciersArchive.findUnique({
      where: { exerciceId: p.exercice.id },
    });
    if (archive && p.au === p.exercice.fin) {
      return {
        ...(JSON.parse(archive.contenu) as object),
        archive: await this.infoArchive(archive),
      };
    }
    return { ...(await this.construire(p)), archive: null };
  }

  /** Les états définitifs d'un exercice clôturé, figés une fois pour toutes. */
  async archiver(exerciceId: string, user: Utilisateur) {
    const exercice = await this.prisma.exerciceComptable.findUnique({
      where: { id: exerciceId },
    });
    if (!exercice) throw new NotFoundException('Cet exercice n’existe pas.');
    if (exercice.statut !== 'cloture')
      throw new BadRequestException(
        `Clôturez d’abord l’exercice ${exercice.code} : seuls les états d’un exercice clôturé sont définitifs.`,
      );
    const deja = await this.prisma.etatsFinanciersArchive.findUnique({
      where: { exerciceId },
    });
    if (deja)
      throw new ConflictException(
        `Les états de ${exercice.code} sont déjà archivés.`,
      );
    const p = await this.etats.periode({ exerciceId });
    const etats = await this.construire(p);
    if (etats.controles.sansRubrique.length > 0)
      throw new BadRequestException(
        'Des comptes mouvementés n’ont pas de rubrique : donnez-leur en une avant d’archiver les états.',
      );
    const contenu = JSON.stringify(etats);
    const empreinte = createHash('sha256')
      .update(contenu, 'utf8')
      .digest('hex');
    await this.prisma.etatsFinanciersArchive.create({
      data: { exerciceId, contenu, empreinte, archiveParId: user.id },
    });
    await this.audit.record({
      userId: user.id,
      action: 'comptabilite.etats_financiers.archives',
      entityType: 'ExerciceComptable',
      entityId: exerciceId,
      newValue: { exercice: exercice.code, empreinte },
    });
    return this.etatsFinanciers({ exerciceId });
  }

  /** Les états en Excel, pour le cabinet (liasse fiscale) : une feuille par état, et la balance avec les rubriques. */
  async exporter(f: { exerciceId?: string; au?: string }, user: Utilisateur) {
    const e = (await this.etatsFinanciers(f)) as EtatsFinanciers;
    const contenu = await excelEtatsFinanciers(e);
    await this.audit.record({
      userId: user.id,
      action: 'comptabilite.etat_exporte',
      entityType: 'ExerciceComptable',
      entityId: e.periode.exercice.id,
      newValue: { etat: 'etats-financiers', format: 'xlsx', au: e.periode.au },
    });
    return {
      nom: `etats-financiers-${e.periode.exercice.code}-${e.periode.au}.xlsx`,
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      contenu,
    };
  }

  // ---------------------------------------------------------------- calcul

  /** Les états calculés sur les écritures (jamais l’archive). */
  async construire(p: PeriodeEtat) {
    const n = await this.calculer(p);
    const exercice = await this.prisma.exerciceComptable.findUniqueOrThrow({
      where: { id: p.exercice.id },
      select: { statut: true, debut: true },
    });
    const anterieur = await this.prisma.exerciceComptable.findFirst({
      where: { fin: new Date(exercice.debut.getTime() - 86_400_000) },
      select: { id: true, code: true },
    });
    const pp = anterieur
      ? await this.etats.periode({ exerciceId: anterieur.id })
      : null;
    const prec = pp ? await this.calculer(pp) : null;

    const actifN = new Map(n.bilan.actif.map((l) => [l.code, l]));
    const actifP = prec
      ? new Map(prec.bilan.actif.map((l) => [l.code, l]))
      : null;
    const passifN = new Map(n.bilan.passif.map((l) => [l.code, l.montant]));
    const passifP = prec
      ? new Map(prec.bilan.passif.map((l) => [l.code, l.montant]))
      : null;
    const crN = new Map(n.resultat.map((l) => [l.code, l.montant]));
    const crP = prec
      ? new Map(prec.resultat.map((l) => [l.code, l.montant]))
      : null;
    const tresorerieFlux = n.flux.get('ZH') ?? 0;

    return {
      periode: p,
      /** Exercice clôturé et états à sa fin : les chiffres ne bougeront plus. */
      definitif: exercice.statut === 'cloture' && p.au === p.exercice.fin,
      precedent: pp ? { code: pp.exercice.code, au: pp.au } : null,
      bilan: {
        actif: POSTES_ACTIF.map((poste) => {
          const l = actifN.get(poste.code)!;
          return {
            code: poste.code,
            libelle: poste.libelle,
            total: Boolean(poste.somme),
            majeur: Boolean(poste.majeur),
            brut: francs(l.brut),
            amortissements: francs(l.amortissements),
            net: francs(l.net),
            precedent: actifP ? francs(actifP.get(poste.code)?.net ?? 0) : null,
          };
        }),
        passif: enLignes(POSTES_PASSIF, passifN, passifP),
      },
      resultat: enLignes(POSTES_RESULTAT, crN, crP),
      flux: enLignes(POSTES_FLUX, n.flux, prec?.flux ?? null),
      notes: {
        immobilisations: n.immobilisations.map((l) => ({
          code: l.code,
          libelle: libellePoste(l.code),
          ouverture: francs(l.ouverture),
          augmentations: francs(l.augmentations),
          diminutions: francs(l.diminutions),
          cloture: francs(l.cloture),
        })),
        amortissements: n.amortissements.map((l) => ({
          code: l.code,
          libelle: libellePoste(l.code),
          ouverture: francs(l.ouverture),
          augmentations: francs(l.augmentations),
          diminutions: francs(l.diminutions),
          cloture: francs(l.cloture),
        })),
        /** Notes 7 à 20 : créances, trésorerie, capitaux propres et dettes, compte par compte (à confirmer). */
        annexes: notesAnnexes(n.detail, prec?.detail ?? null).map((note) => ({
          ...note,
          total: francs(note.total),
          precedent: note.precedent === null ? null : francs(note.precedent),
          lignes: note.lignes.map((l) => ({
            ...l,
            montant: francs(l.montant),
            precedent: l.precedent === null ? null : francs(l.precedent),
          })),
        })),
        postes: [...POSTES_ACTIF, ...POSTES_PASSIF, ...POSTES_RESULTAT]
          .filter((poste) => n.detail.has(poste.code))
          .map((poste) => ({
            code: poste.code,
            libelle: poste.libelle,
            comptes: n.detail
              .get(poste.code)!
              .map((c) => ({ ...c, montant: francs(c.montant) })),
          })),
      },
      balance: n.balance.map((b) => ({
        ...b,
        ouverture: francs(b.ouverture),
        debit: francs(b.debit),
        credit: francs(b.credit),
        solde: francs(b.solde),
      })),
      controles: {
        equilibre: {
          actif: francs(n.bilan.totalActif),
          passif: francs(n.bilan.totalPassif),
          juste: n.bilan.totalActif === n.bilan.totalPassif,
        },
        resultat: {
          compteDeResultat: francs(crN.get('XI') ?? 0),
          bilan: francs(n.bilan.resultat),
          comptes: francs(n.resultatComptes),
          juste:
            crN.get('XI') === n.bilan.resultat &&
            n.bilan.resultat === n.resultatComptes,
        },
        tresorerie: {
          flux: francs(tresorerieFlux),
          bilan: francs(n.bilan.tresorerie),
          nonVentile: francs(n.flux.get('FZ') ?? 0),
          juste:
            tresorerieFlux === n.bilan.tresorerie &&
            (n.flux.get('FZ') ?? 0) === 0,
        },
        sansRubrique: n.sansRubrique.map((s) => ({
          ...s,
          solde: francs(s.solde),
        })),
      },
    };
  }

  /** Les soldes d'ouverture et de clôture, les mouvements hors à-nouveaux, et ce qu'ils donnent. */
  private async calculer(p: PeriodeEtat): Promise<Calcul> {
    const balance = await this.etats.balance({
      exerciceId: p.exercice.id,
      au: p.au,
    });
    // Les à-nouveaux écrits dans l'exercice (clôture de l'exercice précédent, ou reprise de la bascule) : avec les
    // à-nouveaux provisoires (colonne « ouverture » de la balance), ils font le bilan d'ouverture.
    const an = await this.prisma.$queryRaw<
      {
        numero: string;
        debit: { toString(): string };
        credit: { toString(): string };
      }[]
    >`
      SELECT l."compteNumero" AS "numero", SUM(l."debit") AS "debit", SUM(l."credit") AS "credit"
        FROM "compta_lignes" l
        JOIN "compta_pieces" p ON p."id" = l."pieceId"
        JOIN "compta_comptes" c ON c."numero" = l."compteNumero"
       WHERE p."exerciceId" = ${p.exercice.id} AND p."statut" = 'validee'
         AND p."origine" IN ('a_nouveaux', 'reprise') AND p."date" <= ${lireJour(p.au)!}
         AND c."classe" <= 5
       GROUP BY 1`;
    const parAn = new Map(
      an.map((a) => [
        a.numero,
        { debit: depuisDecimal(a.debit), credit: depuisDecimal(a.credit) },
      ]),
    );
    const comptes = await this.prisma.compteGeneral.findMany({
      where: { numero: { in: balance.lignes.map((l) => l.cle) } },
      select: { numero: true, classe: true, rubrique: true },
    });
    const infos = new Map(comptes.map((c) => [c.numero, c]));

    const ouverture: SoldeCompte[] = [];
    const cloture: SoldeCompte[] = [];
    const mouvements: (MouvementCompte & {
      rubrique: RubriqueCompte | null;
    })[] = [];
    const lignesBalance: Calcul['balance'] = [];
    let resultatComptes = 0;
    for (const l of balance.lignes) {
      const info = infos.get(l.cle);
      const classe = info?.classe ?? Number(l.cle[0]);
      const rubrique = rubriqueDuCompte(l.cle, info?.rubrique ?? null);
      const a = parAn.get(l.cle) ?? { debit: 0, credit: 0 };
      const ouvert =
        centimes(l.ouverture.debit - l.ouverture.credit) + a.debit - a.credit;
      const debit = centimes(l.mouvements.debit) - a.debit;
      const credit = centimes(l.mouvements.credit) - a.credit;
      const solde = centimes(l.solde.debit - l.solde.credit);
      const base = { numero: l.cle, intitule: l.intitule, classe, rubrique };
      ouverture.push({ ...base, solde: ouvert });
      cloture.push({ ...base, solde });
      mouvements.push({ numero: l.cle, debit, credit, rubrique });
      if (classe >= 6 && classe <= 8) resultatComptes -= solde;
      lignesBalance.push({
        numero: l.cle,
        intitule: l.intitule,
        rubrique: rubriqueEnClair(rubrique),
        ouverture: ouvert,
        debit,
        credit,
        solde,
      });
    }
    const vo = ventiler(ouverture);
    const vc = ventiler(cloture);
    return {
      bilan: bilan(vc),
      resultat: compteDeResultat(vc),
      flux: fluxDeTresorerie({ ouverture: vo, cloture: vc, mouvements }),
      resultatComptes,
      sansRubrique: vc.sansRubrique,
      detail: vc.detail,
      immobilisations: noteImmobilisations(ouverture, mouvements, false),
      amortissements: noteImmobilisations(ouverture, mouvements, true),
      balance: lignesBalance,
    };
  }

  private async infoArchive(a: {
    contenu: string;
    empreinte: string;
    createdAt: Date;
    archiveParId: string | null;
  }) {
    const par = a.archiveParId
      ? await this.prisma.user.findUnique({
          where: { id: a.archiveParId },
          select: { firstName: true, lastName: true },
        })
      : null;
    return {
      archiveLe: a.createdAt.toISOString(),
      archivePar: par ? `${par.firstName} ${par.lastName}`.trim() : null,
      empreinte: a.empreinte,
      /** L'empreinte recalculée sur le contenu gardé : fausse, le contenu a été touché en base. */
      intacte:
        createHash('sha256').update(a.contenu, 'utf8').digest('hex') ===
        a.empreinte,
    };
  }
}

export type EtatsFinanciers = Awaited<
  ReturnType<EtatsFinanciersService['etatsFinanciers']>
> &
  Awaited<ReturnType<EtatsFinanciersService['construire']>>;
