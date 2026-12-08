/**
 * Reprise à la date de bascule (étape 10), sans base de données : lire la balance d'ouverture exportée de Sage ou
 * d'Excel, la contrôler ligne à ligne, et découper la reprise des opérations de l'ERP mois par mois.
 * Montants en centimes entiers.
 */
import { lireMontant } from '../finances/rapprochement.calculs';
import {
  erreurLigne,
  type CompteDeLigne,
  type ReferenceDeLigne,
} from './pieces.regles';
import {
  longueurFixeDuPlan,
  normaliserNumero,
  numeroSansRemplissage,
  type RejetImport,
} from './comptes.regles';

/** Un texte comparable : sans accents, en minuscules, espaces simples. */
export const sansAccents = (texte: string) =>
  texte
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

export interface ColonnesBalance {
  compte: number;
  tiers: number | null;
  section: number | null;
  debit: number | null;
  credit: number | null;
  solde: number | null;
}

/**
 * Les colonnes d'une balance, d'après son en-tête. Sage exporte les mouvements et les soldes : on lit les soldes quand
 * ils sont là (« Solde débiteur », « Solde créditeur »), sinon les colonnes « Débit » et « Crédit », ou une colonne
 * « Solde » signée (positive au débit). Null si l'en-tête ne permet pas de lire la balance.
 */
export function colonnesBalance(
  entete: readonly string[],
): ColonnesBalance | null {
  const e = entete.map((c) => sansAccents(c ?? ''));
  const trouver = (motif: RegExp) => {
    const i = e.findIndex((x) => motif.test(x));
    return i >= 0 ? i : null;
  };
  const compte = trouver(
    /^(n[°o]?\.?\s*(de\s*)?compte|numero( de compte)?|compte( general)?)$/,
  );
  if (compte === null) return null;
  const soldeDebit = trouver(/^solde (au )?debit(eur)?$/);
  const soldeCredit = trouver(/^solde (au )?credit(eur)?$/);
  const debit =
    soldeDebit ?? trouver(/^(debit|mouvements? debit(eur)?|total debit)$/);
  const credit =
    soldeCredit ?? trouver(/^(credit|mouvements? credit(eur)?|total credit)$/);
  const solde = trouver(/^solde$/);
  if ((debit === null || credit === null) && solde === null) return null;
  return {
    compte,
    tiers: trouver(/^((n[°o]?\.?\s*|code |compte )?tiers)$/),
    section: trouver(/^(section( analytique)?|code section)$/),
    debit: debit !== null && credit !== null ? debit : null,
    credit: debit !== null && credit !== null ? credit : null,
    solde: debit !== null && credit !== null ? null : solde,
  };
}

/** Ce que la lecture de la balance doit connaître du plan, du plan tiers et des sections. */
export interface ReferentielBalance {
  comptes: ReadonlyMap<string, CompteDeLigne>;
  /** Les tiers par code (CLI00001…). */
  tiers: ReadonlyMap<string, ReferenceDeLigne>;
  /** Les codes des tiers par intitulé sans accents ni majuscules : un tiers se reconnaît aussi à son nom. */
  tiersParNom: ReadonlyMap<string, readonly string[]>;
  sections: ReadonlyMap<string, ReferenceDeLigne>;
}

export interface LigneBalance {
  compteNumero: string;
  tiersCode: string | null;
  sectionCode: string | null;
  debit: number;
  credit: number;
}

export interface LectureBalance {
  lignesLues: number;
  lignes: LigneBalance[];
  rejets: RejetImport[];
  totaux: { debit: number; credit: number; ecart: number };
  /** Les numéros Sage à longueur fixe (40110000) sont lus sans leurs zéros. */
  longueurFixe: number | null;
}

/**
 * Lit une balance : une ligne par compte (et par tiers sur un compte de tiers), au débit ou au crédit. Les lignes de
 * total (« Total classe 4 ») et les lignes vides sont ignorées ; les lignes d'un même compte et d'un même tiers sont
 * regroupées ; un solde nul n'est pas écrit. Chaque ligne est contrôlée comme une ligne de pièce (compte de détail,
 * actif, tiers sur un compte de tiers, section exigée…) ; une ligne refusée l'est avec sa raison.
 */
