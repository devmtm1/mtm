/**
 * Règles des exercices et des périodes comptables (SYSCOHADA révisé), sans base de données : elles se testent seules.
 *
 * Un exercice va du premier jour d'un mois au dernier jour d'un mois (en principe du 1er janvier au 31 décembre) ; il est
 * découpé en périodes mensuelles. Les mois se clôturent dans l'ordre ; seul le dernier mois clôturé peut être rouvert.
 */

export const STATUTS_EXERCICE = ['ouvert', 'cloture'] as const;
export type StatutExercice = (typeof STATUTS_EXERCICE)[number];

export const STATUTS_PERIODE = ['ouverte', 'cloturee'] as const;
export type StatutPeriode = (typeof STATUTS_PERIODE)[number];

/** Durée normale d'un exercice. */
export const DUREE_NORMALE_MOIS = 12;
/** Durée la plus longue acceptée : un premier exercice peut être plus court ou plus long que douze mois. */
export const DUREE_MAX_MOIS = 18;

export const NOMS_MOIS = [
  'Janvier',
  'Février',
  'Mars',
  'Avril',
  'Mai',
  'Juin',
  'Juillet',
  'Août',
  'Septembre',
  'Octobre',
  'Novembre',
  'Décembre',
] as const;

export interface PeriodeAGenerer {
  numero: number;
  libelle: string;
  debut: Date;
  fin: Date;
}

/** Un jour du calendrier, à minuit UTC (les colonnes sont de type DATE : pas de fuseau horaire). */
export function jour(annee: number, mois: number, quantieme: number): Date {
  return new Date(Date.UTC(annee, mois, quantieme));
}

/** « 2026-01-31 » → la date, ou null si la saisie n'est pas un vrai jour du calendrier. */
export function lireJour(valeur: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valeur?.trim() ?? '');
  if (!m) return null;
  const [annee, mois, quantieme] = [
    Number(m[1]),
    Number(m[2]) - 1,
    Number(m[3]),
  ];
  const date = jour(annee, mois, quantieme);
  if (
    date.getUTCFullYear() !== annee ||
    date.getUTCMonth() !== mois ||
    date.getUTCDate() !== quantieme
  ) {
    return null;
  }
  return date;
}

/** La date du jour, sans l'heure. */
export function aujourdhui(maintenant = new Date()): Date {
  return jour(
    maintenant.getUTCFullYear(),
    maintenant.getUTCMonth(),
    maintenant.getUTCDate(),
  );
}

