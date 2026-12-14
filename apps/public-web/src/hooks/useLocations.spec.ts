import { renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useLocationsAccueil } from './useLocations';

const appels = vi.hoisted(() => ({ filtres: [] as unknown[], aLaUne: [] as unknown[] }));
vi.mock('../api/locations', () => ({
  fetchLocations: (filtres: { misEnAvant?: boolean }) => {
    appels.filtres.push(filtres);
    const items = filtres.misEnAvant ? appels.aLaUne : [{ id: 'recente' }];
    return Promise.resolve({ items, total: items.length, page: 1, pageSize: 6 });
  },
  fetchLocation: vi.fn(),
  fetchLocationFilterOptions: vi.fn(),
}));

describe('useLocationsAccueil', () => {
  it('garde les annonces à la une quand il y en a', async () => {
    appels.filtres = [];
    appels.aLaUne = [{ id: 'une' }];
    const { result } = renderHook(() => useLocationsAccueil(6));
    await waitFor(() => expect(result.current.data).not.toBeNull());
    expect(result.current.data).toEqual({ items: [{ id: 'une' }], aLaUne: true });
    expect(appels.filtres).toHaveLength(1);
  });

  it('se replie sur les dernières annonces publiées', async () => {
    appels.filtres = [];
    appels.aLaUne = [];
    const { result } = renderHook(() => useLocationsAccueil(6));
    await waitFor(() => expect(result.current.data).not.toBeNull());
    expect(result.current.data).toEqual({ items: [{ id: 'recente' }], aLaUne: false });
  });
});
