import { fetchRealisationCoop, fetchRealisationsCoop, fetchTerrainCoop, fetchTerrainsCoop } from '../api/cooperative';
import { useAsyncData } from './useAsyncData';

export function useRealisationsCoop() {
  return useAsyncData(fetchRealisationsCoop, []);
}

export function useTerrainsCoop() {
  return useAsyncData(fetchTerrainsCoop, []);
}

export function useRealisationCoop(slug: string | undefined) {
  return useAsyncData(() => (slug ? fetchRealisationCoop(slug) : Promise.reject(new Error('Adresse incomplète'))), [slug]);
}

export function useTerrainCoop(slug: string | undefined) {
  return useAsyncData(() => (slug ? fetchTerrainCoop(slug) : Promise.reject(new Error('Adresse incomplète'))), [slug]);
}
