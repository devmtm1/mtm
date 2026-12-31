import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CalendarDays, Grid3x3, MapPin, Ruler } from 'lucide-react';
import { GalerieCoop } from '../components/cooperative/GalerieCoop';
import { Badge } from '../components/ui/Badge';
import { EmptyState } from '../components/ui/EmptyState';
import { LinkButton } from '../components/ui/LinkButton';
import { Skeleton } from '../components/ui/Skeleton';
import { useRealisationCoop } from '../hooks/useCooperative';
import { usePageMetadata } from '../hooks/usePageMetadata';
import { ROUTES } from '../routes';
import { LIBELLES_STATUT_REALISATION } from '../utils/cooperative';
import { descriptionDe, filAriane } from '../utils/seo';

/** Fiche détaillée d'une réalisation avec une coopérative : la mission, les chiffres, les photos de terrain. */
export function CooperativeRealisationPage() {
  const { slug } = useParams<{ slug: string }>();
  const { data: realisation, loading, error } = useRealisationCoop(slug);

  usePageMetadata({
    title: realisation ? `${realisation.nom} – réalisation avec une coopérative` : 'Réalisation avec une coopérative',
    description: realisation
      ? descriptionDe(realisation.description, `Projet foncier mené par MTM Immobilier avec ${realisation.nom}${realisation.localisation ? ` à ${realisation.localisation}` : ''}.`)
      : undefined,
    image: realisation?.coverUrl,
    jsonLd: realisation
      ? filAriane([
          { nom: 'Accueil', chemin: ROUTES.home },
          { nom: 'Coopérative d’habitat', chemin: ROUTES.cooperative },
          { nom: realisation.nom, chemin: ROUTES.cooperativeRealisation(realisation.slug) },
        ])
      : undefined,
  });

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6" aria-busy="true">
        <span className="sr-only">Chargement…</span>
        <Skeleton className="h-8 w-2/3" />
        <Skeleton className="mt-8 aspect-[16/9] w-full rounded-lg" />
      </div>
    );
  }

  if (error || !realisation) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
        <EmptyState
          title="Réalisation introuvable"
          description={error ?? 'Cette fiche n’est plus publiée.'}
          action={<LinkButton to={ROUTES.cooperative} variant="secondary">Retour à la page Coopérative d’habitat</LinkButton>}
        />
      </div>
    );
  }

  const faits = [
    realisation.localisation ? { icone: MapPin, libelle: 'Localisation', valeur: realisation.localisation } : null,
    realisation.annee ? { icone: CalendarDays, libelle: 'Année de collaboration', valeur: String(realisation.annee) } : null,
    realisation.nombreParcelles !== null ? { icone: Grid3x3, libelle: 'Parcelles concernées', valeur: String(realisation.nombreParcelles) } : null,
    realisation.surfaceParcelle ? { icone: Ruler, libelle: 'Superficie des parcelles', valeur: realisation.surfaceParcelle } : null,
  ].filter((fait): fait is NonNullable<typeof fait> => fait !== null);

  return (
    <div>
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:py-10">
        <Link to={`${ROUTES.cooperative}#realisations`} className="mb-6 inline-flex items-center gap-1.5 text-sm font-semibold text-mtm-muted hover:text-mtm-primary">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Toutes nos réalisations avec les coopératives
        </Link>
        <div className="grid gap-10 lg:grid-cols-[1.6fr_1fr]">
          <div className="min-w-0">
            <GalerieCoop photos={realisation.photos} sujet={`Projet de ${realisation.nom}`} />
          </div>
          <article className="flex flex-col gap-5">
            <div className="flex items-center gap-4">
              {realisation.logoUrl && (
                <img src={realisation.logoUrl} alt={`Logo de ${realisation.nom}`} className="h-16 w-16 shrink-0 rounded-full border border-mtm-border bg-white object-contain" />
              )}
              <div>
                <Badge tone={realisation.statut === 'en_cours' ? 'warning' : 'success'} dot>
                  {LIBELLES_STATUT_REALISATION[realisation.statut]}
                </Badge>
                <h1 className="mt-2 font-display text-2xl font-bold text-mtm-text sm:text-3xl">{realisation.nom}</h1>
              </div>
            </div>
            <dl className="grid gap-3">
              {faits.map(({ icone: Icone, libelle, valeur }) => (
                <div key={libelle} className="flex items-center gap-3">
                  <Icone className="h-5 w-5 shrink-0 text-mtm-primary" aria-hidden="true" />
                  <dt className="text-sm text-mtm-muted">{libelle} :</dt>
                  <dd className="font-semibold text-mtm-text">{valeur}</dd>
                </div>
              ))}
            </dl>
            {realisation.description && (
              <section>
                <h2 className="font-display text-lg font-bold text-mtm-text">La mission réalisée</h2>
                <p className="mt-2 whitespace-pre-line text-mtm-text">{realisation.description}</p>
              </section>
            )}
          </article>
        </div>
      </div>
      <section className="bg-mtm-primary-subtle">
        <div className="mx-auto flex max-w-6xl flex-col items-start gap-6 px-4 py-12 sm:px-6 md:flex-row md:items-center md:justify-between">
          <div className="max-w-xl">
            <h2 className="font-display text-2xl font-bold text-mtm-primary-dark">Votre coopérative a un projet ?</h2>
            <p className="mt-2 text-sm text-mtm-muted sm:text-base">
              Présentez-nous vos besoins : nous vous proposons des terrains sous Titre Foncier ou Bail adaptés à vos membres.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <LinkButton to={`${ROUTES.cooperative}#demande`} variant="accent">
              Demander une proposition
            </LinkButton>
            <LinkButton to={`${ROUTES.cooperative}#terrains`} variant="secondary">
              Voir les terrains
            </LinkButton>
          </div>
        </div>
      </section>
    </div>
  );
}