export function lireBalance(
  lignes: readonly (readonly string[])[],
  ref: ReferentielBalance,
): LectureBalance {
  const vide: LectureBalance = {
    lignesLues: 0,
    lignes: [],
    rejets: [],
    totaux: { debit: 0, credit: 0, ecart: 0 },
    longueurFixe: null,
  };
  if (lignes.length === 0) return vide;
  const colonnes = colonnesBalance(lignes[0]);
  if (!colonnes) {
    return {
      ...vide,
      rejets: [
        {
          ligne: 1,
          valeur: lignes[0].join(' ; ').slice(0, 120),
          raison:
            'L’en-tête doit nommer la colonne du compte, et soit « Débit » et « Crédit » (ou « Solde débiteur » et « Solde créditeur »), soit « Solde ».',
        },
      ],
    };
  }
  const cellule = (c: readonly string[], i: number | null) =>
    i === null ? '' : (c[i] ?? '').trim();

  const lus: Array<{
    ligne: number;
    brut: string;
    numero: string;
    tiers: string;
    section: string;
    net: number;
  }> = [];
  const rejets: RejetImport[] = [];
  let lignesLues = 0;
  lignes.slice(1).forEach((c, index) => {
    const ligne = index + 2;
    const brut = cellule(c, colonnes.compte);
    if (!brut && c.every((x) => !(x ?? '').trim())) return;
    if (
      /^total/i.test(sansAccents(brut)) ||
      (!brut && c.some((x) => /total/i.test(x ?? '')))
    )
      return;
    lignesLues++;
    const numero = normaliserNumero(brut);
    if (!/^\d{1,20}$/.test(numero)) {
      rejets.push({
        ligne,
        valeur: brut,
        raison: 'Le numéro de compte n’est pas lisible.',
      });
      return;
    }
    let net: number | null;
    if (colonnes.solde !== null) {
      net = lireMontant(cellule(c, colonnes.solde) || '0');
    } else {
      const d = lireMontant(cellule(c, colonnes.debit) || '0');
      const cr = lireMontant(cellule(c, colonnes.credit) || '0');
      net = d === null || cr === null ? null : d - cr;
    }
    if (net === null) {
      rejets.push({
        ligne,
        valeur: brut,
        raison: 'Un montant n’est pas lisible.',
      });
      return;
    }
    lus.push({
      ligne,
      brut,
      numero,
      tiers: cellule(c, colonnes.tiers),
      section: cellule(c, colonnes.section).toUpperCase(),
      net: Math.round(net * 100),
    });
  });

  const longueurFixe = longueurFixeDuPlan(lus.map((l) => l.numero));
  const existants = new Set(ref.comptes.keys());
  const regroupees = new Map<
    string,
    LigneBalance & { ligne: number; net: number }
  >();
  for (const l of lus) {
    const numero =
      longueurFixe &&
      l.numero.length === longueurFixe &&
      !existants.has(l.numero)
        ? numeroSansRemplissage(l.numero, existants)
        : l.numero;
    let tiersCode: string | null = null;
    if (l.tiers) {
      const code = l.tiers.toUpperCase();
      if (ref.tiers.has(code)) tiersCode = code;
      else {
        const parNom = ref.tiersParNom.get(sansAccents(l.tiers)) ?? [];
        if (parNom.length === 1) tiersCode = parNom[0];
        else {
          rejets.push({
            ligne: l.ligne,
            valeur: l.tiers,
            raison:
              parNom.length > 1
                ? `Plusieurs tiers s’appellent « ${l.tiers} » : indiquez son code (CLI…, PRO…).`
                : `Le tiers « ${l.tiers} » n’est pas dans le plan tiers : créez-le, ou indiquez son code.`,
          });
          continue;
        }
      }
    }
    const cle = `${numero}|${tiersCode ?? ''}|${l.section}`;
    const deja = regroupees.get(cle);
    if (deja) deja.net += l.net;
    else
      regroupees.set(cle, {
        ligne: l.ligne,
        compteNumero: numero,
        tiersCode,
        sectionCode: l.section || null,
        debit: 0,
        credit: 0,
        net: l.net,
      });
  }

  const retenues: LigneBalance[] = [];
  for (const r of regroupees.values()) {
    if (r.net === 0) continue;
    const debit = r.net > 0 ? r.net : 0;
    const credit = r.net < 0 ? -r.net : 0;
    const erreur = erreurLigne({
      compteNumero: r.compteNumero,
      compte: ref.comptes.get(r.compteNumero) ?? null,
      tiersCode: r.tiersCode,
      tiers: r.tiersCode ? (ref.tiers.get(r.tiersCode) ?? null) : null,
      sectionCode: r.sectionCode,
      section: r.sectionCode ? (ref.sections.get(r.sectionCode) ?? null) : null,
      debit,
      credit,
    });
    if (erreur) {
      rejets.push({ ligne: r.ligne, valeur: r.compteNumero, raison: erreur });
      continue;
    }
    retenues.push({
      compteNumero: r.compteNumero,
      tiersCode: r.tiersCode,
      sectionCode: r.sectionCode,
      debit,
      credit,
    });
  }
  retenues.sort(
    (a, b) =>
      a.compteNumero.localeCompare(b.compteNumero) ||
      (a.tiersCode ?? '').localeCompare(b.tiersCode ?? ''),
  );
  rejets.sort((a, b) => a.ligne - b.ligne);
  const debit = retenues.reduce((t, l) => t + l.debit, 0);
  const credit = retenues.reduce((t, l) => t + l.credit, 0);
  return {
    lignesLues,
    lignes: retenues,
    rejets,
    totaux: { debit, credit, ecart: debit - credit },
    longueurFixe,
  };
}

