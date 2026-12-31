import { RotateCcw, SlidersHorizontal } from 'lucide-react';
import type { TerrainCoop } from '../../types/cooperative';
import {
  FILTRES_VIDES,
  LIBELLES_DOCUMENT,
  LIBELLES_STATUT_TERRAIN,
  lieuxDu,
  nombreFiltresActifs,
  superficiesDu,
  type FiltresTerrains,
} from '../../utils/cooperative';
import { groupDigits } from '../../utils/format';
import { fieldInputClass } from '../ui/FormField';

interface FiltresTerrainsCoopProps {
  terrains: TerrainCoop[];
  filtres: FiltresTerrains;
  onChange: (filtres: FiltresTerrains) => void;
  resultats: number;
}

/** Les six critères du cahier des charges (§ 4.5), combinables, avec remise à zéro. */
export function FiltresTerrainsCoop({ terrains, filtres, onChange, resultats }: FiltresTerrainsCoopProps) {
  const set = <K extends keyof FiltresTerrains>(champ: K, valeur: FiltresTerrains[K]) => onChange({ ...filtres, [champ]: valeur });
  const actifs = nombreFiltresActifs(filtres);
  const label = 'mb-1 block text-xs font-semibold text-mtm-muted';

  return (
    <form
      role="search"
      aria-label="Filtrer les terrains"
      className="rounded-md border border-mtm-border bg-mtm-bg p-3"
      onSubmit={(event) => event.preventDefault()}
    >
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="inline-flex items-center gap-2 text-sm font-bold text-mtm-text">
          <SlidersHorizontal className="h-4 w-4 text-mtm-primary" aria-hidden="true" />
          Affiner la recherche
        </p>
        <p className="text-sm text-mtm-muted" aria-live="polite">
          {resultats} site{resultats > 1 ? 's' : ''}
        </p>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
        <div>
          <label htmlFor="coop-lieu" className={label}>Région ou localité</label>
          <input
            id="coop-lieu"
            list="coop-lieux"
            type="search"
            placeholder="Thiès, Diender…"
            className={fieldInputClass}
            value={filtres.lieu}
            onChange={(e) => set('lieu', e.target.value)}
          />
          <datalist id="coop-lieux">
            {lieuxDu(terrains).map((lieu) => (
              <option key={lieu} value={lieu} />
            ))}
          </datalist>
        </div>
        <div>
          <label htmlFor="coop-superficie" className={label}>Superficie par parcelle</label>
          <select id="coop-superficie" className={fieldInputClass} value={filtres.superficie} onChange={(e) => set('superficie', e.target.value)}>
            <option value="">Toutes</option>
            {superficiesDu(terrains).map((s) => (
              <option key={s} value={s}>
                {groupDigits(s)} m²
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="coop-budget" className={label}>Budget max. par parcelle (FCFA)</label>
          <input
            id="coop-budget"
            type="number"
            inputMode="numeric"
            min={0}
            step={500000}
            placeholder="Ex. 5000000"
            className={fieldInputClass}
            value={filtres.budget}
            onChange={(e) => set('budget', e.target.value)}
          />
        </div>
        <div>
          <label htmlFor="coop-document" className={label}>Document foncier</label>
          <select
            id="coop-document"
            className={fieldInputClass}
            value={filtres.typeDocument}
            onChange={(e) => set('typeDocument', e.target.value as FiltresTerrains['typeDocument'])}
          >
            <option value="">Titre Foncier ou Bail</option>
            {Object.entries(LIBELLES_DOCUMENT).map(([valeur, libelle]) => (
              <option key={valeur} value={valeur}>
                {libelle}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="coop-parcelles" className={label}>Parcelles recherchées</label>
          <input
            id="coop-parcelles"
            type="number"
            inputMode="numeric"
            min={1}
            placeholder="Ex. 100"
            className={fieldInputClass}
            value={filtres.parcelles}
            onChange={(e) => set('parcelles', e.target.value)}
          />
        </div>
        <div>
          <label htmlFor="coop-statut" className={label}>Disponibilité</label>
          <select
            id="coop-statut"
            className={fieldInputClass}
            value={filtres.statut}
            onChange={(e) => set('statut', e.target.value as FiltresTerrains['statut'])}
          >
            <option value="">Toutes</option>
            {Object.entries(LIBELLES_STATUT_TERRAIN).map(([valeur, libelle]) => (
              <option key={valeur} value={valeur}>
                {libelle}
              </option>
            ))}
          </select>
        </div>
      </div>
      {actifs > 0 && (
        <button
          type="button"
          onClick={() => onChange(FILTRES_VIDES)}
          className="mt-3 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-mtm-primary hover:underline"
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          Réinitialiser les filtres ({actifs})
        </button>
      )}
    </form>
  );
}
