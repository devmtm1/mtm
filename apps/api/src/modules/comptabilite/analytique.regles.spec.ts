import {
  estProduit,
  moisEntre,
  resultatPar,
  soldesDeGestion,
  total,
  type LigneAnalytique,
} from './analytique.regles';
import { rubriqueParDefaut } from './etats-financiers.regles';

const F = 100; // un franc, en centimes

const ligne = (
  numero: string,
  montant: number,
  section: string | null,
  mois = '2026-03',
  dossier: string | null = null,
): LigneAnalytique => ({
  numero,
  classe: Number(numero[0]),
  rubrique: rubriqueParDefaut(numero),
  section,
  mois,
  dossier,
  montant: montant * F,
});

describe('analytique', () => {
  const lignes = [
    ligne('7061', 1_000_000, 'LOC'), // honoraires de gestion locative
    ligne('7062', 600_000, 'VEN', '2026-04', 'vente:D1'), // une commission de vente
    ligne('6058', -400_000, 'CON', '2026-04', 'chantier:C1'), // une dépense de chantier
    ligne('7063', 250_000, 'DEM', '2026-05', 'mission:M1'),
    ligne('6222', -300_000, 'STR'), // le loyer du bureau
    ligne('6813', -120_000, null), // une dotation sans activité
    ligne('6222', 20_000, 'STR'), // un avoir sur le loyer : une charge en moins
  ];

  it('range un compte en produit ou en charge', () => {
    expect(estProduit('7061', rubriqueParDefaut('7061'))).toBe(true);
    expect(estProduit('6222', rubriqueParDefaut('6222'))).toBe(false);
    expect(estProduit('82', null)).toBe(true);
    expect(estProduit('81', null)).toBe(false);
  });

  it('additionne les résultats des activités pour retrouver le résultat total', () => {
    const parSection = resultatPar(lignes, (l) => l.section);
    const somme = [...parSection.values()].reduce((t, r) => t + r.resultat, 0);
    expect(somme).toBe(total(lignes).resultat);
    expect(total(lignes).resultat).toBe(1_050_000 * F);
    expect(parSection.get('STR')).toEqual({ produits: 0, charges: 280_000 * F, resultat: -280_000 * F });
    expect(parSection.get(null)?.resultat).toBe(-120_000 * F);
  });

  it('suit chaque dossier, le reste étant hors dossier', () => {
    const parDossier = resultatPar(lignes, (l) => l.dossier);
    expect(parDossier.get('chantier:C1')).toEqual({ produits: 0, charges: 400_000 * F, resultat: -400_000 * F });
    expect(parDossier.get('vente:D1')?.resultat).toBe(600_000 * F);
    const somme = [...parDossier.values()].reduce((t, r) => t + r.resultat, 0);
    expect(somme).toBe(total(lignes).resultat);
  });

  it('calcule les soldes de gestion, mois par mois et sur la période', () => {
    const tout = soldesDeGestion(lignes);
    expect(tout.get('XB')).toBe(1_850_000 * F);
    expect(tout.get('XI')).toBe(1_050_000 * F);
    const avril = soldesDeGestion(lignes.filter((l) => l.mois === '2026-04'));
    expect(avril.get('XB')).toBe(600_000 * F);
    expect(avril.get('XC')).toBe(200_000 * F);
    const mois = ['2026-03', '2026-04', '2026-05'].map((m) =>
      soldesDeGestion(lignes.filter((l) => l.mois === m)).get('XI') ?? 0,
    );
    expect(mois.reduce((a, b) => a + b, 0)).toBe(tout.get('XI'));
  });

  it('énumère les mois d’une période', () => {
    expect(moisEntre('2025-11-15', '2026-02-28')).toEqual(['2025-11', '2025-12', '2026-01', '2026-02']);
    expect(moisEntre('2026-01-01', '2026-01-31')).toEqual(['2026-01']);
  });
});
