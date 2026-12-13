/**
 * Le paramétrage par défaut de MTM, sans base de données : les comptes, journaux, taxes, articles, comptes collectifs,
 * rattachements de trésorerie et règles de comptabilisation retenus le 13 décembre 2026 (questionnaire « Compta MTM : ce
 * qui reste à valider »). Les choix qui touchent les états financiers ou la fiscalité restent à confirmer par
 * l'expert-comptable avant la première clôture : ils sont marqués `aConfirmer`.
 *
 * Le paramétrage ne s'impose pas : il ne remplit que ce qui est vide et ne touche à rien de ce qui est déjà réglé. Il
 * ne crée pas non plus un sous-compte sous un compte qui sert déjà (écritures, journal, taxe, règle…), car ce compte
 * deviendrait un compte de total et cesserait de recevoir des écritures. Aucun taux de retenue à la source n'est fixé.
 */
import { REGLES } from './comptabilisation.regles';
import { parentDe } from './comptes.regles';
import { JOURNAUX_USUELS, SECTIONS_USUELLES } from './referentiels.regles';
import { TYPES_TIERS, type TypeTiers } from './tiers.regles';

/** Le jour où les choix par défaut ont été retenus. */
export const DATE_PARAMETRAGE_MTM = '2026-12-13';

export interface CompteMtm {
  numero: string;
  intitule: string;
  /** À confirmer par l'expert-comptable avant la clôture (états financiers ou fiscalité). */
  aConfirmer: boolean;
}

/** Les sous-comptes de MTM, à six chiffres. */
export const COMPTES_MTM: readonly CompteMtm[] = [
  {
    numero: '411110',
    intitule: 'Clients (ventes, missions, chantiers)',
    aConfirmer: false,
  },
  { numero: '411120', intitule: 'Locataires', aConfirmer: false },
  { numero: '473100', intitule: 'Mandants (propriétaires)', aConfirmer: true },
  { numero: '401100', intitule: 'Fournisseurs', aConfirmer: false },
  {
    numero: '401700',
    intitule: 'Fournisseurs, retenues de garantie',
    aConfirmer: false,
  },
  {
    numero: '421100',
    intitule: 'Personnel, avances et acomptes',
    aConfirmer: false,
  },
  {
    numero: '422100',
    intitule: 'Personnel, rémunérations dues',
    aConfirmer: false,
  },
  {
    numero: '165200',
    intitule: 'Cautionnements reçus des locataires',
    aConfirmer: true,
  },
  {
    numero: '706110',
    intitule: 'Honoraires de gestion locative',
    aConfirmer: true,
  },
  { numero: '706120', intitule: 'Missions de démarches', aConfirmer: true },
  {
    numero: '706130',
    intitule: 'Prestations de construction',
    aConfirmer: true,
  },
  {
    numero: '707200',
    intitule: 'Commissions sur ventes de terrains confiés',
    aConfirmer: true,
  },
  {
    numero: '443200',
    intitule: 'TVA facturée sur prestations de services',
    aConfirmer: true,
  },
  {
    numero: '445100',
    intitule: 'TVA récupérable sur immobilisations',
    aConfirmer: true,
  },
  {
    numero: '445200',
    intitule: 'TVA récupérable sur achats',
    aConfirmer: true,
  },
  {
    numero: '445400',
    intitule: 'TVA récupérable sur services extérieurs',
    aConfirmer: true,
  },
  { numero: '444100', intitule: 'État, TVA due', aConfirmer: true },
  {
    numero: '444900',
    intitule: 'État, crédit de TVA à reporter',
    aConfirmer: true,
  },
  {
    numero: '447200',
    intitule: 'Impôts retenus sur salaires',
    aConfirmer: true,
  },
  {
    numero: '447800',
    intitule: 'Autres impôts retenus à la source',
    aConfirmer: true,
  },
];

/** Le compte collectif de chaque type de tiers. */
export const COLLECTIFS_MTM: Readonly<Record<TypeTiers, string>> = {
  client: '411110',
  locataire: '411120',
  proprietaire: '473100',
  fournisseur: '401100',
  salarie: '422100',
};

export interface TaxeMtm {
  code: string;
  intitule: string;
  type: 'tva_collectee' | 'tva_deductible';
  taux: number;
  compteNumero: string;
}

