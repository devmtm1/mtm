import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useSiteContact } from './useSiteContact';

const etat = vi.hoisted(() => ({ data: null as { key: string; content: string }[] | null }));
vi.mock('./useContentBlocks', () => ({
  useContentBlocks: () => ({ data: etat.data, loading: etat.data === null, error: null, refetch: () => undefined }),
}));

describe('useSiteContact', () => {
  afterEach(() => {
    window.localStorage.clear();
    etat.data = null;
  });

  it('reprend les coordonnées du back-office et les garde pour la visite suivante', () => {
    etat.data = [
      { key: 'contact.email', content: 'agence@exemple.sn' },
      { key: 'contact.adresse', content: 'Dakar, Sénégal' },
    ];
    const { result } = renderHook(() => useSiteContact());
    expect(result.current.email).toBe('agence@exemple.sn');
    expect(JSON.parse(window.localStorage.getItem('mtm.contact') ?? '{}')['contact.email']).toBe('agence@exemple.sn');
  });

  it('affiche les dernières coordonnées connues pendant le chargement, sans passer par les valeurs de repli', () => {
    window.localStorage.setItem('mtm.contact', JSON.stringify({ 'contact.email': 'agence@exemple.sn', autre: 'ignoré' }));
    etat.data = null;
    const { result } = renderHook(() => useSiteContact());
    expect(result.current.email).toBe('agence@exemple.sn');
  });

  it('ignore une mémoire illisible', () => {
    window.localStorage.setItem('mtm.contact', '{pas du json');
    const { result } = renderHook(() => useSiteContact());
    expect(result.current.email).toBeTruthy();
  });
});
