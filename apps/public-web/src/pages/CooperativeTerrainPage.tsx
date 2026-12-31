import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Download, FileCheck2, Grid3x3, LandPlot, MapPin, Ruler } from 'lucide-react';
import { urlFichePdf } from '../api/cooperative';
import { BoutonWhatsappCoop } from '../components/cooperative/BoutonWhatsappCoop';
import { FormulaireCooperative } from '../components/cooperative/FormulaireCooperative';
import { GalerieCoop } from '../components/cooperative/GalerieCoop';
import { Badge } from '../components/ui/Badge';
import { EmptyState } from '../components/ui/EmptyState';
import { ExpandableText } from '../components/ui/ExpandableText';
import { LinkButton } from '../components/ui/LinkButton';
import { Skeleton } from '../components/ui/Skeleton';
import { useTerrainCoop } from '../hooks/useCooperative';
import { usePageMetadata, urlCanonique } from '../hooks/usePageMetadata';
import { ROUTES } from '../routes';
import { LIBELLES_DOCUMENT, LIBELLES_STATUT_TERRAIN, TONS_STATUT_TERRAIN, messageWhatsappTerrain } from '../utils/cooperative';
import { formatMoney, groupDigits } from '../utils/format';
import { descriptionDe, filAriane } from '../utils/seo';

/**
 * Fiche d'un terrain proposé aux coopératives (cahier des charges, § 4.6) : galerie, description, localisation,
 * superficies, titre, prix, disponibilité, conditions validées, fiche PDF, WhatsApp et formulaire déjà rattaché au site.
 */
