import { useMemo } from 'react';
import { fetchLocation, fetchLocationFilterOptions, fetchLocations } from '../api/locations';
import type { LocationFilters } from '../types/location';
import { useAsyncData } from './useAsyncData';

export function useLocationsCatalog(filters: LocationFilters) {
  const filtersKey = JSON.stringify(filters);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const stableFilters = useMemo(() => filters, [filtersKey]);

  return useAsyncData(() => fetchLocations(stableFilters), [stableFilters]);
}

export function useLocation(id: string | undefined) {
  return useAsyncData(() => {
    if (!id) return Promise.reject(new Error('Annonce introuvable'));
    return fetchLocation(id);
  }, [id]);
}

export function useLocationFilterOptions() {
  return useAsyncData(() => fetchLocationFilterOptions(), []);
}

/**
 * Les locations de l'accueil : celles mises à la une, et à défaut les dernières publiées. Sans ce repli, la section
 * disparaissait dès que personne n'avait coché « à la une », alors que l'accueil propose « Louer » en premier.
 */
export function useLocationsAccueil(pageSize = 6) {
  return useAsyncData(async () => {
    const aLaUne = await fetchLocations({ misEnAvant: true, pageSize });
    if (aLaUne.items.length > 0) return { items: aLaUne.items, aLaUne: true };
    const recentes = await fetchLocations({ pageSize });
    return { items: recentes.items, aLaUne: false };
  }, [pageSize]);
}