export function isoJour(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function dernierJourDuMois(annee: number, mois: number): Date {
  return jour(annee, mois + 1, 0);
}

/** Nombre de mois entiers couverts, du premier jour d'un mois au dernier jour d'un mois. */
export function nombreDeMois(debut: Date, fin: Date): number {
  return (
    (fin.getUTCFullYear() - debut.getUTCFullYear()) * 12 +
    (fin.getUTCMonth() - debut.getUTCMonth()) +
    1
  );
}

/** Ce qui empêche de créer l'exercice (null : les dates conviennent). */
export function erreurBornesExercice(debut: Date, fin: Date): string | null {
  if (debut.getUTCDate() !== 1) {
    return "Un exercice commence le premier jour d'un mois.";
  }
  const finAttendue = dernierJourDuMois(
    fin.getUTCFullYear(),
    fin.getUTCMonth(),
  );
  if (fin.getTime() !== finAttendue.getTime()) {
    return "Un exercice se termine le dernier jour d'un mois.";
  }
  if (fin <= debut) {
    return "La fin de l'exercice doit suivre son début.";
  }
  const mois = nombreDeMois(debut, fin);
  if (mois > DUREE_MAX_MOIS) {
    return `Un exercice dure au plus ${DUREE_MAX_MOIS} mois (celui-ci en compte ${mois}).`;
  }
  return null;
}

/** Les périodes mensuelles d'un exercice, numérotées à partir de 1. */
export function genererPeriodes(debut: Date, fin: Date): PeriodeAGenerer[] {
  const periodes: PeriodeAGenerer[] = [];
  const total = nombreDeMois(debut, fin);
  for (let i = 0; i < total; i++) {
    const annee =
      debut.getUTCFullYear() + Math.floor((debut.getUTCMonth() + i) / 12);
    const mois = (debut.getUTCMonth() + i) % 12;
    periodes.push({
      numero: i + 1,
      libelle: `${NOMS_MOIS[mois]} ${annee}`,
      debut: jour(annee, mois, 1),
      fin: dernierJourDuMois(annee, mois),
    });
  }
  return periodes;
}

/** « 2026 » pour un exercice sur une seule année, « 2026-2027 » à cheval sur deux. */
export function codeExercice(debut: Date, fin: Date): string {
  const a = debut.getUTCFullYear();
  const b = fin.getUTCFullYear();
  return a === b ? String(a) : `${a}-${b}`;
}

export function libelleExercice(debut: Date, fin: Date): string {
  return `Exercice ${codeExercice(debut, fin)}`;
}

export function seChevauchent(
  a: { debut: Date; fin: Date },
  b: { debut: Date; fin: Date },
): boolean {
  return a.debut <= b.fin && b.debut <= a.fin;
}

/**
 * L'exercice à proposer : celui qui suit le dernier (même durée normale, sans trou), ou l'année civile en cours s'il
 * n'y en a pas encore.
 */
export function propositionExercice(
  dernierFin: Date | null,
  maintenant = new Date(),
): { debut: Date; fin: Date } {
  if (!dernierFin) {
    const annee = aujourdhui(maintenant).getUTCFullYear();
    return { debut: jour(annee, 0, 1), fin: jour(annee, 11, 31) };
  }
  const debut = jour(
    dernierFin.getUTCFullYear(),
    dernierFin.getUTCMonth() + 1,
    1,
  );
  const fin = dernierJourDuMois(
    debut.getUTCFullYear(),
    debut.getUTCMonth() + DUREE_NORMALE_MOIS - 1,
  );
  return { debut, fin };
}

export interface PeriodeEtat {
  numero: number;
  statut: string;
  fin: Date;
}

/** Ce qui empêche de clôturer ce mois (null : il peut l'être). */
export function erreurCloturePeriode(
  periodes: PeriodeEtat[],
  numero: number,
  statutExercice: string,
  maintenant = new Date(),
): string | null {
  const periode = periodes.find((p) => p.numero === numero);
  if (!periode) return 'Ce mois ne fait pas partie de l’exercice.';
  if (statutExercice !== 'ouvert') return 'L’exercice est clôturé.';
  if (periode.statut === 'cloturee') return 'Ce mois est déjà clôturé.';
  if (periode.fin >= aujourdhui(maintenant)) {
    return 'Le mois n’est pas encore terminé : il se clôture à partir du lendemain de son dernier jour.';
  }
  const precedentOuvert = periodes
    .filter((p) => p.numero < numero && p.statut !== 'cloturee')
    .sort((a, b) => a.numero - b.numero)[0];
  if (precedentOuvert) {
    return 'Les mois se clôturent dans l’ordre : clôturez d’abord les mois précédents.';
  }
  return null;
}

/** Ce qui empêche de rouvrir ce mois (null : il peut l'être). Seul le dernier mois clôturé se rouvre. */
export function erreurReouverturePeriode(
  periodes: PeriodeEtat[],
  numero: number,
  statutExercice: string,
): string | null {
  const periode = periodes.find((p) => p.numero === numero);
  if (!periode) return 'Ce mois ne fait pas partie de l’exercice.';
  if (statutExercice !== 'ouvert')
    return 'L’exercice est clôturé : ses mois ne se rouvrent plus.';
  if (periode.statut !== 'cloturee') return 'Ce mois est déjà ouvert.';
  if (periodes.some((p) => p.numero > numero && p.statut === 'cloturee')) {
    return 'Rouvrez d’abord les mois suivants : seul le dernier mois clôturé peut être rouvert.';
  }
  return null;
}
