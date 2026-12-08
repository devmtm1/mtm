/**
 * Règles des états comptables (étape 6) : journaux, grand livre, balance. Sans base de données : elles se testent
 * seules. Tous les montants sont en centimes entiers.
 *
 * Une balance se lit en trois paires de colonnes : ce qui était acquis avant la période (ouverture), ce qui a bougé
 * pendant la période (mouvements), et le solde à la fin. Chaque paire s'équilibre dès que les pièces le sont : c'est le
 * premier contrôle de toute comptabilité.
 */

export interface Sens {
  debit: number;
  credit: number;
}

/** Un solde se porte d'un seul côté : débiteur si le débit l'emporte, créditeur sinon. */
export function enSolde(debit: number, credit: number): Sens {
  const s = debit - credit;
  return s >= 0 ? { debit: s, credit: 0 } : { debit: 0, credit: -s };
}

/** Les mouvements d'un compte : avant la période, et pendant. */
export interface MouvementsCompte {
  cle: string;
  avantDebit: number;
  avantCredit: number;
  periodeDebit: number;
  periodeCredit: number;
}

export interface LigneBalance {
  cle: string;
  ouverture: Sens;
  mouvements: Sens;
  solde: Sens;
}

export function ligneBalance(m: MouvementsCompte): LigneBalance {
  const ouverture = enSolde(m.avantDebit, m.avantCredit);
  return {
    cle: m.cle,
    ouverture,
    mouvements: { debit: m.periodeDebit, credit: m.periodeCredit },
    solde: enSolde(
      m.avantDebit + m.periodeDebit,
      m.avantCredit + m.periodeCredit,
    ),
  };
}

export interface TotauxBalance {
  ouverture: Sens;
  mouvements: Sens;
  solde: Sens;
}

export function totauxBalance(
  lignes: readonly Omit<LigneBalance, 'cle'>[],
): TotauxBalance {
  const t: TotauxBalance = {
    ouverture: { debit: 0, credit: 0 },
    mouvements: { debit: 0, credit: 0 },
    solde: { debit: 0, credit: 0 },
  };
  for (const l of lignes) {
    for (const k of ['ouverture', 'mouvements', 'solde'] as const) {
      t[k].debit += l[k].debit;
      t[k].credit += l[k].credit;
    }
  }
  return t;
}

/** Ce qui déséquilibre la balance, colonne par colonne (vide : elle est juste). */
export function ecartsBalance(t: TotauxBalance): string[] {
  const noms = {
    ouverture: 'à l’ouverture',
    mouvements: 'dans les mouvements',
    solde: 'dans les soldes',
  } as const;
  return (['ouverture', 'mouvements', 'solde'] as const)
    .filter((k) => t[k].debit !== t[k].credit)
    .map((k) => noms[k]);
}

/** Les sous-totaux d'une balance générale, classe par classe (le premier chiffre du compte). */
export function sousTotauxParClasse(
  lignes: readonly LigneBalance[],
): Map<number, TotauxBalance> {
  const parClasse = new Map<number, LigneBalance[]>();
  for (const l of lignes) {
    const classe = Number(l.cle.charAt(0));
    parClasse.set(classe, [...(parClasse.get(classe) ?? []), l]);
  }
  return new Map(
    [...parClasse.entries()]
      .sort(([a], [b]) => a - b)
      .map(([c, ls]) => [c, totauxBalance(ls)]),
  );
}

/** Une écriture du grand livre, avant le calcul du solde progressif. */
export interface MouvementGrandLivre {
  debit: number;
  credit: number;
}

/**
 * Le solde ligne à ligne d'un compte : on part de ce qui était acquis avant la période (le report), et chaque écriture
 * s'y ajoute. Le solde est signé : positif débiteur, négatif créditeur.
 */
export function soldesProgressifs<T extends MouvementGrandLivre>(
  report: number,
  lignes: readonly T[],
): Array<T & { solde: number }> {
  let solde = report;
  return lignes.map((l) => {
    solde += l.debit - l.credit;
    return { ...l, solde };
  });
}

/** « 2026-11 » pour le centralisateur, qui totalise chaque journal mois par mois. */
export function moisDe(isoJour: string): string {
  return isoJour.slice(0, 7);
}

/** Les bornes d'un état : dans l'exercice, la fin après le début. */
export function erreurPeriodeEtat(
  du: Date,
  au: Date,
  exercice: { debut: Date; fin: Date; code: string },
): string | null {
  if (au < du) return 'La fin de la période précède son début.';
  if (du < exercice.debut || au > exercice.fin)
    return `La période sort de l’exercice ${exercice.code}.`;
  return null;
}

/** Le plus grand nombre de lignes qu'un grand livre ou un journal affiche d'un coup. */
export const LIGNES_MAX_ETAT = 5000;
