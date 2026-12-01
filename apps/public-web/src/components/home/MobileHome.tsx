import { useCallback, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ChevronRight,
  Expand,
  KeyRound,
  LandPlot,
  LayoutGrid,
  Search,
  SlidersHorizontal,
  Star,
  type LucideIcon,
} from 'lucide-react';
import { ROUTES } from '../../routes';
import { CATEGORIES_CATALOGUE, adresseCategorie } from '../../utils/categoriesCatalogue';
import { useTerrainsCatalog } from '../../hooks/useTerrainsCatalog';
import { useLocationsCatalog } from '../../hooks/useLocations';
import { FeaturedLocationsSection } from './FeaturedLocationsSection';
import { BoutonServices } from './BoutonServices';
import { useProgrammes } from '../../hooks/useProgrammes';
import { ProgrammeCard } from '../programmes/ProgrammeCard';
import { SEUIL_SECTION_PROGRAMMES } from '../../utils/programmes';
import { AppPropertyCard } from '../mobile/AppPropertyCard';
import { ServicesSheet } from '../mobile/ServicesSheet';
import { mergeRecent } from '../mobile/recent-properties';
import { Skeleton } from '../ui/Skeleton';
import { useHeroContent } from './hero-content';
import { HeroBackdrop } from './HeroBackdrop';
import { PromoBanner } from './PromoBanner';
import { useHeroPromotions } from '../../hooks/useHeroPromotions';
import { ServicesSection } from './ServicesSection';
import { UpcomingProjectsSection } from './UpcomingProjectsSection';
import { RealisationsPreviewSection } from './RealisationsPreviewSection';
import { VideosSection } from './VideosSection';
import { FeaturedProgrammesSection } from './FeaturedProgrammesSection';
import { TestimonialsSection } from './TestimonialsSection';
import { ContactCtaSection } from './ContactCtaSection';
import { Reveal } from '../ui/Reveal';

interface Category {
  label: string;
  to?: string;
  icon: LucideIcon;
  /** Teinte de l'icône, tirée de la palette de MTM. */
  tone: string;
  box: string;
  /** Catégorie mise en avant (la location) : carte cerclée de rouge. */
  mise?: boolean;
}

const CATEGORIES: Category[] = [
  // La location d'abord : c'est l'activité principale de MTM.
  { label: 'Location', to: ROUTES.locations, icon: KeyRound, tone: 'text-white', box: 'bg-mtm-accent', mise: true },
  // Les grandes surfaces : les terrains de plus de 500 m² (la règle est dans l'API, `categorie=hectares`).
  {
    label: CATEGORIES_CATALOGUE.hectares.libelle,
    to: adresseCategorie(ROUTES.catalog, 'hectares'),
    icon: Expand,
    tone: 'text-mtm-primary',
    box: 'bg-mtm-primary-subtle',
  },
  {
    label: CATEGORIES_CATALOGUE.terrains_villas.libelle,
    to: adresseCategorie(ROUTES.catalog, 'terrains_villas'),
    icon: LandPlot,
    tone: 'text-mtm-accent',
    box: 'bg-mtm-accent-subtle',
  },
  { label: 'Autres', icon: LayoutGrid, tone: 'text-mtm-primary-medium', box: 'bg-mtm-info-bg' },
];

/**
 * Accueil de l'application mobile : un visuel d'accueil avec la recherche, les
 * grandes catégories, puis les biens les plus récents — ventes et locations
 * mêlées — et les sections habituelles du site. Tout vient du catalogue et du
 * contenu administré au back-office.
 */
