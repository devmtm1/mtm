import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { ConfidentialitePage, MentionsLegalesPage } from './LegalPages';

const blocs = vi.hoisted(() => ({ data: [] as { key: string; content: string }[] }));
vi.mock('../hooks/useContentBlocks', () => ({
  useContentBlocks: () => ({ data: blocs.data, loading: false, error: null, refetch: () => undefined }),
}));

vi.mock('../hooks/useSiteContact', () => ({
  useSiteContact: () => ({
    adresse: 'Dakar, Sénégal',
    telephone: '+221 78 000 00 00',
    telephones: ['780000000', '770000000'],
    email: 'contact@exemple.sn',
    whatsapp: '221780000000',
    whatsappDemarches: '221780000000',
  }),
}));

describe('pages légales', () => {
  it('les mentions légales affichent les coordonnées sans texte de chantier tant que l’identification manque', () => {
    blocs.data = [];
    render(
      <MemoryRouter>
        <MentionsLegalesPage />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { level: 1, name: 'Mentions légales' })).toBeTruthy();
    expect(screen.getByText(/contact@exemple\.sn/)).toBeTruthy();
    // Aucune donnée d'identification inventée, et aucun « à compléter » montré au public.
    expect(screen.queryByText(/à compléter/)).toBeNull();
    expect(screen.queryByText(/NINEA/)).toBeNull();
  });

  it('les mentions légales reprennent le NINEA, le RCCM et le directeur saisis au back-office', () => {
    blocs.data = [
      { key: 'legal.ninea', content: '0001234567' },
      { key: 'legal.rccm', content: 'SN-DKR-2020-B-0001' },
      { key: 'legal.directeur', content: 'Prénom Nom' },
    ];
    render(
      <MemoryRouter>
        <MentionsLegalesPage />
      </MemoryRouter>,
    );
    expect(screen.getByText(/NINEA : 0001234567/)).toBeTruthy();
    expect(screen.getByText(/RCCM : SN-DKR-2020-B-0001/)).toBeTruthy();
    expect(screen.getByText(/Directeur de la publication : Prénom Nom/)).toBeTruthy();
  });

  it('la politique de confidentialité nomme les droits et l’autorité de contrôle', () => {
    render(
      <MemoryRouter>
        <ConfidentialitePage />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { level: 1, name: /Confidentialité/ })).toBeTruthy();
    expect(screen.getByText(/Commission de protection des données personnelles/)).toBeTruthy();
  });
});
