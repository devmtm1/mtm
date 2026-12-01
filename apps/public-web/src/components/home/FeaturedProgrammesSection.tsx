import { useProgrammes } from '../../hooks/useProgrammes';
import { ProgrammeCard } from '../programmes/ProgrammeCard';
import { SectionHeading } from '../ui/SectionHeading';
import { Link } from 'react-router-dom';
import { ArrowRight, LayoutGrid } from 'lucide-react';
import { SeeAllLink } from '../ui/SeeAllLink';
import { Carousel } from '../ui/Carousel';
import { ROUTES } from '../../routes';
import { SEUIL_SECTION_PROGRAMMES } from '../../utils/programmes';

/**
 * « Lotissements en cours » : les lotissements qui ont encore des lots à vendre, mis en avant dès le premier. Rien
 * n'apparaît quand il n'y en a pas : une section vide sur l'accueil ferait plus de tort qu'une section absente. Sous trois
 * cartes, une tuile « Tous les lotissements » complète la rangée, au lieu de laisser un vide.
 */
export function FeaturedProgrammesSection() {
  const { data } = useProgrammes({});
  const programmes = (data ?? []).slice(0, 6);
  if (programmes.length < Math.max(1, SEUIL_SECTION_PROGRAMMES)) return null;

  return (
    <section aria-label="Lotissements en cours" className="mx-auto max-w-6xl px-4 py-5 sm:px-6 sm:py-10 lg:py-14">
      <div className="flex items-end justify-between gap-4">
        <SectionHeading
          app
          eyebrow="Lotissements"
          title="Choisissez votre lot"
          description="Des terrains viabilisés vendus en lots, au même endroit, avec un titre contrôlé. Voyez ce qu’il reste."
        />
        <SeeAllLink to={ROUTES.lotissements} label="Tous les lotissements" />
      </div>
      <div className="mt-3 sm:mt-8">
        {/* Mobile : rangée à faire défiler ; grille de trois colonnes dès lg. */}
        <Carousel ariaLabel="Lotissements en cours" itemClassName="w-[72%] sm:w-[46%] lg:w-auto" lgClassName="lg:grid lg:grid-cols-3 lg:gap-6">
          {programmes.map((programme) => (
            <ProgrammeCard key={programme.id} programme={programme} compact />
          ))}
          {programmes.length < 3 && (
            <Link
              to={ROUTES.lotissements}
              className="flex h-full min-h-[220px] flex-col items-center justify-center gap-3 rounded-2xl bg-gradient-to-br from-mtm-primary to-mtm-primary-dark p-6 text-center text-white shadow-card transition-transform active:scale-[0.98] lg:rounded-lg lg:hover:-translate-y-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mtm-primary"
            >
              <LayoutGrid className="h-9 w-9 text-white/80" aria-hidden="true" />
              <span className="font-display text-lg font-bold">Tous les lotissements</span>
              <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-white/90">
                Voir les lots disponibles <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </span>
            </Link>
          )}
        </Carousel>
      </div>
    </section>
  );
}
