import { LayoutGrid } from 'lucide-react';
import { BandeauPage, IMAGE_BANDEAU_PAGE } from '../components/layout/BandeauPage';
import { ProgrammeCard } from '../components/programmes/ProgrammeCard';
import { CardGridSkeleton } from '../components/ui/Skeleton';
import { EmptyState } from '../components/ui/EmptyState';
import { LinkButton } from '../components/ui/LinkButton';
import { useEditableContent } from '../hooks/useEditableContent';
import { usePageMetadata } from '../hooks/usePageMetadata';
import { useProgrammes } from '../hooks/useProgrammes';
import { ROUTES } from '../routes';

const INTRO_DEFAUT =
  'Des terrains viabilisés vendus en lots, au même endroit, avec un titre contrôlé. Voyez ce qu’il reste dans chaque lotissement, puis choisissez votre lot.';

/** Trois colonnes à partir de lg, comme le catalogue : à quatre, les cartes perdent leur lisibilité. */
const GRILLE = 'grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3';

/**
 * Tous les lotissements en vente : chaque carte dit combien de lots restent, et ouvre la grille des lots du lotissement. Seuls
 * les lotissements publiés et ayant encore des lots à vendre s'y trouvent ; les programmes internes n'y figurent jamais.
 */
export function LotissementsPage() {
  const { text, loading: contenuEnCours } = useEditableContent();
  const { data, loading, error } = useProgrammes({});
  const lotissements = data ?? [];

  usePageMetadata({
    title: 'Lotissements',
    description:
      'Les lotissements MTM Immobilier : des terrains en lots au même endroit, avec un titre contrôlé. Voyez les lots encore disponibles et leurs prix.',
  });

  return (
    <div>
      <BandeauPage
        vague="discrete"
        compact
        chevauche={false}
        eyebrow={text('lotissements.eyebrow', 'Lotissements')}
        title={text('lotissements.title', 'Choisissez votre lot')}
        description={text('lotissements.intro', INTRO_DEFAUT)}
        image={text('lotissements.image', IMAGE_BANDEAU_PAGE)}
        chargement={contenuEnCours}
      />

      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
        {!loading && !error && lotissements.length > 0 && (
          <p className="mb-5 text-sm text-mtm-muted">
            <strong className="text-mtm-text">{lotissements.length}</strong> lotissement{lotissements.length > 1 ? 's' : ''} en vente
          </p>
        )}
        {loading && <CardGridSkeleton count={3} gridClassName={GRILLE} />}
        {error && <EmptyState title="Impossible de charger les lotissements" description={error} />}
        {!loading && !error && lotissements.length === 0 && (
          <EmptyState
            icon={LayoutGrid}
            title="Aucun lotissement en vente pour le moment"
            description="Les prochains lotissements seront annoncés ici. En attendant, découvrez nos autres terrains et villas."
            action={<LinkButton to={ROUTES.catalog}>Voir nos biens à vendre</LinkButton>}
          />
        )}
        {!loading && !error && lotissements.length > 0 && (
          <div className={GRILLE}>
            {lotissements.map((programme) => (
              <ProgrammeCard key={programme.id} programme={programme} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