/** La TVA à 18 % : collectée sur les services vendus, récupérable par nature. Aucune retenue à la source : pas de taux. */
export const TAXES_MTM: readonly TaxeMtm[] = [
  {
    code: 'TVA18',
    intitule: 'TVA 18 % sur prestations de services',
    type: 'tva_collectee',
    taux: 18,
    compteNumero: '443200',
  },
  {
    code: 'TVAD18A',
    intitule: 'TVA récupérable 18 % sur achats',
    type: 'tva_deductible',
    taux: 18,
    compteNumero: '445200',
  },
  {
    code: 'TVAD18S',
    intitule: 'TVA récupérable 18 % sur services extérieurs',
    type: 'tva_deductible',
    taux: 18,
    compteNumero: '445400',
  },
  {
    code: 'TVAD18I',
    intitule: 'TVA récupérable 18 % sur immobilisations',
    type: 'tva_deductible',
    taux: 18,
    compteNumero: '445100',
  },
];

export interface ArticleMtm {
  code: string;
  intitule: string;
  compteNumero: string;
  taxeCode: string;
  sectionCode: string;
}

/** Les prestations facturées, avec leur produit, leur TVA et leur activité. */
export const ARTICLES_MTM: readonly ArticleMtm[] = [
  {
    code: 'HONGES',
    intitule: 'Honoraires de gestion locative',
    compteNumero: '706110',
    taxeCode: 'TVA18',
    sectionCode: 'LOC',
  },
  {
    code: 'MISSION',
    intitule: 'Missions de démarches',
    compteNumero: '706120',
    taxeCode: 'TVA18',
    sectionCode: 'DEM',
  },
  {
    code: 'CONSTR',
    intitule: 'Prestations de construction',
    compteNumero: '706130',
    taxeCode: 'TVA18',
    sectionCode: 'CON',
  },
  {
    code: 'COMVTE',
    intitule: 'Commissions sur ventes de terrains confiés',
    compteNumero: '707200',
    taxeCode: 'TVA18',
    sectionCode: 'VEN',
  },
];

export interface RegleMtm {
  code: string;
  compteNumero: string;
  taxeCode?: string;
  journalCode?: string;
}

/** Les règles de comptabilisation dont le compte a été choisi. */
export const REGLES_MTM: readonly RegleMtm[] = [
  { code: 'honoraires_gestion', compteNumero: '706110', taxeCode: 'TVA18' },
  { code: 'commission_vente', compteNumero: '707200', taxeCode: 'TVA18' },
  {
    code: 'facture_mission',
    compteNumero: '706120',
    taxeCode: 'TVA18',
    journalCode: 'VT',
  },
  { code: 'paiement_chantier', compteNumero: '706130', taxeCode: 'TVA18' },
  { code: 'caution', compteNumero: '165200' },
  // La retenue sur caution va au compte du propriétaire (le compte collectif, sans tiers choisi : celui du bien).
  { code: 'caution_retenue', compteNumero: '473100' },
];

/** Les règles qui demandent un compte et qu'aucun choix ne couvre : elles restent à régler à l'écran. */
export const REGLES_SANS_CHOIX: readonly string[] = REGLES.filter(
  (r) => r.contrepartie && !REGLES_MTM.some((m) => m.code === r.code),
).map((r) => r.code);

/**
 * Le premier numéro proposé pour un compte de trésorerie de l'ERP, selon son type : 521100 et suivants pour les
 * banques, 552100 pour Wave, 552200 pour Orange Money, 571100 pour les caisses.
 */
export const TRESORERIE_MTM: Readonly<Record<string, string>> = {
  wave: '552100',
  orange_money: '552200',
  banque: '521100',
  caisse: '571100',
};

/** Wave avant Orange Money, pour que leurs journaux soient MM1 et MM2. */
const ORDRE_TRESORERIE = ['wave', 'orange_money', 'banque', 'caisse'];

/** Le nom du fournisseur des achats ponctuels. */
export const FOURNISSEUR_DIVERS = 'Fournisseurs divers';

// ------------------------------------------------------------------ planification

export type DomaineAction =
  | 'compte'
  | 'journal'
  | 'section'
  | 'taxe'
  | 'article'
  | 'collectif'
  | 'tresorerie'
  | 'regle'
  | 'fournisseur';

/** a_faire : sera fait ; deja_fait : rien à faire ; bloque : laissé tel quel, avec la raison. */
export type EtatAction = 'a_faire' | 'deja_fait' | 'bloque';

