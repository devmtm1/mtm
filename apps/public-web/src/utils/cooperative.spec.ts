import { describe, expect, it } from 'vitest';
import type { TerrainCoop } from '../types/cooperative';
import {
  DEMANDE_VIDE,
  FILTRES_VIDES,
  filtrerTerrains,
  lieuxDu,
  nombreFiltresActifs,
  superficiesDu,
  trierParDisponibilite,
  validateDemandeCooperative,
} from './cooperative';

function terrain(partiel: Partial<TerrainCoop>): TerrainCoop {
  return {
    id: partiel.slug ?? 'id',
    slug: 'site',
    nom: 'Site',
    region: 'Thiès',
    localisation: null,
    superficieParcelle: 300,
    superficieTotale: null,
    typeDocument: 'titre_foncier',
    prixIndicatif: 5_000_000,
    nombreParcelles: 50,
    modalitesPaiement: null,
    description: null,
    statut: 'disponible',
    coverUrl: null,
    photos: [],
    ...partiel,
  };
}

const ndayane = terrain({ slug: 'ndayane', nom: 'Ndayane – Petite Côte', region: 'Thiès', prixIndicatif: 5_500_000 });
const diender = terrain({ slug: 'diender', nom: 'Diender', region: 'Thiès', typeDocument: 'bail', prixIndicatif: 3_500_000, statut: 'option' });
const kounoune = terrain({ slug: 'kounoune', nom: 'Kounoune', region: 'Dakar', superficieParcelle: 225, prixIndicatif: null, nombreParcelles: null, statut: 'indisponible' });
const catalogue = [kounoune, diender, ndayane];

describe('filtrerTerrains', () => {
  it('sans critère, montre tout le catalogue', () => {
    expect(filtrerTerrains(catalogue, FILTRES_VIDES)).toHaveLength(3);
  });

  it('combine plusieurs critères', () => {
    const resultat = filtrerTerrains(catalogue, { ...FILTRES_VIDES, lieu: 'thies', typeDocument: 'bail' });
    expect(resultat.map((t) => t.slug)).toEqual(['diender']);
  });

  it('cherche la localité sans tenir compte des accents ni des majuscules', () => {
    expect(filtrerTerrains(catalogue, { ...FILTRES_VIDES, lieu: 'PETITE COTE' }).map((t) => t.slug)).toEqual(['ndayane']);
  });

  it('écarte un prix supérieur au budget, mais garde un prix « sur demande »', () => {
    const resultat = filtrerTerrains(catalogue, { ...FILTRES_VIDES, budget: '4000000' });
    expect(resultat.map((t) => t.slug)).toEqual(['kounoune', 'diender']);
  });

  it('écarte un site au nombre de parcelles connu et insuffisant', () => {
    const resultat = filtrerTerrains(catalogue, { ...FILTRES_VIDES, parcelles: '100' });
    expect(resultat.map((t) => t.slug)).toEqual(['kounoune']);
  });

  it('filtre par superficie et par disponibilité', () => {
    expect(filtrerTerrains(catalogue, { ...FILTRES_VIDES, superficie: '225' }).map((t) => t.slug)).toEqual(['kounoune']);
    expect(filtrerTerrains(catalogue, { ...FILTRES_VIDES, statut: 'disponible' }).map((t) => t.slug)).toEqual(['ndayane']);
  });

  it('compte les filtres actifs pour le bouton de remise à zéro', () => {
    expect(nombreFiltresActifs({ ...FILTRES_VIDES, lieu: 'Thiès', budget: '1' })).toBe(2);
  });
});

describe('options et ordre du catalogue', () => {
  it('liste régions et superficies sans doublon, dans l’ordre', () => {
    expect(lieuxDu(catalogue)).toEqual(['Dakar', 'Thiès']);
    expect(superficiesDu(catalogue)).toEqual([225, 300]);
  });

  it('met les sites disponibles en tête et les indisponibles à la fin', () => {
    expect(trierParDisponibilite(catalogue).map((t) => t.slug)).toEqual(['ndayane', 'diender', 'kounoune']);
  });
});

describe('validateDemandeCooperative', () => {
  it('exige de quoi rappeler et le consentement', () => {
    const erreurs = validateDemandeCooperative(DEMANDE_VIDE);
    expect(Object.keys(erreurs).filter((cle) => erreurs[cle])).toEqual(
      expect.arrayContaining(['nomCooperative', 'nomRepresentant', 'fonction', 'telephone', 'email', 'consentement']),
    );
  });

  it('accepte une demande complète', () => {
    const erreurs = validateDemandeCooperative({
      ...DEMANDE_VIDE,
      nomCooperative: 'Coopérative des enseignants',
      nomRepresentant: 'Awa Diop',
      fonction: 'Présidente',
      telephone: '+221 77 000 00 00',
      email: 'awa@exemple.sn',
      nombreMembres: '120',
      budgetParMembre: '4000000',
      consentement: true,
    });
    expect(Object.values(erreurs).filter(Boolean)).toEqual([]);
  });

  it('refuse un nombre de membres ou un budget mal saisi', () => {
    const erreurs = validateDemandeCooperative({ ...DEMANDE_VIDE, nombreMembres: '0', budgetParMembre: '4 000 000' });
    expect(erreurs.nombreMembres).toBeTruthy();
    expect(erreurs.budgetParMembre).toBeTruthy();
  });
});
