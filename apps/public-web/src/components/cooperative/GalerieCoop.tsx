import { useState } from 'react';
import { Expand } from 'lucide-react';
import type { PhotoCoop } from '../../types/cooperative';
import { MediaImage } from '../ui/MediaImage';
import { PhotoLightbox } from '../ui/PhotoLightbox';

interface GalerieCoopProps {
  photos: PhotoCoop[];
  /** Ce que montrent les photos (« Site de Diender »), pour leur texte alternatif. */
  sujet: string;
}

/** Grande photo, vignettes dessous ; un clic ouvre le plein écran, qui se feuillette au doigt ou au clavier. */
export function GalerieCoop({ photos, sujet }: GalerieCoopProps) {
  const [active, setActive] = useState(0);
  const [pleinEcran, setPleinEcran] = useState(false);
  const alt = (photo: PhotoCoop, index: number) => photo.legende || `${sujet} — photo ${index + 1} sur ${photos.length}`;

  if (photos.length === 0) {
    return <MediaImage src={null} alt={sujet} className="aspect-[16/10] w-full rounded-2xl" fallbackLabel="Photos à venir" />;
  }
  const courante = photos[Math.min(active, photos.length - 1)];

  return (
    <div className="flex flex-col gap-3">
      <button
        type="button"
        onClick={() => setPleinEcran(true)}
        className="group relative block overflow-hidden rounded-2xl"
        aria-label="Voir les photos en plein écran"
      >
        <MediaImage src={courante.url} alt={alt(courante, active)} className="aspect-[16/10] w-full object-cover" loading="eager" sizes="(min-width: 1024px) 60vw, 100vw" />
        <span className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-full bg-black/60 px-3 py-1.5 text-xs font-semibold text-white">
          <Expand className="h-3.5 w-3.5" aria-hidden="true" />
          {active + 1} / {photos.length}
        </span>
      </button>
      {courante.legende && <p className="text-sm text-mtm-muted">{courante.legende}</p>}
      {photos.length > 1 && (
        <ul className="grid grid-cols-5 gap-2" aria-label="Choisir une photo">
          {photos.map((photo, index) => (
            <li key={photo.id}>
              <button
                type="button"
                onClick={() => setActive(index)}
                aria-current={index === active}
                aria-label={`Afficher la photo ${index + 1}`}
                className={`block w-full overflow-hidden rounded-lg ring-2 transition ${index === active ? 'ring-mtm-primary' : 'ring-transparent opacity-80 hover:opacity-100'}`}
              >
                <MediaImage src={photo.url} alt="" aria-hidden className="aspect-square w-full object-cover" compact sizes="120px" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {pleinEcran && (
        <PhotoLightbox
          photos={photos.map((photo, index) => ({ src: photo.url, alt: alt(photo, index) }))}
          index={active}
          onIndexChange={setActive}
          onClose={() => setPleinEcran(false)}
          label={`Photos — ${sujet}`}
        />
      )}
    </div>
  );
}