export interface ActionParametrage {
  domaine: DomaineAction;
  /** Ce qui est réglé : un numéro de compte, un code, un type de tiers, l'identifiant d'un compte de trésorerie. */
  cle: string;
  libelle: string;
  etat: EtatAction;
  raison?: string;
  /** Le compte visé (création, rattachement, règle, taxe, article). */
  compteNumero?: string;
  /** Pour un compte de trésorerie : le compte est-il à créer, ou existe-t-il déjà ? */
  creerCompte?: boolean;
  aConfirmer?: boolean;
}

export interface EtatParametrage {
  /** Les comptes du plan, avec leur statut. */
  comptes: ReadonlyMap<string, { statut: string }>;
  /** Les comptes qui servent déjà : écritures, journaux, taxes, articles, rattachements, collectifs, règles, biens. */
  utilises: ReadonlySet<string>;
  collectifs: Readonly<Partial<Record<TypeTiers, string>>>;
  journaux: ReadonlySet<string>;
  sections: ReadonlySet<string>;
  /** Les codes taxes, avec leur compte. */
  taxes: ReadonlyMap<string, string>;
  articles: ReadonlySet<string>;
  /** Les règles, avec ce qui y est réglé. */
  regles: ReadonlyMap<
    string,
    { compteNumero: string | null; taxeCode: string | null }
  >;
  tresorerie: ReadonlyArray<{
    id: string;
    code: string;
    nom: string;
    type: string;
    actif: boolean;
    compteNumero: string | null;
  }>;
  fournisseurDivers: boolean;
}

/** Le compte utilisé qui deviendrait un compte de total si l'on créait celui-ci dessous ; null s'il n'y en a pas. */
export function ancetreUtilise(
  numero: string,
  existants: ReadonlySet<string> | ReadonlyMap<string, unknown>,
  utilises: ReadonlySet<string>,
): string | null {
  for (let longueur = numero.length - 1; longueur >= 1; longueur--) {
    const prefixe = numero.slice(0, longueur);
    if (existants.has(prefixe) && utilises.has(prefixe)) return prefixe;
  }
  return null;
}

/**
 * Le premier numéro libre à partir de `base`, de dix en dix sans changer de compte parent (521100, 521110… 521190), ou
 * null s'il n'y en a plus.
 */
export function numeroLibre(
  base: string,
  pris: (numero: string) => boolean,
): string | null {
  const racine = base.slice(0, -2);
  const depart = Number(base.slice(-2));
  for (let n = depart; n <= 99; n += 10) {
    const numero = `${racine}${String(n).padStart(2, '0')}`;
    if (!pris(numero)) return numero;
  }
  return null;
}

/**
 * Ce que l'application du paramétrage ferait, dans l'ordre où elle le fait : comptes, journaux, sections, taxes,
 * articles, comptes collectifs, trésorerie, règles, fournisseur divers. Rien de ce qui est déjà réglé ne change.
 */
