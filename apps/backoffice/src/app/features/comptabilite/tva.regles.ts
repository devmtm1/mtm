import type { EtatTva } from '../../core/services/api/comptabilite-api.service';

/** Ce que le mois donne : la TVA à payer, un crédit à reporter, ou rien. */
export function resultatTva(s: EtatTva['synthese']): {
  libelle: string;
  montant: number;
  sens: 'due' | 'credit' | 'nul';
} {
  if (s.tvaDue > 0) return { libelle: 'TVA due', montant: s.tvaDue, sens: 'due' };
  if (s.creditAReporter > 0)
    return { libelle: 'Crédit de TVA à reporter', montant: s.creditAReporter, sens: 'credit' };
  return { libelle: 'Rien à payer ni à reporter', montant: 0, sens: 'nul' };
}

/** Ce qui empêche de liquider avec ces choix ; null s'ils conviennent. */
export function refusLiquidation(p: {
  journalId: string | null;
  compteDue: string | null;
  compteCredit: string | null;
  date: string;
  du: string;
  au: string;
}): string | null {
  if (!p.journalId) return 'Choisissez le journal des opérations diverses.';
  if (!p.compteDue || !p.compteCredit)
    return 'Choisissez le compte de la TVA due et celui du crédit de TVA à reporter.';
  if (p.compteDue === p.compteCredit)
    return 'La TVA due et le crédit de TVA vont sur deux comptes différents.';
  if ([p.compteDue, p.compteCredit].some((c) => /^44[357]/.test(c)))
    return 'Ni la TVA due ni le crédit ne vont sur un compte 443, 445 ou 447.';
  if (!p.date || p.date < p.du || p.date > p.au) return 'La liquidation se date dans le mois.';
  return null;
}
