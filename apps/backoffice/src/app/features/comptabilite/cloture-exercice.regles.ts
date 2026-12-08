import { ecrireMontant, lireMontant } from './saisie.regles';

/** « Bénéfice de 500 000 F », « Perte de 30 000 F », « Résultat nul ». Le résultat est en francs. */
export function resultatEnClair(resultat: number): string {
  if (resultat === 0) return 'Résultat nul';
  const montant = ecrireMontant(Math.round(Math.abs(resultat) * 100));
  return `${resultat > 0 ? 'Bénéfice' : 'Perte'} de ${montant} F`;
}

/** Les comptes proposés pour affecter un bénéfice ou une perte (à confirmer par l'expert-comptable). */
export const COMPTES_AFFECTATION_BENEFICE = [
  { numero: '111', intitule: 'Réserve légale' },
  { numero: '1188', intitule: 'Réserves diverses' },
  { numero: '121', intitule: 'Report à nouveau créditeur' },
  { numero: '465', intitule: 'Associés, dividendes à payer' },
] as const;

export const COMPTES_AFFECTATION_PERTE = [
  { numero: '129', intitule: 'Report à nouveau débiteur' },
] as const;

export interface LigneAffectationSaisie {
  compteNumero: string;
  tiersCode: string;
  montant: string;
}

/** Ce qui est réparti, ce qui reste à répartir (en centimes), et si une saisie n'est pas un montant. */
export function bilanAffectation(
  resultat: number,
  lignes: readonly LigneAffectationSaisie[],
): { reparti: number; reste: number; illisible: boolean } {
  let reparti = 0;
  let illisible = false;
  for (const l of lignes) {
    const m = lireMontant(l.montant);
    if (m === null) illisible = true;
    else reparti += m;
  }
  return { reparti, reste: Math.round(Math.abs(resultat) * 100) - reparti, illisible };
}

/** La première proposition : tout le résultat en report à nouveau (créditeur ou débiteur). */
export function affectationProposee(resultat: number): LigneAffectationSaisie[] {
  if (resultat === 0) return [];
  return [
    {
      compteNumero: resultat > 0 ? '121' : '129',
      tiersCode: '',
      montant: ecrireMontant(Math.round(Math.abs(resultat) * 100)),
    },
  ];
}
