import { Link } from 'react-router-dom';
import { Check } from 'lucide-react';
import { ROUTES } from '../../routes';
import type { RealisationCoop } from '../../types/cooperative';
import { LIBELLES_STATUT_REALISATION } from '../../utils/cooperative';
import { MediaImage } from '../ui/MediaImage';

/** « 150 × 300 m² » : nombre de parcelles × superficie, comme dans la maquette. */
function parcellesDe(r: Pick<RealisationCoop, 'nombreParcelles' | 'surfaceParcelle'>): string {
  return [r.nombreParcelles !== null ? String(r.nombreParcelles) : null, r.surfaceParcelle].filter(Boolean).join(' × ') || '—';
}

/**
 * Le tableau des réalisations de la maquette (coopérative, site, parcelles, année, statut), puis jusqu'à trois photos
 * de terrain légendées. Chaque nom ouvre la fiche du projet (« Voir le projet », cahier des charges § 4.3).
 */
export function TableauRealisationsCoop({ realisations }: { realisations: RealisationCoop[] }) {
  const photos = realisations
    .flatMap((r) => r.photos.map((photo) => ({ ...photo, realisation: r })))
    .slice(0, 3);

  return (
    <div className="flex flex-col gap-4">
      <div className="overflow-x-auto rounded-md border border-mtm-border">
        <table className="w-full min-w-[520px] border-collapse text-[13px] [&_th]:whitespace-nowrap [&_th]:text-xs">
          <thead>
            <tr className="bg-mtm-primary-subtle text-left text-mtm-text">
              <th scope="col" className="border-b border-r border-mtm-border px-2 py-2 font-bold">Coopérative / Organisation</th>
              <th scope="col" className="border-b border-r border-mtm-border px-2 py-2 font-bold">Site / Localisation</th>
              <th scope="col" className="border-b border-r border-mtm-border px-2 py-2 text-center font-bold">Nombre de parcelles</th>
              <th scope="col" className="border-b border-r border-mtm-border px-2 py-2 text-center font-bold">Année</th>
              <th scope="col" className="border-b border-mtm-border px-2 py-2 text-center font-bold">Statut</th>
            </tr>
          </thead>
          <tbody>
            {realisations.map((r) => (
              <tr key={r.id} className="bg-mtm-surface">
                <td className="border-b border-r border-mtm-border px-2 py-2 font-bold text-mtm-text">
                  <Link to={ROUTES.cooperativeRealisation(r.slug)} className="hover:text-mtm-primary hover:underline" title="Voir le projet">
                    {r.nom}
                  </Link>
                </td>
                <td className="border-b border-r border-mtm-border px-2 py-2 text-mtm-text">{r.localisation ?? '—'}</td>
                <td className="whitespace-nowrap border-b border-r border-mtm-border px-2 py-2 text-center text-mtm-text">{parcellesDe(r)}</td>
                <td className="border-b border-r border-mtm-border px-2 py-2 text-center text-mtm-text">{r.annee ?? '—'}</td>
                <td className="border-b border-mtm-border px-2 py-2 text-center">
                  <span
                    className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-bold ${
                      r.statut === 'en_cours' ? 'bg-mtm-warning/10 text-mtm-warning' : 'bg-mtm-success/10 text-mtm-success'
                    }`}
                  >
                    <span className={`flex h-3.5 w-3.5 items-center justify-center rounded-sm text-white ${r.statut === 'en_cours' ? 'bg-mtm-warning' : 'bg-mtm-success'}`}>
                      <Check className="h-3 w-3" strokeWidth={3} aria-hidden="true" />
                    </span>
                    {LIBELLES_STATUT_REALISATION[r.statut]}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {photos.length > 0 && (
        <ul className="grid grid-cols-3 gap-2 sm:gap-3">
          {photos.map((photo) => (
            <li key={photo.id}>
              <Link to={ROUTES.cooperativeRealisation(photo.realisation.slug)} className="relative block overflow-hidden rounded-md">
                <MediaImage
                  src={photo.url}
                  alt={photo.legende ?? `Projet de ${photo.realisation.nom}`}
                  className="aspect-[4/3] w-full object-cover"
                  compact
                  sizes="(min-width: 1024px) 15vw, (min-width: 640px) 33vw, 100vw"
                />
                <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent px-1.5 pb-1.5 pt-5 text-center text-[10px] font-bold leading-tight text-white sm:text-xs">
                  {photo.legende ?? photo.realisation.nom}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