const francs = (centimes: number) =>
  (centimes / 100).toLocaleString('fr-FR', { maximumFractionDigits: 2 });

/** Ce qui empêche de charger la balance (null : elle peut l'être). */
export function erreurBalance(b: LectureBalance): string | null {
  if (b.rejets.length > 0)
    return `${b.rejets.length} ligne(s) refusée(s) : corrigez le fichier ou les réglages, puis rechargez-le.`;
  if (b.lignes.length === 0) return 'La balance ne contient aucun solde.';
  if (b.totaux.ecart !== 0)
    return `La balance n’est pas équilibrée : ${francs(b.totaux.debit)} F au débit, ${francs(b.totaux.credit)} F au crédit (écart de ${francs(Math.abs(b.totaux.ecart))} F).`;
  return null;
}

/** Une date de bascule est le premier jour d'un mois (AAAA-MM-01). */
export function erreurDateBascule(date: string): string | null {
  if (!/^\d{4}-(0[1-9]|1[0-2])-01$/.test(date))
    return 'La date de bascule est le premier jour d’un mois (par exemple 2027-01-01).';
  return null;
}

/** Les mois de la reprise, de celui de la bascule à celui d'aujourd'hui inclus : « 2026-10 », « 2026-11 »… */
export function moisDeReprise(bascule: Date, aujourdhui: Date): string[] {
  const mois: string[] = [];
  let a = bascule.getUTCFullYear();
  let m = bascule.getUTCMonth();
  const finA = aujourdhui.getUTCFullYear();
  const finM = aujourdhui.getUTCMonth();
  while (a < finA || (a === finA && m <= finM)) {
    mois.push(`${a}-${String(m + 1).padStart(2, '0')}`);
    m++;
    if (m === 12) {
      m = 0;
      a++;
    }
  }
  return mois;
}

/** Le premier jour d'un mois « AAAA-MM » et le premier jour du suivant (borne exclue). */
export function bornesMois(mois: string): { debut: Date; fin: Date } {
  const [a, m] = mois.split('-').map(Number);
  return {
    debut: new Date(Date.UTC(a, m - 1, 1)),
    fin: new Date(Date.UTC(a, m, 1)),
  };
}

export interface ComptesMois {
  /** Opérations de l'ERP du mois sans événement comptable. */
  manquants: number;
  aTraiter: number;
  erreurs: number;
  /** Pièces proposées pour ce mois, encore au brouillard. */
  brouillard: number;
}

export type EtatMois = 'a_reprendre' | 'a_controler' | 'complet';

/**
 * L'état d'un mois de reprise : à reprendre tant qu'une opération n'a pas d'événement ; à contrôler tant qu'un
 * événement attend, est en erreur, ou que sa pièce est au brouillard ; complet sinon.
 */
export function etatMois(c: ComptesMois): EtatMois {
  if (c.manquants > 0) return 'a_reprendre';
  if (c.aTraiter > 0 || c.erreurs > 0 || c.brouillard > 0) return 'a_controler';
  return 'complet';
}
