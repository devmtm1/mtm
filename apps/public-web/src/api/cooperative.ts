import { API_BASE_URL, apiClient } from './client';
import type { DemandeCooperativePayload, RealisationCoop, TerrainCoop } from '../types/cooperative';
import type { ContactResult } from '../types/contact';

export function fetchRealisationsCoop(): Promise<RealisationCoop[]> {
  return apiClient.get<RealisationCoop[]>('/cooperative/realisations');
}

export function fetchRealisationCoop(slug: string): Promise<RealisationCoop> {
  return apiClient.get<RealisationCoop>(`/cooperative/realisations/${encodeURIComponent(slug)}`);
}

export function fetchTerrainsCoop(): Promise<TerrainCoop[]> {
  return apiClient.get<TerrainCoop[]>('/cooperative/terrains');
}

export function fetchTerrainCoop(slug: string): Promise<TerrainCoop> {
  return apiClient.get<TerrainCoop>(`/cooperative/terrains/${encodeURIComponent(slug)}`);
}

/** Adresse de la fiche PDF d'un terrain : un simple lien, publique comme la fiche. */
export function urlFichePdf(slug: string): string {
  return `${API_BASE_URL}/cooperative/terrains/${encodeURIComponent(slug)}/fiche.pdf`;
}

/** Demande de partenariat : enregistrée pour l'équipe commerciale, avec accusé de réception par e-mail. */
export function sendDemandeCooperative(payload: DemandeCooperativePayload): Promise<ContactResult> {
  return apiClient.post<ContactResult>('/cooperative/demandes', payload);
}

/**
 * Compte un clic sur un bouton WhatsApp de la page (mesure des conversions, anonyme). Jamais bloquant : le lien
 * s'ouvre de toute façon, et une mesure perdue n'empêche rien.
 */
export function compterClicWhatsapp(offerId?: string): void {
  apiClient.post<void>('/cooperative/clics-whatsapp', offerId ? { offerId } : {}).catch(() => undefined);
}
