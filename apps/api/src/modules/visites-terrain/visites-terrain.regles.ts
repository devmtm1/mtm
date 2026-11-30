/**
 * Visites de terrain : ce que l'équipe a constaté sur place, enregistré à son retour (constats, photos, vidéos courtes,
 * rapports). Les fiches sont internes : rien n'en est publié sur le site.
 */

export const MOTIFS_VISITE = [
  'premiere',
  'suivi',
  'contre_visite',
  'autre',
] as const;
export type MotifVisite = (typeof MOTIFS_VISITE)[number];

export const LIBELLES_MOTIF: Record<MotifVisite, string> = {
  premiere: 'Première visite',
  suivi: 'Visite de suivi',
  contre_visite: 'Contre-visite',
  autre: 'Autre',
};

export const CONCLUSIONS_VISITE = [
  'rien_a_signaler',
  'a_surveiller',
  'a_traiter',
] as const;
export type ConclusionVisite = (typeof CONCLUSIONS_VISITE)[number];

export const LIBELLES_CONCLUSION: Record<ConclusionVisite, string> = {
  rien_a_signaler: 'Rien à signaler',
  a_surveiller: 'À surveiller',
  a_traiter: 'À traiter',
};

export const ROLES_FICHIER = ['photo', 'video', 'document'] as const;
export type RoleFichierVisite = (typeof ROLES_FICHIER)[number];

/** Au-delà, une visite devient un dossier de reportage : on garde l'écran et le PDF lisibles. */
export const MAX_FICHIERS_PAR_VISITE = 60;
/** Photos reprises dans le compte rendu PDF (les premières, dans l'ordre d'ajout). */
export const MAX_PHOTOS_RAPPORT = 12;

/** Le type d'un fichier d'après son contenu déclaré : photo, vidéo, ou document (rapport PDF, Word…). */
export function roleDuFichier(mimetype: string): RoleFichierVisite {
  if (mimetype.startsWith('image/')) return 'photo';
  if (mimetype.startsWith('video/')) return 'video';
  return 'document';
}

/** « VT-2026-0007 » : le numéro de la visite suivante dans l'année, d'après la dernière référence attribuée. */
export function referenceSuivante(
  annee: number,
  derniere: string | null | undefined,
): string {
  const prefixe = `VT-${annee}-`;
  const rang =
    derniere && derniere.startsWith(prefixe)
      ? Number.parseInt(derniere.slice(prefixe.length), 10)
      : 0;
  const suivant = (Number.isFinite(rang) ? rang : 0) + 1;
  return `${prefixe}${String(suivant).padStart(4, '0')}`;
}

/** Une visite ne se date pas du futur (un jour de marge pour le fuseau) : on enregistre ce qui a été vu. */
export function dateVisiteValide(
  date: Date,
  maintenant: Date = new Date(),
): boolean {
  return date.getTime() <= maintenant.getTime() + 24 * 3_600_000;
}
