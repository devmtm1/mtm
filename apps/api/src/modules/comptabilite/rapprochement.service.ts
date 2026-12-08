import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CompanyProfileService } from '../company/company-profile.service';
import { aujourdhui, isoJour, lireJour } from './comptabilite.regles';
import { normaliserNumero } from './comptes.regles';
import { renderEtatRapprochement } from './etats-pdf';
import { depuisDecimal, numeroPiece } from './pieces.regles';
import { PiecesService } from './pieces.service';
import {
  FENETRE_POINTAGE,
  etatRapprochement,
  lignesComptabilisationReleve,
  pointageAutomatique,
} from './rapprochement.regles';

type Utilisateur = { id: string };

const francs = (centimes: number) => centimes / 100;
/** Des centimes signés en décimal exact pour la base : -250 → « -2.50 ». */
const decimal = (centimes: number) => (centimes / 100).toFixed(2);
/** Un montant signé de la base (une sortie du relevé est négative) en centimes. */
const centimesSignes = (v: { toString(): string }) =>
  Math.round(Number(v.toString()) * 100);
const UN_JOUR = 86_400_000;

export interface LigneReleveVue {
  id: string;
  date: string;
  libelle: string;
  reference: string | null;
  montant: number;
  /** Où en est la ligne dans le rapprochement de Finances. */
  statutFinances: string;
  motifFinances: string | null;
  pointage: { ligneId: string; mode: string; date: string } | null;
}

export interface EcritureVue {
  id: string;
  date: string;
  pieceId: string;
  piece: string | null;
  journal: string;
  libelle: string;
  reference: string | null;
  /** Débit moins crédit. */
  montant: number;
  pointage: { releveLigneId: string; mode: string; date: string } | null;
}

/**
 * Le rapprochement bancaire en comptabilité. Les relevés sont importés dans Finances ; ici, chaque ligne du relevé est
 * pointée sur l'écriture validée qui lui répond, sur le compte 52x ou 55x rattaché à la banque. Une ligne sans écriture
 * (frais, agios) se comptabilise directement. L'état de rapprochement d'une fin de mois se calcule, et se conserve.
 */
