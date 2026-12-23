/**
 * Emprise du Sénégal, avec une petite marge (Gambie et côtes comprises). Un point saisi hors de cette zone est presque
 * toujours une erreur de saisie (latitude et longitude inversées, signe oublié) : mieux vaut ne pas l'afficher que
 * placer un terrain au Tchad ou en mer.
 */
const SENEGAL = { latMin: 12.0, latMax: 16.9, lngMin: -17.8, lngMax: -11.2 };

export function dansLeSenegal(latitude: number | null | undefined, longitude: number | null | undefined): boolean {
  if (latitude === null || latitude === undefined || longitude === null || longitude === undefined) return false;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return false;
  return (
    latitude >= SENEGAL.latMin && latitude <= SENEGAL.latMax && longitude >= SENEGAL.lngMin && longitude <= SENEGAL.lngMax
  );
}
