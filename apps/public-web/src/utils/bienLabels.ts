import type { Terrain } from '../types/terrain';

/**
 * Nature des biens vendus par MTM. Le catalogue mêle parcelles nues et biens
 * bâtis : un visiteur doit lire « Villa » ou « Terrain », pas le code brut.
 */
const TYPE_BIEN_LABELS: Record<string, string> = {
  terrain: 'Terrain',
  villa: 'Villa',
  appartement: 'Appartement',
  studio: 'Studio',
  commerce: 'Local commercial',
  bureau: 'Bureau',
  autre: 'Autre bien',
};

export function typeBienLabel(value: string | null | undefined): string {
  if (!value) return 'Bien';
  return TYPE_BIEN_LABELS[value] ?? value.charAt(0).toUpperCase() + value.slice(1);
}

/** État d'un bien bâti, tel qu'annoncé à l'acheteur. */
const ETAT_BIEN_LABELS: Record<string, string> = {
  neuf: 'Neuf',
  bon_etat: 'Bon état',
  a_rafraichir: 'À rafraîchir',
  a_renover: 'À rénover',
};

export function etatBienLabel(value: string | null | undefined): string | null {
  if (!value) return null;
  return ETAT_BIEN_LABELS[value] ?? value;
}

/**
 * Usage prévu du sol. Le visiteur lit « Résidentiel », pas « residentiel ».
 */
const VOCATION_LABELS: Record<string, string> = {
  habitation: 'Habitation',
  residentiel: 'Résidentiel',
  commercial: 'Commercial',
  agricole: 'Agricole',
  touristique: 'Touristique',
  industriel: 'Industriel',
  mixte: 'Mixte',
  autre: 'Autre',
};

export function vocationLabel(value: string | null | undefined): string {
  if (!value) return '';
  return VOCATION_LABELS[value] ?? value.charAt(0).toUpperCase() + value.slice(1);
}

/**
 * Le bien est-il construit ? On le déduit de la présence de caractéristiques
 * du bâti plutôt que d'une liste de types tenue en double ici : l'API refuse
 * déjà ces champs sur une parcelle nue, et un type ajouté en Paramètres
 * s'affichera correctement sans toucher au site.
 */
export function estBienBati(
  bien: Pick<
    Terrain,
    'typeBien' | 'surfaceHabitable' | 'nombrePieces' | 'nombreChambres'
  >,
): boolean {
  if (bien.typeBien && bien.typeBien !== 'terrain') return true;
  return (
    bien.surfaceHabitable !== null ||
    bien.nombrePieces !== null ||
    bien.nombreChambres !== null
  );
}

/** Le bien avec son déterminant, pour un bouton ou un sujet de message : « ce terrain », « cette villa »… */
const CE_BIEN: Record<string, string> = {
  terrain: 'ce terrain',
  villa: 'cette villa',
  appartement: 'cet appartement',
  studio: 'ce studio',
  commerce: 'ce local',
  bureau: 'ce bureau',
};

export function ceBien(value: string | null | undefined): string {
  return (value && CE_BIEN[value]) || 'ce bien';
}

/** Le nom du bien pour un sujet de message : « le terrain », « la villa »… */
const LE_BIEN: Record<string, string> = {
  terrain: 'du terrain',
  villa: 'de la villa',
  appartement: 'de l’appartement',
  studio: 'du studio',
  commerce: 'du local',
  bureau: 'du bureau',
};

export function duBien(value: string | null | undefined): string {
  return (value && LE_BIEN[value]) || 'du bien';
}

const LE: Record<string, string> = {
  terrain: 'le terrain',
  villa: 'la villa',
  appartement: 'l’appartement',
  studio: 'le studio',
  commerce: 'le local',
  bureau: 'le bureau',
};

export function leBien(value: string | null | undefined): string {
  return (value && LE[value]) || 'le bien';
}
