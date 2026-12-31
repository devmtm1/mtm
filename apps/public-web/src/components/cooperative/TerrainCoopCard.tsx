import { Link } from 'react-router-dom';
import { ArrowRight, MapPin } from 'lucide-react';
import { ROUTES } from '../../routes';
import type { TerrainCoop } from '../../types/cooperative';
import { LIBELLES_DOCUMENT, LIBELLES_STATUT_TERRAIN } from '../../utils/cooperative';
import { formatMoney, groupDigits } from '../../utils/format';
import { MediaImage } from '../ui/MediaImage';

/**
 * Carte d'un site, au dessin de la maquette : photo avec le nom en surimpression, « 300 m² – Titre Foncier », prix
 * en rouge, bouton « Voir le site ». Le détail (galerie, conditions, PDF, demande d'offre) vit sur la fiche du site.
 */
export function TerrainCoopCard({ terrain }: { terrain: TerrainCoop }) {
  const lien = ROUTES.cooperativeTerrain(terrain.slug);
  const indisponible = terrain.statut === 'indisponible';
  return (
    <article className={`flex flex-col overflow-hidden rounded-lg border border-mtm-border bg-mtm-surface shadow-card transition-shadow hover:shadow-card-hover ${indisponible ? 'opacity-70' : ''}`}>
      <Link to={lien} className="relative block" aria-label={`Voir le site ${terrain.nom}`}>
        <MediaImage
          src={terrain.coverUrl}
          alt={`Site de ${terrain.nom}, ${terrain.region}`}
          className="aspect-[16/8] w-full object-cover"
          fallbackLabel="Photo à venir"
          compact
          sizes="(min-width: 1024px) 15vw, (min-width: 640px) 33vw, 100vw"
        />
        <span className="absolute inset-x-0 top-0 flex items-start gap-1 bg-gradient-to-b from-[#0a2142]/80 to-transparent px-2.5 pb-4 pt-2 text-[13px] font-bold leading-tight text-white">
          <MapPin className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{terrain.nom}</span>
        </span>
        {terrain.statut !== 'disponible' && (
          <span className="absolute bottom-2 right-2 rounded bg-white/95 px-1.5 py-0.5 text-[11px] font-bold text-mtm-warning">
            {LIBELLES_STATUT_TERRAIN[terrain.statut]}
          </span>
        )}
      </Link>
      <div className="flex flex-1 flex-col items-center gap-1 px-2 pb-3 pt-2.5 text-center">
        <p className="text-[13px] leading-snug text-mtm-text">
          {groupDigits(terrain.superficieParcelle)} m² – {LIBELLES_DOCUMENT[terrain.typeDocument]}
        </p>
        <p className="whitespace-nowrap font-display text-lg font-extrabold leading-tight text-mtm-accent">{formatMoney(terrain.prixIndicatif)}</p>
        <Link
          to={lien}
          className="mt-auto inline-flex items-center gap-1 rounded-md bg-mtm-accent px-3 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-mtm-accent-dark"
        >
          Voir le site
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
    </article>
  );
}