export function MobileHome() {
  const navigate = useNavigate();
  const { title } = useHeroContent();
  const { promotions, loading: promotionsLoading } = useHeroPromotions();
  const [query, setQuery] = useState('');
  const [othersOpen, setOthersOpen] = useState(false);
  const closeOthers = useCallback(() => setOthersOpen(false), []);

  // Cette rangée ne montre que les biens en vedette (mis en avant par MTM), ventes et locations.
  const terrainsFilters = useMemo(() => ({ misEnAvant: true, pageSize: 6 }), []);
  const locationsFilters = useMemo(() => ({ misEnAvant: true, pageSize: 6 }), []);
  const terrains = useTerrainsCatalog(terrainsFilters);
  const locations = useLocationsCatalog(locationsFilters);

  const recents = useMemo(
    () => mergeRecent(terrains.data?.items ?? [], locations.data?.items ?? []),
    [terrains.data, locations.data],
  );
  const loading = terrains.loading || locations.loading;
  // Sous trois lotissements publiés, ils ouvrent cette rangée au lieu d'avoir la leur (voir FeaturedProgrammesSection).
  const { data: tousProgrammes } = useProgrammes({});
  const programmes = (tousProgrammes ?? []).length < SEUIL_SECTION_PROGRAMMES ? (tousProgrammes ?? []) : [];
  const lotsDisponibles = (tousProgrammes ?? []).reduce((total, p) => total + p.lotsDisponibles, 0);

  function submit(event: FormEvent): void {
    event.preventDefault();
    const text = query.trim();
    navigate(text ? `${ROUTES.catalog}?search=${encodeURIComponent(text)}` : ROUTES.catalog);
  }

  return (
    <div className="pb-4">
      {/* Visuel d'accueil : la vidéo du site, le titre administré, et la recherche
          qui chevauche le bas de la carte. */}
      <section className="px-4 pt-3">
        <div className="relative">
          {/* Carte plus basse et moins chargée : la vidéo de MTM reste visible. Seul
              le bas est assombri, juste assez pour lire le titre. */}
          <div
            className={
              promotions.length > 0
                ? // Format des affiches (16/9), grands coins : le visuel de la publicité remplit tout le cadre.
                  'relative aspect-[16/9] w-full overflow-hidden rounded-[1.75rem] bg-mtm-primary-dark shadow-[0_12px_32px_rgba(26,73,116,0.22)]'
                : 'relative aspect-[16/9] w-full overflow-hidden rounded-3xl bg-[#0b2349] shadow-card'
            }
          >
            {promotions.length > 0 ? (
              // Publicités en ligne : elles remplacent la vidéo et le titre, qui
              // masqueraient les affiches (le titre reste lisible par les lecteurs d'écran).
              <>
                <h1 className="sr-only">{title}</h1>
                <PromoBanner promotions={promotions} variant="card" />
              </>
            ) : (
              // La vidéo est une affiche complète : on la montre en entier, sans titre ni voile par-dessus.
              <>
                <h1 className="sr-only">{title}</h1>
                <HeroBackdrop lecture={!promotionsLoading} contenue />
              </>
            )}
          </div>

          <form
            onSubmit={submit}
            role="search"
            aria-label="Recherche de biens"
            className={`flex items-center gap-2 rounded-full border border-mtm-border/70 bg-mtm-surface py-1.5 pl-4 pr-1.5 shadow-[0_10px_30px_rgba(31,41,55,0.18)] ${
              // La recherche passe sous la carte : elle ne cache ni l'affiche ni la vidéo.
              'mt-3'
            }`}
          >
            <Search className="h-[18px] w-[18px] shrink-0 text-mtm-muted" aria-hidden="true" />
            <input
              type="search"
              enterKeyHint="search"
              aria-label="Rechercher un bien"
              placeholder="Rechercher un bien…"
              className="h-9 min-w-0 flex-1 bg-transparent text-sm text-mtm-text placeholder:text-mtm-muted focus:outline-none"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <Link
              to={ROUTES.catalog}
              aria-label="Filtrer les biens"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-mtm-primary-subtle text-mtm-primary active:scale-90"
            >
              <SlidersHorizontal className="h-[18px] w-[18px]" aria-hidden="true" />
            </Link>
          </form>
        </div>
      </section>

      <div className="mt-5 px-4">
        <BoutonServices />
      </div>

      <ul className="mt-4 grid grid-cols-4 gap-3 px-4" aria-label="Catégories">
        {CATEGORIES.map(({ label, to, icon: Icon, tone, box, mise }) => {
          const inner = (
            <>
              <span className={`flex h-11 w-11 items-center justify-center rounded-xl ${box} ${tone}`}>
                <Icon className="h-[22px] w-[22px]" aria-hidden="true" />
              </span>
              <span className="text-center text-xs font-semibold leading-tight text-mtm-text">{label}</span>
            </>
          );
          const cls = `flex h-full w-full flex-col items-center gap-2 rounded-2xl border bg-mtm-surface px-1 py-3 shadow-card transition-transform active:scale-95 ${
            mise ? 'border-mtm-accent ring-1 ring-mtm-accent/40' : 'border-mtm-border/70'
          }`;
          return (
            <li key={label} className="flex">
              {to ? (
                <Link to={to} className={cls}>
                  {inner}
                </Link>
              ) : (
                <button type="button" className={cls} onClick={() => setOthersOpen(true)} aria-haspopup="dialog">
                  {inner}
                </button>
              )}
            </li>
          );
        })}
      </ul>

      {/* Les lotissements sont mis en avant : une grande carte, tant qu'il en reste à vendre. */}
      {tousProgrammes && tousProgrammes.length > 0 && (
        <Link
          to={ROUTES.lotissements}
          className="mx-4 mt-4 flex items-center gap-3 rounded-2xl bg-gradient-to-br from-mtm-primary to-mtm-primary-dark p-4 text-white shadow-card transition-transform active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mtm-primary"
        >
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/15">
            <LandPlot className="h-6 w-6" aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[11px] font-bold uppercase tracking-wider text-white/75">Lotissements</span>
            <span className="block font-display text-lg font-bold leading-tight">Choisissez votre lot</span>
            <span className="mt-0.5 block text-[13px] text-white/85">
              {lotsDisponibles} lot{lotsDisponibles > 1 ? 's' : ''} disponible{lotsDisponibles > 1 ? 's' : ''} dans {tousProgrammes.length} lotissement
              {tousProgrammes.length > 1 ? 's' : ''}
            </span>
          </span>
          <ChevronRight className="h-5 w-5 shrink-0 text-white/80" aria-hidden="true" />
        </Link>
      )}

      {/* Les locations à la une, tout en haut : c'est la première chose que voit un visiteur sur mobile. */}
      <div className="mt-2">
        <FeaturedLocationsSection />
      </div>

      <section className="mt-7" aria-labelledby="recents-title">
        <div className="flex items-center justify-between px-4">
          <h2 id="recents-title" className="flex items-center gap-2 font-display text-lg font-bold text-mtm-text">
            <Star className="h-5 w-5 fill-current text-mtm-accent" aria-hidden="true" />
            Biens en vedette
          </h2>
          <Link to={ROUTES.catalog} className="inline-flex items-center gap-0.5 text-[13px] font-semibold text-mtm-primary active:opacity-70">
            Voir tout
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        {loading && (
          <div className="mt-3 flex gap-3 overflow-hidden px-4" aria-hidden="true">
            {[0, 1].map((index) => (
              <div key={index} className="w-[72%] max-w-[17.5rem] shrink-0 overflow-hidden rounded-[1.4rem] border border-mtm-border/70 bg-mtm-surface">
                <Skeleton className="aspect-[3/2] w-full rounded-none" />
                <div className="space-y-2 p-3">
                  <Skeleton className="h-4 w-3/4" />
                  <Skeleton className="h-4 w-1/2" />
                </div>
              </div>
            ))}
          </div>
        )}

        {!loading && (recents.length > 0 || programmes.length > 0) && (
          <ul
            className="mt-3 flex snap-x snap-mandatory scroll-pl-4 gap-3 overflow-x-auto overscroll-x-contain px-4 pb-3 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            aria-label="Biens en vedette"
          >
            {programmes.map((programme) => (
              <li key={programme.id} className="w-[72%] max-w-[17.5rem] shrink-0 snap-start [&>a]:h-full">
                <ProgrammeCard programme={programme} compact />
              </li>
            ))}
            {recents.map((card) => (
              <li key={`${card.kind}-${card.id}`} className="w-[72%] max-w-[17.5rem] shrink-0 snap-start">
                <AppPropertyCard card={card} />
              </li>
            ))}
          </ul>
        )}

        {!loading && recents.length === 0 && programmes.length === 0 && (
          <p className="mx-4 mt-3 rounded-2xl border border-dashed border-mtm-border bg-mtm-surface p-5 text-center text-sm text-mtm-muted">
            Aucun bien en vedette pour le moment. Découvrez tous nos biens, ou contactez-nous pour connaître nos prochaines offres.
          </p>
        )}
      </section>

      <div className="mt-2">
        <Reveal>
          <FeaturedProgrammesSection />
        </Reveal>
        <Reveal>
          <VideosSection />
        </Reveal>
        <Reveal>
          <ServicesSection />
        </Reveal>
        <Reveal>
          <UpcomingProjectsSection />
        </Reveal>
        <Reveal>
          <RealisationsPreviewSection />
        </Reveal>
        <Reveal>
          <TestimonialsSection />
        </Reveal>
        <Reveal>
          <ContactCtaSection />
        </Reveal>
      </div>

      {othersOpen && <ServicesSheet title="Autres services" onClose={closeOthers} />}
    </div>
  );
}