export function planifier(e: EtatParametrage): ActionParametrage[] {
  const actions: ActionParametrage[] = [];
  /** Les comptes qui existeront : ceux du plan, plus ceux que le paramétrage crée. */
  const prevus = new Map<string, { statut: string }>(e.comptes);
  /** Les comptes inutilisables, avec la raison. */
  const indisponibles = new Map<string, string>();

  const creerCompte = (
    numero: string,
    intitule: string,
    domaine: DomaineAction,
    cle: string,
    aConfirmer = false,
  ): ActionParametrage => {
    const existant = e.comptes.get(numero);
    if (existant) {
      if (existant.statut !== 'actif') {
        const raison = `Le compte ${numero} existe mais est en sommeil : réactivez-le dans le plan comptable.`;
        indisponibles.set(numero, raison);
        return {
          domaine,
          cle,
          libelle: `${numero} ${intitule}`,
          etat: 'bloque',
          raison,
          compteNumero: numero,
        };
      }
      return {
        domaine,
        cle,
        libelle: `${numero} ${intitule}`,
        etat: 'deja_fait',
        compteNumero: numero,
        aConfirmer,
      };
    }
    const parent = parentDe(numero, new Set(prevus.keys()));
    let raison: string | null = null;
    if (!parent) {
      raison = `Aucun compte du plan ne commence ${numero} : complétez le plan avec le référentiel SYSCOHADA.`;
    } else {
      const utilise = ancetreUtilise(numero, e.comptes, e.utilises);
      if (utilise) {
        raison = `Le compte ${utilise} sert déjà (écritures ou paramètres) : y créer ${numero} en ferait un compte de total. Choisissez le compte à l’écran.`;
      }
    }
    if (raison) {
      indisponibles.set(numero, raison);
      return {
        domaine,
        cle,
        libelle: `${numero} ${intitule}`,
        etat: 'bloque',
        raison,
        compteNumero: numero,
      };
    }
    prevus.set(numero, { statut: 'actif' });
    return {
      domaine,
      cle,
      libelle: `${numero} ${intitule}`,
      etat: 'a_faire',
      compteNumero: numero,
      creerCompte: true,
      aConfirmer,
    };
  };

  /** Le compte est-il là (ou prévu) et actif ? Sinon, la raison. */
  const compteDisponible = (numero: string): string | null => {
    if (indisponibles.has(numero)) return indisponibles.get(numero)!;
    const c = prevus.get(numero);
    if (!c) return `Le compte ${numero} n’existe pas dans le plan.`;
    if (c.statut !== 'actif') return `Le compte ${numero} est en sommeil.`;
    return null;
  };

  // 1. Les sous-comptes de MTM.
  for (const c of COMPTES_MTM) {
    actions.push(
      creerCompte(c.numero, c.intitule, 'compte', c.numero, c.aConfirmer),
    );
  }

  // 2. Les journaux et les sections usuels.
  for (const j of JOURNAUX_USUELS) {
    actions.push({
      domaine: 'journal',
      cle: j.code,
      libelle: `${j.code} ${j.intitule}`,
      etat: e.journaux.has(j.code) ? 'deja_fait' : 'a_faire',
    });
  }
  const journauxPrevus = new Set([
    ...e.journaux,
    ...JOURNAUX_USUELS.map((j) => j.code),
  ]);
  for (const s of SECTIONS_USUELLES) {
    actions.push({
      domaine: 'section',
      cle: s.code,
      libelle: `${s.code} ${s.intitule}`,
      etat: e.sections.has(s.code) ? 'deja_fait' : 'a_faire',
    });
  }
  const sectionsPrevues = new Set([
    ...e.sections,
    ...SECTIONS_USUELLES.map((s) => s.code),
  ]);

  // 3. Les taxes.
  const taxesPrevues = new Set(e.taxes.keys());
  for (const t of TAXES_MTM) {
    const base = {
      domaine: 'taxe' as const,
      cle: t.code,
      libelle: `${t.code} ${t.intitule}`,
      compteNumero: t.compteNumero,
      aConfirmer: true,
    };
    const actuel = e.taxes.get(t.code);
    if (actuel !== undefined) {
      actions.push(
        actuel === t.compteNumero
          ? { ...base, etat: 'deja_fait' }
          : {
              ...base,
              etat: 'deja_fait',
              raison: `Le code ${t.code} existe déjà sur le compte ${actuel} : laissé tel quel.`,
            },
      );
      continue;
    }
    const raison = compteDisponible(t.compteNumero);
    if (raison) {
      actions.push({ ...base, etat: 'bloque', raison });
      continue;
    }
    taxesPrevues.add(t.code);
    actions.push({ ...base, etat: 'a_faire' });
  }

  // 4. Les articles facturés.
  for (const a of ARTICLES_MTM) {
    const base = {
      domaine: 'article' as const,
      cle: a.code,
      libelle: `${a.code} ${a.intitule}`,
      compteNumero: a.compteNumero,
    };
    if (e.articles.has(a.code)) {
      actions.push({ ...base, etat: 'deja_fait' });
      continue;
    }
    const raison =
      compteDisponible(a.compteNumero) ??
      (taxesPrevues.has(a.taxeCode)
        ? null
        : `La taxe ${a.taxeCode} n’existe pas.`) ??
      (sectionsPrevues.has(a.sectionCode)
        ? null
        : `La section ${a.sectionCode} n’existe pas.`);
    actions.push(
      raison
        ? { ...base, etat: 'bloque', raison }
        : { ...base, etat: 'a_faire' },
    );
  }

  // 5. Les comptes collectifs des tiers.
  for (const type of TYPES_TIERS) {
    const numero = COLLECTIFS_MTM[type];
    const base = {
      domaine: 'collectif' as const,
      cle: type,
      libelle: `Tiers ${type} → ${numero}`,
      compteNumero: numero,
    };
    const actuel = e.collectifs[type];
    if (actuel) {
      actions.push(
        actuel === numero
          ? { ...base, etat: 'deja_fait' }
          : {
              ...base,
              etat: 'deja_fait',
              raison: `Déjà rattaché au compte ${actuel} : laissé tel quel.`,
            },
      );
      continue;
    }
    const raison = compteDisponible(numero);
    actions.push(
      raison
        ? { ...base, etat: 'bloque', raison }
        : { ...base, etat: 'a_faire' },
    );
  }

  // 6. Les caisses, banques et portefeuilles qui n'ont pas de compte.
  const suivis = new Set(
    e.tresorerie.map((t) => t.compteNumero).filter((n): n is string => !!n),
  );
  const aRattacher = e.tresorerie
    .filter((t) => t.actif && !t.compteNumero && TRESORERIE_MTM[t.type])
    .sort(
      (a, b) =>
        ORDRE_TRESORERIE.indexOf(a.type) - ORDRE_TRESORERIE.indexOf(b.type) ||
        a.code.localeCompare(b.code),
    );
  for (const t of aRattacher) {
    const base = { domaine: 'tresorerie' as const, cle: t.id };
    // Un numéro est pris s'il suit déjà une caisse, s'il est inutilisable, ou s'il existe sans pouvoir servir.
    const numero = numeroLibre(TRESORERIE_MTM[t.type], (n) => {
      if (suivis.has(n)) return true;
      const existant = prevus.get(n);
      if (existant) return existant.statut !== 'actif' || e.utilises.has(n);
      return (
        !!ancetreUtilise(n, e.comptes, e.utilises) ||
        !parentDe(n, new Set(prevus.keys()))
      );
    });
    if (!numero) {
      actions.push({
        ...base,
        libelle: `${t.nom} (${t.code})`,
        etat: 'bloque',
        raison: `Aucun numéro libre après ${TRESORERIE_MTM[t.type]} : choisissez le compte à l’écran.`,
      });
      continue;
    }
    const creer = !prevus.has(numero);
    if (creer) prevus.set(numero, { statut: 'actif' });
    suivis.add(numero);
    actions.push({
      ...base,
      libelle: `${t.nom} (${t.code}) → ${numero}`,
      etat: 'a_faire',
      compteNumero: numero,
      creerCompte: creer,
    });
  }

  // 7. Les règles de comptabilisation encore vides.
  for (const r of REGLES_MTM) {
    const definition = REGLES.find((d) => d.code === r.code);
    const base = {
      domaine: 'regle' as const,
      cle: r.code,
      libelle: `${definition?.intitule ?? r.code} → ${r.compteNumero}${r.taxeCode ? ` + ${r.taxeCode}` : ''}`,
      compteNumero: r.compteNumero,
      aConfirmer: true,
    };
    const actuelle = e.regles.get(r.code);
    if (actuelle?.compteNumero) {
      actions.push(
        actuelle.compteNumero === r.compteNumero
          ? { ...base, etat: 'deja_fait' }
          : {
              ...base,
              etat: 'deja_fait',
              raison: `Déjà réglée sur le compte ${actuelle.compteNumero} : laissée telle quelle.`,
            },
      );
      continue;
    }
    const raison =
      compteDisponible(r.compteNumero) ??
      (r.taxeCode && !actuelle?.taxeCode && !taxesPrevues.has(r.taxeCode)
        ? `La taxe ${r.taxeCode} n’existe pas.`
        : null) ??
      (r.journalCode && !journauxPrevus.has(r.journalCode)
        ? `Le journal ${r.journalCode} n’existe pas.`
        : null);
    actions.push(
      raison
        ? { ...base, etat: 'bloque', raison }
        : { ...base, etat: 'a_faire' },
    );
  }

  // 8. Le fournisseur des achats ponctuels.
  actions.push({
    domaine: 'fournisseur',
    cle: FOURNISSEUR_DIVERS,
    libelle: FOURNISSEUR_DIVERS,
    etat: e.fournisseurDivers ? 'deja_fait' : 'a_faire',
  });

  return actions;
}

/** Combien d'actions de chaque état. */
export function compter(actions: readonly { etat: string }[]) {
  const resume: Record<string, number> = {};
  for (const a of actions) resume[a.etat] = (resume[a.etat] ?? 0) + 1;
  return resume;
}
