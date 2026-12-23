import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Location } from '../../types/location';
import { FeaturedLocationsSection } from './FeaturedLocationsSection';

const etat = vi.hoisted(() => ({
  items: [] as unknown[],
  aLaUne: true,
}));

vi.mock('../../hooks/useLocations', () => ({
  useLocationsAccueil: () => ({ data: { items: etat.items, aLaUne: etat.aLaUne }, loading: false, error: null }),
}));
vi.mock('../mobile/FavoriteButton', () => ({ FavoriteButton: () => null }));

function annonce(numero: number): Location {
  return {
    id: `loc-${numero}`,
    referenceInterne: `L-2026-000${numero}`,
    type: 'appartement',
    titre: `Annonce ${numero}`,
    description: null,
    commune: 'Dakar',
    region: 'Dakar',
    superficie: 60,
    loyerMensuel: 250000,
    charges: null,
    moisCaution: null,
    montantCaution: null,
    nombrePieces: 3,
    nombreChambres: 2,
    nombreSallesEau: 1,
    meuble: false,
    equipements: [],
    latitude: null,
    longitude: null,
    disponibleLe: null,
    misEnAvant: true,
    publieLe: null,
    medias: [],
    modeLocation: 'longue_duree',
    prixNuit: null,
    fraisMenage: null,
    nuitsMinimum: 1,
    capaciteVoyageurs: null,
    heureArrivee: null,
    heureDepart: null,
  };
}

function afficher() {
  render(
    <MemoryRouter>
      <FeaturedLocationsSection />
    </MemoryRouter>,
  );
}

describe('FeaturedLocationsSection', () => {
  beforeEach(() => {
    etat.items = [];
    etat.aLaUne = true;
  });

  it('présente les annonces mises à la une', () => {
    etat.items = [annonce(1), annonce(2), annonce(3)];
    afficher();
    expect(screen.getByRole('heading', { name: 'Locations à la une' })).toBeTruthy();
  });

  it('montre les dernières annonces quand aucune n’est à la une, plutôt que de disparaître', () => {
    etat.items = [annonce(1), annonce(2), annonce(3)];
    etat.aLaUne = false;
    afficher();
    expect(screen.getByRole('heading', { name: 'Nos dernières locations' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Locations à la une' })).toBeNull();
  });

  it('n’affiche que des rangées complètes de trois, sans étiquette « À la une » redondante', () => {
    etat.items = [annonce(1), annonce(2), annonce(3), annonce(4)];
    afficher();
    expect(screen.getAllByRole('link', { name: /^Annonce \d$/ })).toHaveLength(3);
    // Pas d'étiquette « À la une » répétée sur chaque carte : le titre de la section suffit.
    expect(screen.queryAllByText('À la une')).toHaveLength(0);
  });

  it('disparaît quand aucune annonce n’est publiée', () => {
    etat.items = [];
    afficher();
    expect(screen.queryByRole('heading', { name: 'Locations à la une' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Voir les locations' })).toBeNull();
    expect(screen.queryByText('Nos locations')).toBeNull();
  });

  it('invite les propriétaires à confier leur bien', () => {
    etat.items = [annonce(1), annonce(2), annonce(3)];
    afficher();
    expect(screen.getByRole('link', { name: 'Confier mon bien' })).toBeTruthy();
  });
});
