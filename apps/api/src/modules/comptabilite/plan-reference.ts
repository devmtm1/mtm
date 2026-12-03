import { classeDe, parametresParDefaut } from './comptes.regles';
import { COMPLEMENTS_PLAN_SYSCOHADA } from './plan-syscohada.complements';
import { PLAN_SYSCOHADA_REVISE } from './plan-syscohada.data';

/** Le plan de référence complet : le plan d'ERPNext et les comptes qui lui manquaient. */
export const PLAN_DE_REFERENCE: ReadonlyArray<
  readonly [numero: string, intitule: string]
> = [...PLAN_SYSCOHADA_REVISE, ...COMPLEMENTS_PLAN_SYSCOHADA];

/** Un compte prêt à être enregistré, avec les réglages que son numéro lui donne par défaut. */
export interface CompteACreer {
  numero: string;
  intitule: string;
  classe: number;
  nature: string;
  collectif: boolean;
  lettrable: boolean;
  reportANouveau: string;
  origine: string;
  createdById?: string | null;
}

export function compteACreer(
  numero: string,
  intitule: string,
  origine: string,
  createdById: string | null = null,
): CompteACreer {
  return {
    numero,
    intitule,
    classe: classeDe(numero),
    ...parametresParDefaut(numero),
    origine,
    createdById,
  };
}

/** Le plan SYSCOHADA révisé de référence, prêt à charger : les comptes déjà présents ne sont jamais écrasés. */
export function comptesDuPlanDeReference(): CompteACreer[] {
  return PLAN_DE_REFERENCE.map(([numero, intitule]) =>
    compteACreer(numero, intitule, 'syscohada'),
  );
}