@Injectable()
export class RapprochementComptableService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly pieces: PiecesService,
    private readonly societe: CompanyProfileService,
  ) {}

  // ---------------------------------------------------------------- lecture

  /** Les comptes bancaires et portefeuilles (pas les caisses), avec leur compte comptable et ce qui reste à pointer. */
  async comptes() {
    const comptes = await this.prisma.compteTresorerie.findMany({
      where: { type: { not: 'caisse' } },
      select: {
        id: true,
        code: true,
        nom: true,
        type: true,
        actif: true,
        compteGeneral: { select: { numero: true, intitule: true } },
        journal: { select: { id: true, code: true } },
        _count: { select: { releves: { where: { pointage: null } } } },
      },
      orderBy: [{ actif: 'desc' }, { nom: 'asc' }],
    });
    return comptes.map((c) => ({
      id: c.id,
      code: c.code,
      nom: c.nom,
      type: c.type,
      actif: c.actif,
      compte: c.compteGeneral,
      journal: c.journal,
      lignesNonPointees: c._count.releves,
    }));
  }

  /**
   * L'état du rapprochement d'un compte à une date : le solde comptable, les écritures pas encore passées en banque, les
   * lignes du relevé pas encore en comptabilité, et ce que le relevé doit montrer. Avec les pointages du mois, pour les
   * défaire, et l'état enregistré à cette date s'il existe.
   */
  async etat(compteTresorerieId: string, auSaisi?: string) {
    const au = this.jour(auSaisi ?? isoJour(aujourdhui()));
    const tresorerie = await this.tresorerie(compteTresorerieId);
    const numero = tresorerie.compteGeneral?.numero ?? null;
    const enregistre = await this.prisma.etatRapprochementBancaire.findUnique({
      where: {
        compteTresorerieId_au: { compteTresorerieId, au: lireJour(au)! },
      },
    });
    const historique = await this.historique(compteTresorerieId);
    const base = {
      compte: {
        id: tresorerie.id,
        code: tresorerie.code,
        nom: tresorerie.nom,
        type: tresorerie.type,
        numero,
        journal: tresorerie.journal,
      },
      au,
      historique,
    };
    if (!numero)
      return {
        ...base,
        debut: null,
        releve: [],
        ecritures: [],
        pointees: [],
        calcul: null,
        enregistre: null,
      };

    const s = await this.suspens(tresorerie.id, numero, au);
    const calcul = etatRapprochement({
      soldeComptable: s.soldeComptable,
      enAttente: s.ecritures.map((e) => Math.round(e.montant * 100)),
      nonComptabilise: s.releve.map((l) => Math.round(l.montant * 100)),
      soldeReleve: enregistre ? centimesSignes(enregistre.soldeReleve) : null,
    });
    return {
      ...base,
      debut: s.debut,
      releve: s.releve,
      ecritures: s.ecritures,
      pointees: await this.pointeesDuMois(tresorerie.id, au),
      calcul: {
        soldeComptable: francs(calcul.soldeComptable),
        ecrituresEnAttente: francs(calcul.ecrituresEnAttente),
        releveNonComptabilise: francs(calcul.releveNonComptabilise),
        soldeReleveAttendu: francs(calcul.soldeReleveAttendu),
      },
      enregistre: enregistre && this.vueEtat(enregistre),
    };
  }

  async historique(compteTresorerieId: string) {
    const etats = await this.prisma.etatRapprochementBancaire.findMany({
      where: { compteTresorerieId },
      orderBy: { au: 'desc' },
      take: 24,
    });
    return etats.map((e) => this.vueEtat(e));
  }

  // ---------------------------------------------------------------- pointage

  /** Pointe d'un coup tout ce qui ne souffre aucune ambiguïté, jusqu'à la date donnée. */
  async automatique(
    compteTresorerieId: string,
    auSaisi: string | undefined,
    user: Utilisateur,
  ) {
    const au = this.jour(auSaisi ?? isoJour(aujourdhui()));
    const tresorerie = await this.tresorerie(compteTresorerieId);
    const numero = this.numeroRattache(tresorerie);
    const debut = await this.debut(numero);
    if (!debut) return { pointees: 0 };
    // Une écriture de fin de mois passe souvent en banque les jours suivants : on regarde un peu au-delà.
    const limite = new Date(
      lireJour(au)!.getTime() + FENETRE_POINTAGE * UN_JOUR,
    );
    const [releve, ecritures] = await Promise.all([
      this.prisma.releveLigne.findMany({
        where: {
          compteId: tresorerie.id,
          pointage: null,
          date: { gte: lireJour(debut)!, lte: lireJour(au)! },
        },
        select: { id: true, date: true, montant: true, reference: true },
      }),
      this.prisma.ligneEcriture.findMany({
        where: {
          compteNumero: numero,
          pointage: null,
          piece: {
            statut: 'validee',
            date: { lte: limite },
            journal: { type: { not: 'a_nouveaux' } },
          },
        },
        select: {
          id: true,
          debit: true,
          credit: true,
          piece: { select: { date: true, reference: true } },
        },
      }),
    ]);
    const paires = pointageAutomatique(
      releve.map((l) => ({
        id: l.id,
        date: isoJour(l.date),
        montant: centimesSignes(l.montant),
        reference: l.reference,
      })),
      ecritures.map((e) => ({
        id: e.id,
        date: isoJour(e.piece.date),
        montant: depuisDecimal(e.debit) - depuisDecimal(e.credit),
        reference: e.piece.reference,
      })),
    );
    if (paires.length === 0) return { pointees: 0 };
    const cree = await this.prisma.pointageBancaire.createMany({
      data: paires.map((p) => ({
        ...p,
        mode: 'automatique',
        createdById: user.id,
      })),
      skipDuplicates: true,
    });
    await this.tracer(
      user,
      'comptabilite.pointage.automatique',
      tresorerie.id,
      {
        compte: numero,
        au,
        pointees: cree.count,
      },
    );
    return { pointees: cree.count };
  }

  /** Pointe une ligne du relevé sur une écriture : même compte, même montant, pièce validée, ni l'une ni l'autre déjà pointée. */
  async pointer(releveLigneId: string, ligneId: string, user: Utilisateur) {
    const [releve, ligne] = await Promise.all([
      this.ligneReleve(releveLigneId),
      this.prisma.ligneEcriture.findUnique({
        where: { id: ligneId },
        select: {
          id: true,
          compteNumero: true,
          debit: true,
          credit: true,
          pointage: { select: { releveLigneId: true } },
          piece: { select: { statut: true } },
        },
      }),
    ]);
    if (!ligne) throw new NotFoundException('Cette écriture n’existe plus.');
    const numero = this.numeroRattache(releve.compte);
    if (ligne.compteNumero !== numero)
      throw new BadRequestException(
        `Cette écriture n’est pas sur le compte ${numero} de la banque.`,
      );
    if (ligne.piece.statut !== 'validee')
      throw new BadRequestException(
        'Seules les écritures de pièces validées se pointent.',
      );
    if (releve.pointage || ligne.pointage)
      throw new ConflictException(
        'L’une des deux lignes est déjà pointée : dépointez-la d’abord.',
      );
    const montantReleve = centimesSignes(releve.montant);
    const montantEcriture =
      depuisDecimal(ligne.debit) - depuisDecimal(ligne.credit);
    if (montantReleve !== montantEcriture)
      throw new BadRequestException(
        `Les montants diffèrent : ${francs(montantReleve)} F au relevé, ${francs(montantEcriture)} F en comptabilité (une entrée en banque est un débit du compte ${numero}).`,
      );
    try {
      await this.prisma.pointageBancaire.create({
        data: { releveLigneId, ligneId, mode: 'manuel', createdById: user.id },
      });
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2002'
      )
        throw new ConflictException(
          'L’une des deux lignes vient d’être pointée.',
        );
      throw e;
    }
    await this.tracer(user, 'comptabilite.pointage.created', releveLigneId, {
      ligneId,
      montant: francs(montantReleve),
    });
    return { pointee: true };
  }

  /** Dépointe : la ligne du relevé et l'écriture reviennent en suspens. Les écritures ne bougent pas. */
  async depointer(releveLigneId: string, user: Utilisateur) {
    const pointage = await this.prisma.pointageBancaire.findUnique({
      where: { releveLigneId },
    });
    if (!pointage)
      throw new NotFoundException('Cette ligne du relevé n’est pas pointée.');
    await this.prisma.pointageBancaire.delete({ where: { releveLigneId } });
    await this.tracer(user, 'comptabilite.pointage.deleted', releveLigneId, {
      ligneId: pointage.ligneId,
      mode: pointage.mode,
    });
    return { depointee: true };
  }

  /**
   * Comptabilise une ligne du relevé qui n'a pas d'écriture (frais, agios, intérêts) : une pièce validée dans le journal
   * de la banque, la banque d'un côté, le compte choisi de l'autre, pointée aussitôt. Dans Finances, la ligne est marquée
   * comme traitée en comptabilité.
   */
  async comptabiliser(
    releveLigneId: string,
    dto: {
      compteNumero: string;
      tiersCode?: string | null;
      sectionCode?: string | null;
      libelle?: string | null;
    },
    user: Utilisateur,
  ) {
    const releve = await this.ligneReleve(releveLigneId);
    if (releve.pointage)
      throw new ConflictException(
        'Cette ligne du relevé est déjà pointée sur une écriture.',
      );
    const banque = this.numeroRattache(releve.compte);
    const journal = releve.compte.journal;
    if (!journal)
      throw new BadRequestException(
        `${releve.compte.nom} n’a pas de journal : créez-le dans Paramètres comptables › Rattachements.`,
      );
    const contrepartie = normaliserNumero(dto.compteNumero);
    if (contrepartie === banque)
      throw new BadRequestException(
        'La contrepartie ne peut pas être le compte de la banque lui-même.',
      );
    const montant = centimesSignes(releve.montant);
    if (montant === 0)
      throw new BadRequestException('Une ligne à zéro ne se comptabilise pas.');
    const libelle = (dto.libelle?.trim() || releve.libelle).slice(0, 200);
    const lignes = lignesComptabilisationReleve({
      montant,
      banque: { compteNumero: banque, tiersCode: null, sectionCode: null },
      contrepartie: {
        compteNumero: contrepartie,
        tiersCode: dto.tiersCode?.trim().toUpperCase() || null,
        sectionCode: dto.sectionCode?.trim().toUpperCase() || null,
      },
      libelle,
    }).map((l) => ({
      ...l.compte,
      libelle: l.libelle,
      debit: l.debit,
      credit: l.credit,
    }));

    const piece = await this.prisma.$transaction(async (tx) => {
      // Deux clics simultanés : la ligne du relevé est verrouillée, le second trouve le pointage du premier.
      await tx.$queryRaw`SELECT "id" FROM "releve_lignes" WHERE "id" = ${releveLigneId} FOR UPDATE`;
      if (await tx.pointageBancaire.findUnique({ where: { releveLigneId } }))
        throw new ConflictException('Cette ligne vient d’être pointée.');
      const p = await this.pieces.creerValidee(
        tx,
        {
          journalId: journal.id,
          date: releve.date,
          libelle,
          reference: releve.reference,
          lignes,
          origine: 'rapprochement',
        },
        user.id,
      );
      const ligneBanque = await tx.ligneEcriture.findFirstOrThrow({
        where: { pieceId: p.id, compteNumero: banque },
        select: { id: true },
      });
      await tx.pointageBancaire.create({
        data: {
          releveLigneId,
          ligneId: ligneBanque.id,
          mode: 'comptabilise',
          createdById: user.id,
        },
      });
      if (releve.statut === 'non_rapproche')
        await tx.releveLigne.update({
          where: { id: releveLigneId },
          data: {
            statut: 'ignore',
            motifIgnore: `Comptabilisé directement : pièce ${p.numero}`,
            rapprocheParId: user.id,
            rapprocheLe: new Date(),
          },
        });
      return p;
    });
    await this.tracer(user, 'comptabilite.releve_comptabilise', releveLigneId, {
      piece: piece.numero,
      contrepartie,
      montant: francs(montant),
    });
    return { pieceId: piece.id, numero: piece.numero };
  }

  // ---------------------------------------------------------------- état conservé

  /** Arrête l'état de rapprochement à une date avec le solde du relevé : il est conservé tel quel (et remplace celui de la même date). */
  async enregistrer(
    compteTresorerieId: string,
    dto: { au: string; soldeReleve: number },
    user: Utilisateur,
  ) {
    const au = this.jour(dto.au);
    const tresorerie = await this.tresorerie(compteTresorerieId);
    const numero = this.numeroRattache(tresorerie);
    const s = await this.suspens(tresorerie.id, numero, au);
    const soldeReleve = Math.round(dto.soldeReleve * 100);
    const calcul = etatRapprochement({
      soldeComptable: s.soldeComptable,
      enAttente: s.ecritures.map((e) => Math.round(e.montant * 100)),
      nonComptabilise: s.releve.map((l) => Math.round(l.montant * 100)),
      soldeReleve,
    });
    const donnees = {
      compteNumero: numero,
      soldeReleve: decimal(soldeReleve),
      soldeComptable: decimal(calcul.soldeComptable),
      ecrituresEnAttente: decimal(calcul.ecrituresEnAttente),
      releveNonComptabilise: decimal(calcul.releveNonComptabilise),
      ecart: decimal(calcul.ecart!),
      detail: {
        ecritures: s.ecritures,
        releve: s.releve,
      } as unknown as Prisma.InputJsonValue,
      createdById: user.id,
      createdAt: new Date(),
    };
    const etat = await this.prisma.etatRapprochementBancaire.upsert({
      where: {
        compteTresorerieId_au: { compteTresorerieId, au: lireJour(au)! },
      },
      create: { compteTresorerieId, au: lireJour(au)!, ...donnees },
      update: donnees,
    });
    await this.tracer(user, 'comptabilite.etat_rapprochement.saved', etat.id, {
      compte: numero,
      au,
      soldeReleve: francs(soldeReleve),
      ecart: francs(calcul.ecart!),
    });
    return this.vueEtat(etat);
  }

  /** L'état conservé en PDF. */
  async pdf(id: string, user: Utilisateur) {
    const etat = await this.prisma.etatRapprochementBancaire.findUnique({
      where: { id },
      include: { compteTresorerie: { select: { nom: true, code: true } } },
    });
    if (!etat) throw new NotFoundException('Cet état n’existe pas.');
    const au = isoJour(etat.au);
    const exercice = await this.prisma.exerciceComptable.findFirst({
      where: { debut: { lte: etat.au }, fin: { gte: etat.au } },
      select: { id: true, code: true, libelle: true, debut: true, fin: true },
    });
    const vue = this.vueEtat(etat);
    const detail = etat.detail as unknown as {
      ecritures: EcritureVue[];
      releve: LigneReleveVue[];
    };
    const contenu = renderEtatRapprochement(
      {
        ...vue,
        banque: `${etat.compteTresorerie.nom} (${etat.compteNumero})`,
        ecritures: detail.ecritures ?? [],
        releve: detail.releve ?? [],
      },
      {
        exercice: {
          id: exercice?.id ?? '',
          code: exercice?.code ?? au.slice(0, 4),
          libelle: exercice?.libelle ?? '',
          debut: exercice ? isoJour(exercice.debut) : au,
          fin: exercice ? isoJour(exercice.fin) : au,
        },
        du: `${au.slice(0, 8)}01`,
        au,
        brouillard: false,
      },
      await this.societe.getSociete(),
    );
    await this.tracer(user, 'comptabilite.etat_rapprochement.exported', id, {
      compte: etat.compteNumero,
      au,
    });
    return {
      nom: `rapprochement-${etat.compteTresorerie.code}-${au}.pdf`,
      type: 'application/pdf',
      contenu,
    };
  }

  // ---------------------------------------------------------------- outils

  /**
   * Ce qui est en suspens à une date. Les écritures : celles du compte, validées, datées au plus tard ce jour, hors
   * à-nouveaux, sans pointage sur une ligne du relevé de cette date au plus tard. Le relevé : ses lignes depuis la première
   * écriture du compte (avant, la comptabilité ne le suivait pas), sans pointage sur une écriture de cette date au plus tard.
   */
  private async suspens(
    compteTresorerieId: string,
    numero: string,
    au: string,
  ) {
    const fin = lireJour(au)!;
    const debut = await this.debut(numero);
    const [solde, ecritures, releve] = await Promise.all([
      this.prisma.ligneEcriture.aggregate({
        where: {
          compteNumero: numero,
          piece: { statut: 'validee', date: { lte: fin } },
        },
        _sum: { debit: true, credit: true },
      }),
      this.prisma.ligneEcriture.findMany({
        where: {
          compteNumero: numero,
          piece: {
            statut: 'validee',
            date: { lte: fin },
            journal: { type: { not: 'a_nouveaux' } },
          },
          OR: [
            { pointage: null },
            { pointage: { releveLigne: { date: { gt: fin } } } },
          ],
        },
        select: SELECTION_ECRITURE,
        orderBy: [{ piece: { date: 'asc' } }, { piece: { numero: 'asc' } }],
        take: 2000,
      }),
      debut
        ? this.prisma.releveLigne.findMany({
            where: {
              compteId: compteTresorerieId,
              date: { gte: lireJour(debut)!, lte: fin },
              OR: [
                { pointage: null },
                { pointage: { ligne: { piece: { date: { gt: fin } } } } },
              ],
            },
            select: SELECTION_RELEVE,
            orderBy: [{ date: 'asc' }, { importeLe: 'asc' }],
            take: 2000,
          })
        : Promise.resolve([]),
    ]);
    return {
      debut,
      soldeComptable:
        depuisDecimal(solde._sum.debit ?? 0) -
        depuisDecimal(solde._sum.credit ?? 0),
      ecritures: ecritures.map((e) => this.vueEcriture(e)),
      releve: releve.map((l) => this.vueReleve(l)),
    };
  }

  /** Les pointages des lignes du relevé du mois de la date, pour les relire et les défaire. */
  private async pointeesDuMois(compteTresorerieId: string, au: string) {
    const pointages = await this.prisma.pointageBancaire.findMany({
      where: {
        releveLigne: {
          compteId: compteTresorerieId,
          date: { gte: lireJour(`${au.slice(0, 8)}01`)!, lte: lireJour(au)! },
        },
      },
      select: {
        mode: true,
        releveLigne: { select: SELECTION_RELEVE },
        ligne: { select: SELECTION_ECRITURE },
      },
      orderBy: { releveLigne: { date: 'asc' } },
    });
    return pointages.map((p) => ({
      mode: p.mode,
      releve: this.vueReleve(p.releveLigne),
      ecriture: this.vueEcriture(p.ligne),
    }));
  }

  /** La date de la première écriture validée du compte : le relevé n'est suivi qu'à partir d'elle. */
  private async debut(numero: string): Promise<string | null> {
    const premiere = await this.prisma.pieceComptable.findFirst({
      where: { statut: 'validee', lignes: { some: { compteNumero: numero } } },
      orderBy: { date: 'asc' },
      select: { date: true },
    });
    return premiere ? isoJour(premiere.date) : null;
  }

  private async tresorerie(id: string) {
    const t = await this.prisma.compteTresorerie.findUnique({
      where: { id },
      select: {
        id: true,
        code: true,
        nom: true,
        type: true,
        compteGeneral: { select: { numero: true, intitule: true } },
        journal: { select: { id: true, code: true } },
      },
    });
    if (!t)
      throw new NotFoundException('Ce compte de trésorerie n’existe pas.');
    if (t.type === 'caisse')
      throw new BadRequestException(
        'Une caisse n’a pas de relevé : elle se contrôle par sa clôture.',
      );
    return t;
  }

  private numeroRattache(t: {
    nom: string;
    compteGeneral: { numero: string } | null;
  }): string {
    if (!t.compteGeneral)
      throw new BadRequestException(
        `${t.nom} n’est rattaché à aucun compte 52x ou 55x : faites-le dans Paramètres comptables › Rattachements.`,
      );
    return t.compteGeneral.numero;
  }

  private async ligneReleve(id: string) {
    const l = await this.prisma.releveLigne.findUnique({
      where: { id },
      select: {
        id: true,
        date: true,
        libelle: true,
        reference: true,
        montant: true,
        statut: true,
        pointage: { select: { ligneId: true } },
        compte: {
          select: {
            id: true,
            nom: true,
            compteGeneral: { select: { numero: true } },
            journal: { select: { id: true, code: true } },
          },
        },
      },
    });
    if (!l) throw new NotFoundException('Cette ligne du relevé n’existe plus.');
    return l;
  }

  private jour(valeur: string): string {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(valeur) || !lireJour(valeur))
      throw new BadRequestException('La date s’écrit AAAA-MM-JJ.');
    return valeur;
  }

  private vueReleve(l: ReleveSelection): LigneReleveVue {
    return {
      id: l.id,
      date: isoJour(l.date),
      libelle: l.libelle,
      reference: l.reference,
      montant: Number(l.montant),
      statutFinances: l.statut,
      motifFinances: l.motifIgnore,
      pointage: l.pointage && {
        ligneId: l.pointage.ligneId,
        mode: l.pointage.mode,
        date: isoJour(l.pointage.ligne.piece.date),
      },
    };
  }

  private vueEcriture(e: EcritureSelection): EcritureVue {
    return {
      id: e.id,
      date: isoJour(e.piece.date),
      pieceId: e.piece.id,
      piece:
        e.piece.numero === null
          ? null
          : numeroPiece(
              e.piece.journal.code,
              e.piece.exercice.code,
              e.piece.numero,
            ),
      journal: e.piece.journal.code,
      libelle: e.libelle,
      reference: e.piece.reference,
      montant: Number(e.debit) - Number(e.credit),
      pointage: e.pointage && {
        releveLigneId: e.pointage.releveLigneId,
        mode: e.pointage.mode,
        date: isoJour(e.pointage.releveLigne.date),
      },
    };
  }

  private vueEtat(e: {
    id: string;
    au: Date;
    compteNumero: string;
    soldeReleve: Prisma.Decimal;
    soldeComptable: Prisma.Decimal;
    ecrituresEnAttente: Prisma.Decimal;
    releveNonComptabilise: Prisma.Decimal;
    ecart: Prisma.Decimal;
    createdAt: Date;
  }) {
    return {
      id: e.id,
      au: isoJour(e.au),
      compteNumero: e.compteNumero,
      soldeReleve: Number(e.soldeReleve),
      soldeComptable: Number(e.soldeComptable),
      ecrituresEnAttente: Number(e.ecrituresEnAttente),
      releveNonComptabilise: Number(e.releveNonComptabilise),
      ecart: Number(e.ecart),
      enregistreLe: e.createdAt.toISOString(),
    };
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
      entityType: 'RapprochementBancaire',
      entityId,
      newValue: valeur,
    });
  }
}

const SELECTION_RELEVE = {
  id: true,
  date: true,
  libelle: true,
  reference: true,
  montant: true,
  statut: true,
  motifIgnore: true,
  importeLe: true,
  pointage: {
    select: {
      ligneId: true,
      mode: true,
      ligne: { select: { piece: { select: { date: true } } } },
    },
  },
} satisfies Prisma.ReleveLigneSelect;

const SELECTION_ECRITURE = {
  id: true,
  libelle: true,
  debit: true,
  credit: true,
  piece: {
    select: {
      id: true,
      date: true,
      numero: true,
      reference: true,
      journal: { select: { code: true } },
      exercice: { select: { code: true } },
    },
  },
  pointage: {
    select: {
      releveLigneId: true,
      mode: true,
      releveLigne: { select: { date: true } },
    },
  },
} satisfies Prisma.LigneEcritureSelect;

type ReleveSelection = Prisma.ReleveLigneGetPayload<{
  select: typeof SELECTION_RELEVE;
}>;
type EcritureSelection = Prisma.LigneEcritureGetPayload<{
  select: typeof SELECTION_ECRITURE;
}>;
