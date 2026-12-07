import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type CompteGeneral } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import {
  lireTableur,
  MAX_TAILLE_IMPORT,
} from '../terrains/import/lecture-tableur';
import { parserCsv } from '../terrains/import/terrain-import';
import {
  CLASSES,
  LIBELLES_NATURE,
  erreurCreationCompte,
  erreurSuppressionCompte,
  lireLignesDuPlan,
  normaliserNumero,
  parentDe,
  type NatureCompte,
  type RejetImport,
  type StatutCompte,
} from './comptes.regles';
import type {
  CreerCompteDto,
  ListerComptesDto,
  ModifierCompteDto,
} from './dto/comptes.dto';
import { compteACreer, comptesDuPlanDeReference } from './plan-reference';
import {
  erreurRubrique,
  rubriqueEnClair,
  rubriqueParDefaut,
} from './etats-financiers.regles';

type Utilisateur = { id: string };

/** Un compte tel que l'écran l'affiche. */
export interface CompteVue {
  numero: string;
  intitule: string;
  classe: number;
  /** Nombre de chiffres : sert à l'indentation de la liste. */
  niveau: number;
  /** total : il a des sous-comptes ; detail : il reçoit les écritures. */
  type: 'total' | 'detail';
  nature: string;
  libelleNature: string;
  collectif: boolean;
  lettrable: boolean;
  reportANouveau: string;
  analytiqueObligatoire: boolean;
  /** La rubrique imposée par la fiche, ou null. */
  rubrique: string | null;
  /** Celle du référentiel, déduite du numéro (AN, BJ/DK…). */
  rubriqueReferentiel: string | null;
  statut: string;
  origine: string;
}

export interface RapportImport {
  appliquer: boolean;
  lignesLues: number;
  /** Plan Sage à numéros de longueur fixe (8 chiffres : 40110000 pour 4011), ou null. */
  longueurFixe: number | null;
  /** `ecrit` : le numéro tel qu'il figure dans le fichier, quand il a été lu sans ses zéros de remplissage. */
  aCreer: { numero: string; intitule: string; ecrit?: string }[];
  identiques: number;
  intitulesDifferents: {
    numero: string;
    actuel: string;
    fichier: string;
    ecrit?: string;
  }[];
  rejets: RejetImport[];
  /** Après application : ce qui a vraiment été fait. */
  crees: number;
  intitulesRemplaces: number;
}

const ORDRE = { numero: 'asc' } as const;

/** Les numéros qui ont au moins un sous-compte (comptes de total), calculés une fois par ensemble de numéros. */
const totauxCache = new WeakMap<ReadonlySet<string>, Set<string>>();
function totauxDe(tous: ReadonlySet<string>): Set<string> {
  let totaux = totauxCache.get(tous);
  if (!totaux) {
    totaux = new Set<string>();
    for (const numero of tous) {
      for (let longueur = 1; longueur < numero.length; longueur++) {
        const prefixe = numero.slice(0, longueur);
        if (tous.has(prefixe)) totaux.add(prefixe);
      }
    }
    totauxCache.set(tous, totaux);
  }
  return totaux;
}

/**
 * Le plan comptable général : comptes SYSCOHADA de référence, comptes créés par la comptabilité, plan du cabinet importé.
 * Rien ne se perd : un compte qui a servi se met en sommeil au lieu d'être supprimé, et chaque changement est tracé.
 */
