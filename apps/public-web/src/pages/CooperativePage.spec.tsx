import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RealisationCoop, TerrainCoop } from '../types/cooperative';
import { CooperativePage } from './CooperativePage';

vi.mock('../hooks/useSiteContact', () => ({
  useSiteContact: () => ({ whatsapp: '221780000000', telephone: '+221 78 000 00 00', email: 'contact@exemple.sn' }),
}));

vi.mock('../hooks/useContentBlocks', () => ({
  useContentBlocks: () => ({ data: [], loading: false, error: null }),
}));

const terrains: TerrainCoop[] = [
  {
    id: '11111111-1111-4111-8111-111111111111',
    slug: 'diender',
    nom: 'Diender',
    region: 'Thiès',
    localisation: null,
    superficieParcelle: 300,
    superficieTotale: null,
    typeDocument: 'bail',
    prixIndicatif: 3_500_000,
    nombreParcelles: 40,
    modalitesPaiement: null,
    description: null,
    statut: 'disponible',
    coverUrl: null,
    photos: [],
  },
  {
    id: '22222222-2222-4222-8222-222222222222',
    slug: 'kounoune',
    nom: 'Kounoune',
    region: 'Dakar',
    localisation: null,
    superficieParcelle: 225,
    superficieTotale: null,
    typeDocument: 'titre_foncier',
    prixIndicatif: null,
    nombreParcelles: null,
    modalitesPaiement: null,
    description: null,
    statut: 'disponible',
    coverUrl: null,
    photos: [],
  },
];
let realisations: RealisationCoop[] = [];
const envoyer = vi.fn();
const clic = vi.fn();

vi.mock('../api/cooperative', () => ({
  fetchTerrainsCoop: () => Promise.resolve(terrains),
  fetchRealisationsCoop: () => Promise.resolve(realisations),
  sendDemandeCooperative: (payload: unknown) => envoyer(payload),
  compterClicWhatsapp: (offerId?: string) => clic(offerId),
}));

function afficher() {
  render(
    <MemoryRouter>
      <CooperativePage />
    </MemoryRouter>,
  );
}

describe('CooperativePage', () => {
  beforeEach(() => {
    realisations = [];
    envoyer.mockReset();
    envoyer.mockResolvedValue({ success: true });
    clic.mockReset();
    Element.prototype.scrollIntoView = vi.fn();
  });

  it('présente la page, le catalogue et le formulaire', async () => {
    afficher();
    expect(screen.getByRole('heading', { level: 1, name: 'Coopérative d’Habitat' })).toBeTruthy();
    expect(screen.getByText('Nos services aux coopératives')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Nos produits disponibles pour les coopératives' })).toBeTruthy();
    expect(await screen.findByRole('link', { name: 'Voir le site Diender' })).toBeTruthy();
    expect(screen.getByText('Notre accompagnement pour votre coopérative')).toBeTruthy();
    // Pas de « Délibération » : seuls Titre Foncier et Bail sont commercialisés.
    expect(document.body.textContent).not.toMatch(/Délibération/);
    expect(screen.getByRole('form', { name: /Demande de partenariat/ })).toBeTruthy();
  });

  it('n’affiche aucune section de réalisations tant qu’aucune n’est publiée', async () => {
    afficher();
    await screen.findByRole('link', { name: 'Voir le site Diender' });
    expect(screen.queryByText('Nos réalisations avec des coopératives')).toBeNull();
    expect(screen.queryByRole('link', { name: 'Découvrir nos réalisations' })).toBeNull();
  });

  it('montre les réalisations publiées', async () => {
    realisations = [
      {
        id: 'r1',
        slug: 'cooperative-test',
        nom: 'Coopérative Test',
        annee: 2024,
        localisation: 'Diender',
        nombreParcelles: 150,
        surfaceParcelle: '300 m²',
        description: null,
        statut: 'livre',
        logoUrl: null,
        coverUrl: null,
        photos: [],
      },
    ];
    afficher();
    const ligne = (await screen.findByRole('link', { name: 'Coopérative Test' })).closest('tr') as HTMLElement;
    expect(within(ligne).getByRole('link', { name: 'Coopérative Test' }).getAttribute('href')).toBe('/cooperative-habitat/realisations/cooperative-test');
    expect(within(ligne).getByText('150 × 300 m²')).toBeTruthy();
    expect(within(ligne).getByText('Livré')).toBeTruthy();
  });

  it('filtre le catalogue depuis le bouton « Filtrer » et propose de réinitialiser', async () => {
    afficher();
    await screen.findByRole('link', { name: 'Voir le site Diender' });
    expect(screen.queryByLabelText('Document foncier')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Filtrer/ }));
    fireEvent.change(screen.getByLabelText('Document foncier'), { target: { value: 'titre_foncier' } });
    expect(screen.queryByRole('link', { name: 'Voir le site Diender' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Voir le site Kounoune' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Réinitialiser les filtres/ }));
    expect(screen.getByRole('link', { name: 'Voir le site Diender' })).toBeTruthy();
  });

  it('envoie une demande de partenariat depuis le formulaire', async () => {
    afficher();
    const formulaire = screen.getByRole('form', { name: /Demande de partenariat/ });
    const remplir = (label: RegExp, valeur: string) => fireEvent.change(within(formulaire).getByLabelText(label), { target: { value: valeur } });
    remplir(/Nom de la coopérative/, 'Coopérative des enseignants');
    remplir(/Nom et prénom/, 'Awa Diop');
    remplir(/^Fonction/, 'Présidente');
    remplir(/Téléphone ou WhatsApp/, '+221 77 000 00 00');
    remplir(/Adresse e-mail/, 'awa@exemple.sn');
    fireEvent.click(within(formulaire).getByRole('checkbox'));
    fireEvent.click(within(formulaire).getByRole('button', { name: 'Envoyer ma demande' }));

    await waitFor(() => expect(envoyer).toHaveBeenCalledTimes(1));
    expect(envoyer.mock.calls[0][0]).toMatchObject({ nomCooperative: 'Coopérative des enseignants', consentement: true });
    expect(await screen.findByText(/votre demande est bien enregistrée/)).toBeTruthy();
  });

  it('compte les clics sur WhatsApp', async () => {
    afficher();
    await screen.findByRole('link', { name: 'Voir le site Diender' });
    fireEvent.click(screen.getByRole('link', { name: /Demander une proposition pour votre coopérative/ }));
    fireEvent.click(screen.getByRole('link', { name: /Discuter sur WhatsApp/ }));
    expect(clic).toHaveBeenCalledTimes(2);
  });
});