export function CooperativeTerrainPage() {
  const { slug } = useParams<{ slug: string }>();
  const { data: terrain, loading, error } = useTerrainCoop(slug);

  usePageMetadata({
    title: terrain ? `${terrain.nom} – terrain pour coopératives` : 'Terrain pour coopératives',
    description: terrain
      ? descriptionDe(
          terrain.description,
          `Parcelles de ${terrain.superficieParcelle} m² sous ${LIBELLES_DOCUMENT[terrain.typeDocument]} à ${terrain.nom} (${terrain.region}), proposées aux coopératives d’habitat par MTM Immobilier.`,
        )
      : undefined,
    image: terrain?.coverUrl,
    jsonLd: terrain
      ? [
          filAriane([
            { nom: 'Accueil', chemin: ROUTES.home },
            { nom: 'Coopérative d’habitat', chemin: ROUTES.cooperative },
            { nom: terrain.nom, chemin: ROUTES.cooperativeTerrain(terrain.slug) },
          ]),
          {
            '@context': 'https://schema.org',
            '@type': 'Product',
            name: `Parcelles de ${terrain.superficieParcelle} m² — ${terrain.nom}`,
            description: terrain.description ?? undefined,
            image: terrain.photos.map((p) => p.url),
            ...(terrain.prixIndicatif !== null
              ? {
                  offers: {
                    '@type': 'Offer',
                    price: terrain.prixIndicatif,
                    priceCurrency: 'XOF',
                    availability: terrain.statut === 'disponible' ? 'https://schema.org/InStock' : 'https://schema.org/LimitedAvailability',
                    url: urlCanonique(ROUTES.cooperativeTerrain(terrain.slug)),
                  },
                }
              : {}),
          },
        ]
      : undefined,
  });

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6" aria-busy="true">
        <span className="sr-only">Chargement…</span>
        <Skeleton className="h-4 w-40" />
        <Skeleton className="mt-6 h-8 w-2/3" />
        <Skeleton className="mt-8 aspect-[16/9] w-full rounded-lg" />
      </div>
    );
  }

  if (error || !terrain) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
        <EmptyState
          title="Terrain introuvable"
          description={error ?? 'Ce site n’est plus proposé.'}
          action={<LinkButton to={`${ROUTES.cooperative}#terrains`} variant="secondary">Voir les terrains disponibles</LinkButton>}
        />
      </div>
    );
  }

  const faits = [
    { icone: FileCheck2, libelle: 'Document foncier', valeur: LIBELLES_DOCUMENT[terrain.typeDocument] },
    { icone: Ruler, libelle: 'Superficie par parcelle', valeur: `${groupDigits(terrain.superficieParcelle)} m²` },
    ...(terrain.superficieTotale !== null
      ? [{ icone: LandPlot, libelle: 'Superficie totale disponible', valeur: `${groupDigits(terrain.superficieTotale)} m²` }]
      : []),
    ...(terrain.nombreParcelles !== null
      ? [{ icone: Grid3x3, libelle: 'Parcelles disponibles', valeur: groupDigits(terrain.nombreParcelles) }]
      : []),
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:py-10">
      <Link to={`${ROUTES.cooperative}#terrains`} className="mb-6 inline-flex items-center gap-1.5 text-sm font-semibold text-mtm-muted hover:text-mtm-primary">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Tous les terrains pour coopératives
      </Link>

      <div className="grid gap-10 lg:grid-cols-[1.6fr_1fr]">
        <article className="flex min-w-0 flex-col gap-6">
          <GalerieCoop photos={terrain.photos} sujet={`Site de ${terrain.nom}`} />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="primary">{LIBELLES_DOCUMENT[terrain.typeDocument]}</Badge>
              <Badge tone={TONS_STATUT_TERRAIN[terrain.statut]} dot>
                {LIBELLES_STATUT_TERRAIN[terrain.statut]}
              </Badge>
            </div>
            <h1 className="mt-3 font-display text-2xl font-bold text-mtm-text sm:text-3xl lg:text-4xl">{terrain.nom}</h1>
            <p className="mt-2 inline-flex items-center gap-1.5 text-mtm-muted">
              <MapPin className="h-4 w-4 text-mtm-primary" aria-hidden="true" />
              {[terrain.localisation, terrain.region].filter(Boolean).join(' — ')}
            </p>
          </div>

          <dl className="grid gap-3 sm:grid-cols-2">
            {faits.map(({ icone: Icone, libelle, valeur }) => (
              <div key={libelle} className="flex items-center gap-3 rounded-xl border border-mtm-border bg-mtm-surface p-4">
                <Icone className="h-5 w-5 shrink-0 text-mtm-primary" aria-hidden="true" />
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wide text-mtm-muted">{libelle}</dt>
                  <dd className="font-semibold text-mtm-text">{valeur}</dd>
                </div>
              </div>
            ))}
          </dl>

          {terrain.description && (
            <section>
              <h2 className="font-display text-xl font-bold text-mtm-text">Présentation du site</h2>
              <ExpandableText text={terrain.description} className="mt-2 text-mtm-text" />
            </section>
          )}
          {terrain.modalitesPaiement && (
            <section>
              <h2 className="font-display text-xl font-bold text-mtm-text">Conditions commerciales</h2>
              <p className="mt-2 whitespace-pre-line text-mtm-text">{terrain.modalitesPaiement}</p>
            </section>
          )}
        </article>

        <aside className="flex flex-col gap-4 lg:sticky lg:top-24 lg:self-start">
          <div className="rounded-2xl border border-mtm-border bg-mtm-surface p-5 shadow-card">
            <p className="text-xs font-bold uppercase tracking-wide text-mtm-muted">Prix indicatif par parcelle</p>
            <p className="mt-1 font-display text-3xl font-bold text-mtm-accent">{formatMoney(terrain.prixIndicatif)}</p>
            <p className="mt-2 text-xs text-mtm-muted">Prix et disponibilités indicatifs, confirmés par MTM Immobilier lors de notre échange.</p>
            <div className="mt-4 flex flex-col gap-2">
              {terrain.statut !== 'indisponible' && (
                <a
                  href="#demande"
                  className="inline-flex min-h-11 items-center justify-center rounded-xl bg-mtm-accent px-4 py-3 text-sm font-bold text-white hover:bg-mtm-accent-dark lg:rounded-md lg:py-2.5"
                >
                  Demander une offre
                </a>
              )}
              <BoutonWhatsappCoop message={messageWhatsappTerrain(terrain)} offerId={terrain.id} variante="plein" />
              <a
                href={urlFichePdf(terrain.slug)}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-mtm-primary px-4 py-3 text-sm font-semibold text-mtm-primary hover:bg-mtm-primary-subtle lg:rounded-md lg:py-2.5"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Télécharger la fiche PDF
              </a>
            </div>
          </div>
        </aside>
      </div>

      <section id="demande" className="mt-12 scroll-mt-24 rounded-2xl border border-mtm-border bg-mtm-surface p-5 shadow-card sm:p-7" aria-labelledby="terrain-demande">
        <h2 id="terrain-demande" className="font-display text-2xl font-bold text-mtm-text">
          Demander une offre pour ce site
        </h2>
        <p className="mb-6 mt-1 text-sm text-mtm-muted">Présentez votre coopérative : un conseiller vous répond avec une offre adaptée à vos membres.</p>
        {terrain.statut === 'indisponible' ? (
          <p className="text-sm text-mtm-text">
            Ce site n’est plus disponible.{' '}
            <Link to={`${ROUTES.cooperative}#demande`} className="font-semibold text-mtm-primary hover:underline">
              Faites-nous une demande générale
            </Link>{' '}
            : nous vous proposerons d’autres terrains.
          </p>
        ) : (
          <FormulaireCooperative terrain={terrain} idPrefix="coop-terrain" />
        )}
      </section>
    </div>
  );
}
