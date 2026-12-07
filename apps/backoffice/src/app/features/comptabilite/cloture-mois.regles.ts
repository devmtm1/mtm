import type { ControleCloture } from '../../core/services/api/comptabilite-api.service';

/** Où en est la clôture (du mois, ou de l'exercice) : combien de contrôles au vert, et la phrase qui le dit. */
export function avancementCloture(
  controles: readonly Pick<ControleCloture, 'etat'>[],
  quoi = 'le mois',
): {
  verts: number;
  total: number;
  texte: string;
} {
  const total = controles.length;
  const verts = controles.filter((c) => c.etat !== 'bloquant').length;
  if (total === 0) return { verts, total, texte: '' };
  const reste = total - verts;
  return {
    verts,
    total,
    texte:
      reste === 0
        ? `Tous les contrôles sont au vert : ${quoi} peut être clôturé.`
        : `${verts} contrôle${verts > 1 ? 's' : ''} sur ${total} au vert ; ${reste} à régler avant de clôturer.`,
  };
}
