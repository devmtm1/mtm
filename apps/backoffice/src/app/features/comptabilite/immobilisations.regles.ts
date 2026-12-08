import type { StatutImmobilisation } from '../../core/services/api/comptabilite-api.service';

/** 60 → « 5 ans » ; 42 → « 3 ans et 6 mois » ; 8 → « 8 mois ». */
export function dureeEnLettres(mois: number | null): string {
  if (!mois) return 'ne s’amortit pas';
  const ans = Math.floor(mois / 12);
  const reste = mois % 12;
  const a = ans ? `${ans} an${ans > 1 ? 's' : ''}` : '';
  const m = reste ? `${reste} mois` : '';
  return a && m ? `${a} et ${m}` : a || m;
}

export const STATUTS_IMMOBILISATION: Record<StatutImmobilisation, string> = {
  en_service: 'En service',
  cedee: 'Cédée',
  rebut: 'Mise au rebut',
};

/** La dotation mensuelle d'une saisie, arrondie au franc, comme l'API la calcule ; 0 si elle ne s'amortit pas. */
export function dotationMensuelle(
  valeurOrigine: number,
  valeurResiduelle: number,
  dureeMois: number | null,
): number {
  const base = valeurOrigine - valeurResiduelle;
  if (!dureeMois || dureeMois <= 0 || base <= 0) return 0;
  return Math.round(base / dureeMois);
}

/**
 * Le résultat d'une cession : le prix moins la valeur nette au moment de la sortie (une plus-value si positif). La
 * valeur nette est une estimation : l'API complète d'abord les dotations jusqu'au mois de la sortie.
 */
export function resultatCession(prix: number, vnc: number): { montant: number; libelle: string } {
  const montant = prix - vnc;
  return {
    montant,
    libelle: montant > 0 ? 'Plus-value' : montant < 0 ? 'Moins-value' : 'Ni plus ni moins-value',
  };
}

/** Ce qui empêche la sortie ; null si elle peut partir. */
export function refusSortie(p: {
  type: 'cession' | 'rebut';
  date: string;
  dateAcquisition: string;
  prix: number | null;
  motif: string;
  journalId: string | null;
}): string | null {
  if (!p.journalId) return 'Choisissez le journal des opérations diverses.';
  if (!p.date) return 'Indiquez la date de la sortie.';
  if (p.date < p.dateAcquisition) return 'La sortie ne peut pas précéder l’acquisition.';
  if (p.type === 'cession' && (p.prix === null || p.prix < 0))
    return 'Indiquez le prix de cession (0 si le bien est donné).';
  if (!p.motif.trim()) return 'Dites pourquoi le bien sort.';
  return null;
}