@Injectable()
export class ComptesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Les neuf classes, avec le nombre de comptes de chacune. */
  async classes() {
    const comptes = await this.prisma.compteGeneral.groupBy({
      by: ['classe'],
      _count: { _all: true },
      _max: { updatedAt: true },
    });
    const sommeil = await this.prisma.compteGeneral.groupBy({
      by: ['classe'],
      where: { statut: 'sommeil' },
      _count: { _all: true },
    });
    return CLASSES.map((c) => {
      const groupe = comptes.find((x) => x.classe === c.numero);
      return {
        numero: c.numero,
        intitule: c.intitule,
        bilan: c.bilan,
        comptes: groupe?._count._all ?? 0,
        enSommeil: sommeil.find((x) => x.classe === c.numero)?._count._all ?? 0,
        /** La dernière modification d'un compte de la classe (création, réglage, mise en sommeil). */
        modifieeLe: groupe?._max.updatedAt?.toISOString() ?? null,
      };
    });
  }

  /** Les comptes d'une classe, ou ceux qui répondent à la recherche (numéro qui commence par…, ou mot de l'intitulé). */
  async lister(filtre: ListerComptesDto): Promise<CompteVue[]> {
    const q = filtre.q?.trim();
    const where: Prisma.CompteGeneralWhereInput = {};
    if (q) {
      const numero = normaliserNumero(q);
      where.OR = [
        ...(/^\d+$/.test(numero) ? [{ numero: { startsWith: numero } }] : []),
        { intitule: { contains: q, mode: 'insensitive' } },
      ];
    } else {
      where.classe = filtre.classe ?? 1;
    }
    if (!filtre.sommeil) where.statut = 'actif';
    const [comptes, tous] = await Promise.all([
      this.prisma.compteGeneral.findMany({ where, orderBy: ORDRE, take: 2000 }),
      this.numeros(),
    ]);
    return comptes.map((c) => this.vue(c, tous));
  }

  async detail(numero: string) {
    const compte = await this.prisma.compteGeneral.findUnique({
      where: { numero },
    });
    if (!compte)
      throw new NotFoundException(
        `Le compte ${numero} n’existe pas dans le plan.`,
      );
    const tous = await this.numeros();

    // Le chemin dans le plan : classe 4 › 47 › 473 › 4731.
    const ancetres: string[] = [];
    let parent = parentDe(numero, tous);
    while (parent) {
      ancetres.unshift(parent);
      parent = parentDe(parent, tous);
    }
    const [chemin, sousComptes] = await Promise.all([
      this.prisma.compteGeneral.findMany({
        where: { numero: { in: ancetres } },
        orderBy: ORDRE,
        select: { numero: true, intitule: true },
      }),
      this.prisma.compteGeneral.findMany({
        where: { numero: { startsWith: numero, not: numero } },
        orderBy: ORDRE,
      }),
    ]);
    // Seuls les sous-comptes directs : ceux dont le parent est ce compte.
    const directs = sousComptes.filter(
      (s) => parentDe(s.numero, tous) === numero,
    );
    const mouvemente = await this.estMouvemente(numero);

    return {
      ...this.vue(compte, tous),
      chemin,
      sousComptes: directs.map((s) => this.vue(s, tous)),
      mouvemente,
      peutEtreSupprime:
        erreurSuppressionCompte({
          numero,
          mouvemente,
          sousComptes: sousComptes.length,
        }) === null,
      creeLe: compte.createdAt.toISOString(),
      modifieLe: compte.updatedAt.toISOString(),
    };
  }

  async creer(dto: CreerCompteDto, user: Utilisateur) {
    const numero = normaliserNumero(dto.numero);
    const tous = await this.numeros();
    const erreur = erreurCreationCompte(numero, tous);
    if (erreur) {
      if (tous.has(numero)) throw new ConflictException(erreur);
      throw new BadRequestException(erreur);
    }
    const base = compteACreer(numero, dto.intitule.trim(), 'saisie', user.id);
    try {
      await this.prisma.compteGeneral.create({
        data: {
          ...base,
          nature: dto.nature ?? base.nature,
          collectif: dto.collectif ?? base.collectif,
          lettrable: dto.lettrable ?? base.lettrable,
          reportANouveau: dto.reportANouveau ?? base.reportANouveau,
          analytiqueObligatoire: dto.analytiqueObligatoire ?? false,
        },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(`Le compte ${numero} existe déjà.`);
      }
      throw error;
    }
    await this.audit.record({
      userId: user.id,
      action: 'comptabilite.compte.created',
      entityType: 'CompteGeneral',
      entityId: numero,
      newValue: { numero, intitule: dto.intitule.trim() },
    });
    return this.detail(numero);
  }

  async modifier(numero: string, dto: ModifierCompteDto, user: Utilisateur) {
    const actuel = await this.prisma.compteGeneral.findUnique({
      where: { numero },
    });
    if (!actuel)
      throw new NotFoundException(
        `Le compte ${numero} n’existe pas dans le plan.`,
      );
    if (numero.length === 1 && dto.statut === 'sommeil') {
      throw new BadRequestException(
        'Une classe du plan ne se met pas en sommeil.',
      );
    }
    let rubrique: string | null | undefined;
    if (dto.rubrique !== undefined) {
      rubrique = dto.rubrique.trim().toUpperCase() || null;
      const erreur = rubrique ? erreurRubrique(numero, rubrique) : null;
      if (erreur) throw new BadRequestException(erreur);
    }
    const donnees: Prisma.CompteGeneralUpdateInput = {
      intitule: dto.intitule?.trim(),
      nature: dto.nature,
      collectif: dto.collectif,
      lettrable: dto.lettrable,
      reportANouveau: dto.reportANouveau,
      analytiqueObligatoire: dto.analytiqueObligatoire,
      rubrique,
      statut: dto.statut,
    };
    const modifie = await this.prisma.compteGeneral.update({
      where: { numero },
      data: donnees,
    });

    const avant: Record<string, unknown> = {};
    const apres: Record<string, unknown> = {};
    for (const cle of Object.keys(donnees) as (keyof typeof donnees &
      keyof CompteGeneral)[]) {
      if (donnees[cle] === undefined) continue;
      const a = actuel[cle];
      const b = modifie[cle];
      if (a !== b) {
        avant[cle] = a;
        apres[cle] = b;
      }
    }
    if (Object.keys(apres).length > 0) {
      await this.audit.record({
        userId: user.id,
        action: 'comptabilite.compte.updated',
        entityType: 'CompteGeneral',
        entityId: numero,
        oldValue: avant,
        newValue: apres,
      });
    }
    return this.detail(numero);
  }

  async supprimer(numero: string, user: Utilisateur) {
    const compte = await this.prisma.compteGeneral.findUnique({
      where: { numero },
    });
    if (!compte)
      throw new NotFoundException(
        `Le compte ${numero} n’existe pas dans le plan.`,
      );
    const sousComptes = await this.prisma.compteGeneral.count({
      where: { numero: { startsWith: numero, not: numero } },
    });
    const erreur = erreurSuppressionCompte({
      numero,
      mouvemente: await this.estMouvemente(numero),
      sousComptes,
    });
    if (erreur) throw new BadRequestException(erreur);
    const usage = await this.usageDansLesParametres(numero);
    if (usage)
      throw new BadRequestException(
        `Le compte ${numero} sert ${usage} : changez ce réglage d’abord, ou mettez le compte en sommeil.`,
      );
    await this.prisma.compteGeneral.delete({ where: { numero } });
    await this.audit.record({
      userId: user.id,
      action: 'comptabilite.compte.deleted',
      entityType: 'CompteGeneral',
      entityId: numero,
      oldValue: { numero, intitule: compte.intitule },
    });
    return { supprime: numero };
  }

  /**
   * Importe un plan exporté de Sage ou d'Excel. Sans `appliquer`, rien n'est écrit : on voit ce qui serait créé, ce qui
   * existe déjà et les intitulés qui diffèrent. Rejouer le même fichier ne crée rien de plus.
   */
  async importer(
    fichier: { buffer: Buffer; originalname: string; size: number },
    options: { appliquer: boolean; remplacerIntitules: boolean },
    user: Utilisateur,
  ): Promise<RapportImport> {
    if (fichier.size > MAX_TAILLE_IMPORT) {
      throw new BadRequestException('Le fichier dépasse 5 Mo.');
    }
    const lignes = await this.lireFichier(fichier);
    const existants = await this.prisma.compteGeneral.findMany({
      select: { numero: true, intitule: true },
    });
    const parNumero = new Map(existants.map((c) => [c.numero, c.intitule]));
    const { comptes, rejets, longueurFixe } = lireLignesDuPlan(
      lignes,
      new Set(parNumero.keys()),
    );
    if (comptes.length === 0 && rejets.length === 0) {
      throw new BadRequestException('Le fichier ne contient aucun compte.');
    }
    // Un compte du fichier peut se ranger sous un compte du plan ou sous un autre compte du même fichier.
    const connus = new Set([
      ...parNumero.keys(),
      ...comptes.map((c) => c.numero),
    ]);

    const aCreer: RapportImport['aCreer'] = [];
    const intitulesDifferents: RapportImport['intitulesDifferents'] = [];
    let identiques = 0;
    for (const c of comptes) {
      const actuel = parNumero.get(c.numero);
      if (actuel === undefined) {
        if (
          c.numero.length > 1 &&
          !parentDe(c.numero, connus) &&
          !CLASSES.some((k) => String(k.numero) === c.numero)
        ) {
          rejets.push({
            ligne: c.ligne,
            valeur: c.numero,
            raison:
              'Aucun compte ne le commence : il ne se range nulle part dans le plan.',
          });
          continue;
        }
        aCreer.push({ numero: c.numero, intitule: c.intitule, ecrit: c.ecrit });
      } else if (actuel === c.intitule) {
        identiques++;
      } else {
        intitulesDifferents.push({
          numero: c.numero,
          actuel,
          fichier: c.intitule,
          ecrit: c.ecrit,
        });
      }
    }
    rejets.sort((a, b) => a.ligne - b.ligne);

    const rapport: RapportImport = {
      appliquer: options.appliquer,
      lignesLues: comptes.length + rejets.length,
      longueurFixe,
      aCreer,
      identiques,
      intitulesDifferents,
      rejets,
      crees: 0,
      intitulesRemplaces: 0,
    };
    if (!options.appliquer) return rapport;

    await this.prisma.$transaction(async (tx) => {
      const crees = await tx.compteGeneral.createMany({
        data: aCreer.map((c) =>
          compteACreer(c.numero, c.intitule, 'import', user.id),
        ),
        skipDuplicates: true,
      });
      rapport.crees = crees.count;
      if (options.remplacerIntitules) {
        for (const d of intitulesDifferents) {
          await tx.compteGeneral.update({
            where: { numero: d.numero },
            data: { intitule: d.fichier },
          });
        }
        rapport.intitulesRemplaces = intitulesDifferents.length;
      }
    });
    await this.audit.record({
      userId: user.id,
      action: 'comptabilite.plan.imported',
      entityType: 'CompteGeneral',
      newValue: {
        fichier: fichier.originalname,
        crees: rapport.crees,
        intitulesRemplaces: rapport.intitulesRemplaces,
        rejets: rejets.length,
      },
    });
    return rapport;
  }

  /**
   * Met en sommeil, ou réactive, un compte avec toute sa branche, pour ne garder à la saisie que les comptes dont MTM se
   * sert. En sommeil : le compte et tous ses sous-comptes (une classe, elle, reste active : seuls ses comptes s'endorment).
   * Réactivé : le compte, ses sous-comptes, et les comptes au-dessus de lui, pour qu'il ne soit pas rangé sous un compte
   * endormi.
   */
  async changerStatutBranche(
    numero: string,
    statut: StatutCompte,
    user: Utilisateur,
  ) {
    const compte = await this.prisma.compteGeneral.findUnique({
      where: { numero },
    });
    if (!compte)
      throw new NotFoundException(
        `Le compte ${numero} n’existe pas dans le plan.`,
      );
    const ancetres =
      statut === 'actif'
        ? Array.from({ length: numero.length - 1 }, (_, i) =>
            numero.slice(0, i + 1),
          )
        : [];
    const resultat = await this.prisma.compteGeneral.updateMany({
      where: {
        statut: { not: statut },
        OR: [
          {
            numero:
              statut === 'sommeil' && numero.length === 1
                ? { startsWith: numero, not: numero }
                : { startsWith: numero },
          },
          { numero: { in: ancetres } },
        ],
      },
      data: { statut },
    });
    if (resultat.count > 0) {
      await this.audit.record({
        userId: user.id,
        action:
          statut === 'sommeil'
            ? 'comptabilite.branche.sommeil'
            : 'comptabilite.branche.reactivee',
        entityType: 'CompteGeneral',
        entityId: numero,
        newValue: { numero, statut, comptes: resultat.count },
      });
    }
    return { numero, statut, modifies: resultat.count };
  }

  /** Ajoute les comptes du plan SYSCOHADA de référence qui manquent ; ne touche à aucun compte existant. */
  async completerAvecLeReferentiel(user: Utilisateur) {
    const resultat = await this.prisma.compteGeneral.createMany({
      data: comptesDuPlanDeReference(),
      skipDuplicates: true,
    });
    if (resultat.count > 0) {
      await this.audit.record({
        userId: user.id,
        action: 'comptabilite.plan.completed',
        entityType: 'CompteGeneral',
        newValue: { ajoutes: resultat.count },
      });
    }
    return { ajoutes: resultat.count };
  }

  // ------------------------------------------------------------------ outils

  /** Le compte a-t-il reçu des écritures, au brouillard ou validées ? Alors il ne se supprime pas : il se met en sommeil. */
  private async estMouvemente(numero: string): Promise<boolean> {
    const ligne = await this.prisma.ligneEcriture.findFirst({
      where: { compteNumero: numero },
      select: { id: true },
    });
    return ligne !== null;
  }

  /** Où le compte sert dans les paramètres de la comptabilité (« au journal BQ1 »), ou null. */
  private async usageDansLesParametres(numero: string): Promise<string | null> {
    const [journal, taxe, article, tresorerie, categorie, collectif, tiers] =
      await Promise.all([
        this.prisma.journalComptable.findFirst({
          where: { compteNumero: numero },
          select: { code: true },
        }),
        this.prisma.codeTaxe.findFirst({
          where: { compteNumero: numero },
          select: { code: true },
        }),
        this.prisma.articleComptable.findFirst({
          where: { compteNumero: numero },
          select: { code: true },
        }),
        this.prisma.compteTresorerie.findFirst({
          where: { compteGeneralNumero: numero },
          select: { nom: true },
        }),
        this.prisma.rattachementCategorie.findFirst({
          where: { compteNumero: numero },
          select: { categorie: true },
        }),
        this.prisma.collectifTiers.findFirst({
          where: { compteNumero: numero },
          select: { type: true },
        }),
        this.prisma.compteTiers.findFirst({
          where: { compteCollectifNumero: numero },
          select: { code: true },
        }),
      ]);
    if (journal) return `au journal ${journal.code}`;
    if (taxe) return `au code taxe ${taxe.code}`;
    if (article) return `à l’article ${article.code}`;
    if (tresorerie) return `au compte de trésorerie « ${tresorerie.nom} »`;
    if (categorie) return `à la catégorie « ${categorie.categorie} »`;
    if (collectif) return `de compte collectif aux tiers (${collectif.type})`;
    if (tiers) return `de compte collectif au tiers ${tiers.code}`;
    return null;
  }

  private async numeros(): Promise<Set<string>> {
    const tous = await this.prisma.compteGeneral.findMany({
      select: { numero: true },
    });
    return new Set(tous.map((c) => c.numero));
  }

  private vue(c: CompteGeneral, tous: ReadonlySet<string>): CompteVue {
    const aDesSousComptes = totauxDe(tous).has(c.numero);
    return {
      numero: c.numero,
      intitule: c.intitule,
      classe: c.classe,
      niveau: c.numero.length,
      type: aDesSousComptes ? 'total' : 'detail',
      nature: c.nature,
      libelleNature: LIBELLES_NATURE[c.nature as NatureCompte] ?? c.nature,
      collectif: c.collectif,
      lettrable: c.lettrable,
      reportANouveau: c.reportANouveau,
      analytiqueObligatoire: c.analytiqueObligatoire,
      rubrique: c.rubrique,
      rubriqueReferentiel: rubriqueEnClair(rubriqueParDefaut(c.numero)),
      statut: c.statut,
      origine: c.origine,
    };
  }

  private lireFichier(fichier: {
    buffer: Buffer;
    originalname: string;
  }): Promise<string[][]> {
    return lireFichierImport(fichier);
  }
}

/** Les lignes d'un fichier exporté de Sage ou d'Excel (.xlsx, .csv, .txt) : le plan comptable, la balance d'ouverture. */
export async function lireFichierImport(fichier: {
  buffer: Buffer;
  originalname: string;
}): Promise<string[][]> {
  const nom = fichier.originalname.toLowerCase();
  if (nom.endsWith('.csv') || nom.endsWith('.txt')) {
    // Sage exporte souvent en ANSI (Windows-1252) : si le texte n'est pas de l'UTF-8 valide, on le relit ainsi.
    let texte = fichier.buffer.toString('utf-8');
    if (texte.includes('�'))
      texte = new TextDecoder('windows-1252').decode(fichier.buffer);
    const lignes = parserCsv(texte);
    if (lignes.length > 5000) {
      throw new BadRequestException(
        'Le fichier compte plus de 5000 lignes : scindez-le.',
      );
    }
    return lignes;
  }
  const tableur = await lireTableur(fichier);
  return tableur.lignes;
}
