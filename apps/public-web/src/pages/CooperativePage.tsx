import { Fragment, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  CalendarCog,
  ClipboardCheck,
  FileCheck2,
  FileText,
  Handshake,
  HardHat,
  House,
  Landmark,
  MapPin,
  MapPinned,
  MessageCircle,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';
import { compterClicWhatsapp } from '../api/cooperative';
import { BoutonWhatsappCoop } from '../components/cooperative/BoutonWhatsappCoop';
import { FiltresTerrainsCoop } from '../components/cooperative/FiltresTerrainsCoop';
import { FormulaireCooperative } from '../components/cooperative/FormulaireCooperative';
import { TableauRealisationsCoop } from '../components/cooperative/TableauRealisationsCoop';
import { TerrainCoopCard } from '../components/cooperative/TerrainCoopCard';
import { Skeleton } from '../components/ui/Skeleton';
import { useRealisationsCoop, useTerrainsCoop } from '../hooks/useCooperative';
import { useEditableContent } from '../hooks/useEditableContent';
import { usePageMetadata, urlCanonique } from '../hooks/usePageMetadata';
import { useSiteContact } from '../hooks/useSiteContact';
import { ROUTES } from '../routes';
import type { TerrainCoop } from '../types/cooperative';
import {
  APPEL_COOPERATIVE,
  ENGAGEMENTS_COOPERATIVE,
  ETAPES_COOPERATIVE,
  FILTRES_VIDES,
  INTRO_COOPERATIVE,
  MESSAGE_WHATSAPP_COOPERATIVE,
  SERVICES_COOPERATIVE,
  SOUS_TITRE_COOPERATIVE,
  TITRE_COOPERATIVE,
  filtrerTerrains,
  nombreFiltresActifs,
  trierParDisponibilite,
  type FiltresTerrains,
} from '../utils/cooperative';
import { filAriane } from '../utils/seo';

/** Photo de la bannière tant qu'aucune n'est choisie dans le back-office (visuel de la maquette MTM). */
export const IMAGE_COOPERATIVE = '/bandeaux/cooperative-habitat.jpg';

const ICONES_ENGAGEMENTS: LucideIcon[] = [ShieldCheck, Handshake, UsersRound, CalendarCog, HardHat];
const ICONES_ETAPES: LucideIcon[] = [UsersRound, Search, FileText, CalendarCog, House];
const ICONES_SERVICES: LucideIcon[] = [Search, MapPinned, Landmark, FileCheck2, ClipboardCheck, HardHat];

/** Bandeau de titre d'un panneau (bleu pour les réalisations, rouge pour les produits), comme sur la maquette. */
function BandeauPanneau({ icone: Icone, titre, couleur, id, children }: { icone: LucideIcon; titre: string; couleur: 'bleu' | 'rouge'; id: string; children?: React.ReactNode }) {
  return (
    <div className={`flex items-center justify-between gap-3 rounded-t-lg px-4 py-3 text-white sm:px-5 ${couleur === 'bleu' ? 'bg-mtm-primary-dark' : 'bg-mtm-accent'}`}>
      <h2 id={id} className="flex items-center gap-3 font-display text-base font-bold sm:text-xl">
        <Icone className="h-6 w-6 shrink-0" aria-hidden="true" />
        {titre}
      </h2>
      {children}
    </div>
  );
}

/**
 * Page « Coopérative d'habitat », au dessin de la maquette MTM : bannière (texte à gauche, photo à droite), bandeau
 * d'engagements, réalisations (tableau et photos) à côté des produits disponibles, bande « Notre accompagnement », puis
 * les services et le formulaire de demande demandés par le cahier des charges. Textes : Contenus du site › Coopérative
 * d'habitat ; réalisations, terrains et demandes : Site web › Coopératives d'habitat. Aucune référence n'est inventée :
 * sans réalisation publiée, le panneau des réalisations ne s'affiche pas.
 */
export function CooperativePage() {
  const { text, lines, steps, loading: contenuEnCours } = useEditableContent();
  const { whatsapp } = useSiteContact();
  const realisations = useRealisationsCoop();
  const terrains = useTerrainsCoop();
  const [filtres, setFiltres] = useState<FiltresTerrains>(FILTRES_VIDES);
  const [filtresOuverts, setFiltresOuverts] = useState(false);
  const [terrainDemande, setTerrainDemande] = useState<TerrainCoop | null>(null);
  const formulaireRef = useRef<HTMLElement>(null);

  const catalogue = useMemo(() => trierParDisponibilite(terrains.data ?? []), [terrains.data]);
  const resultats = useMemo(() => filtrerTerrains(catalogue, filtres), [catalogue, filtres]);
  const listeRealisations = realisations.data ?? [];
  const avecRealisations = realisations.loading || listeRealisations.length > 0;

  const engagements = lines('cooperative.engagements', ENGAGEMENTS_COOPERATIVE)
    .slice(0, 5)
    .map((ligne) => ligne.split('|').map((partie) => partie.trim()));
  const etapes = steps('cooperative.etapes', ETAPES_COOPERATIVE).slice(0, 5);
  const services = steps('cooperative.services', SERVICES_COOPERATIVE);
  const image = text('cooperative.image', IMAGE_COOPERATIVE);
  const lienWhatsapp = `https://wa.me/${whatsapp}?text=${encodeURIComponent(MESSAGE_WHATSAPP_COOPERATIVE)}`;

  usePageMetadata({
    title: 'Coopérative d’habitat – terrains pour coopératives et organisations',
    description:
      'MTM Immobilier accompagne les coopératives d’habitat, amicales et mutuelles dans la recherche et l’acquisition de terrains sous Titre Foncier ou Bail au Sénégal.',
    image: image.startsWith('/') ? urlCanonique(image) : image,
    jsonLd: [
      filAriane([
        { nom: 'Accueil', chemin: ROUTES.home },
        { nom: 'Coopérative d’habitat', chemin: ROUTES.cooperative },
      ]),
      {
        '@context': 'https://schema.org',
        '@type': 'Service',
        name: 'Accompagnement foncier des coopératives d’habitat',
        serviceType: 'Recherche et acquisition de terrains pour coopératives',
        areaServed: { '@type': 'Country', name: 'Sénégal' },
        provider: { '@type': 'RealEstateAgent', name: 'MTM Immobilier SUARL', url: urlCanonique(ROUTES.home) },
        url: urlCanonique(ROUTES.cooperative),
      },
      ...(catalogue.length > 0
        ? [
            {
              '@context': 'https://schema.org',
              '@type': 'ItemList',
              name: 'Terrains disponibles pour les coopératives',
              itemListElement: catalogue.map((t, index) => ({
                '@type': 'ListItem',
                position: index + 1,
                name: t.nom,
                url: urlCanonique(ROUTES.cooperativeTerrain(t.slug)),
              })),
            },
          ]
        : []),
    ],
  });

  const demander = (terrain: TerrainCoop | null) => {
    setTerrainDemande(terrain);
    formulaireRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const fondu = `transition-opacity duration-300 ${contenuEnCours ? 'opacity-0' : 'opacity-100'}`;
  const lienBanniere = 'rounded-md px-2.5 py-1.5 text-xs font-bold transition-colors';

  return (
    <div className="bg-mtm-bg">
      {/* Bannière : texte blanc sur bleu marine à gauche, photo à droite qui se fond dans le bleu. */}
      <header className="relative isolate overflow-hidden bg-mtm-primary-dark text-white">
        <img
          src={image}
          alt=""
          aria-hidden="true"
          fetchPriority="high"
          className={`absolute inset-y-0 right-0 -z-20 h-full w-full object-cover object-[38%_center] lg:top-4 lg:h-[calc(100%-1rem)] lg:w-[66%] min-[1700px]:w-auto min-[1700px]:max-w-none ${fondu}`}
        />
        {/* Ordinateur : la photo occupe les deux tiers droits et n'est rognée que sur les côtés (cadrée sur les personnes).
            Au-delà de 1700 px, cette zone deviendrait plus étirée que la photo, qui serait alors rognée en haut et en bas :
            elle garde donc ses proportions, entière, et le dégradé bleu remplit le reste. */}
        {/* La photo de la maquette est coupée en haut (casque, logo du panneau) : son bord supérieur se fond dans le bleu,
            pour ne pas donner l'impression que le menu la recouvre. */}
        <div aria-hidden="true" className="absolute inset-x-0 top-0 -z-10 hidden h-1/3 bg-gradient-to-b from-[#0e2a52] via-[#0e2a52]/60 to-transparent lg:block" />
        <div aria-hidden="true" className="absolute inset-0 -z-10 bg-[#0a2142]/75 lg:bg-transparent lg:bg-[linear-gradient(90deg,#0e2a52_0%,#0e2a52_36%,rgba(14,42,82,0.75)_44%,rgba(14,42,82,0)_56%)]" />
        <div className={`mx-auto max-w-7xl px-4 pb-20 pt-8 sm:px-6 lg:pb-16 lg:pt-6 ${fondu}`}>
          <div className="max-w-xl lg:max-w-[50%] [text-shadow:0_1px_12px_rgba(10,33,66,0.45)]">
            <h1 className="font-display text-4xl font-extrabold leading-tight sm:text-5xl lg:text-[2.75rem]">{text('cooperative.title', TITRE_COOPERATIVE)}</h1>
            <p className="mt-2 text-lg font-bold leading-snug lg:text-[17px]">{text('cooperative.subtitle', SOUS_TITRE_COOPERATIVE)}</p>
            <p className="mt-2 text-[15px] leading-relaxed text-white/90 lg:text-sm">{text('cooperative.intro', INTRO_COOPERATIVE)}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {listeRealisations.length > 0 && (
                <a href="#realisations" className={`${lienBanniere} border border-white/70 hover:bg-white/10`}>
                  Découvrir nos réalisations
                </a>
              )}
              <a href="#terrains" className={`${lienBanniere} bg-white text-mtm-primary hover:bg-white/90`}>
                Consulter les terrains disponibles
              </a>
              <a
                href="#demande"
                onClick={(event) => {
                  event.preventDefault();
                  demander(null);
                }}
                className={`${lienBanniere} bg-mtm-accent hover:bg-mtm-accent-dark`}
              >
                Demander une proposition
              </a>
            </div>
          </div>
        </div>
      </header>

      {/* Bandeau blanc des engagements, posé sur le bas de la bannière. */}
      <div className="relative z-10 mx-auto -mt-12 max-w-7xl px-4 sm:px-6">
        <ul className="grid grid-cols-1 gap-3 rounded-lg bg-mtm-surface px-4 py-4 shadow-card sm:grid-cols-2 lg:grid-cols-5 lg:gap-0 lg:divide-x lg:divide-mtm-border lg:py-3">
          {engagements.map(([titre, precision], index) => {
            const Icone = ICONES_ENGAGEMENTS[index % ICONES_ENGAGEMENTS.length];
            return (
              <li key={titre} className="flex items-center justify-start gap-3 lg:justify-center lg:px-3">
                <Icone className="h-9 w-9 shrink-0 text-mtm-accent" strokeWidth={1.5} aria-hidden="true" />
                <span className="text-sm font-bold leading-snug text-mtm-text">
                  {titre}
                  {precision && (
                    <>
                      <br />
                      {precision}
                    </>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      </div>

      {/* Réalisations (bleu) et produits disponibles (rouge), côte à côte. */}
      <div className={`mx-auto grid max-w-7xl gap-5 px-4 py-6 sm:px-6 ${avecRealisations ? 'lg:grid-cols-2' : ''}`}>
        {avecRealisations && (
          <section id="realisations" className="min-w-0 scroll-mt-24 rounded-lg bg-mtm-surface shadow-card" aria-labelledby="coop-realisations">
            <BandeauPanneau icone={UsersRound} couleur="bleu" id="coop-realisations" titre={text('cooperative.realisations.title', 'Nos réalisations avec des coopératives')} />
            <div className="p-3 sm:p-4">
              {realisations.loading ? (
                <div className="flex flex-col gap-2">
                  {[1, 2, 3, 4].map((i) => (
                    <Skeleton key={i} className="h-8 w-full" />
                  ))}
                </div>
              ) : (
                <TableauRealisationsCoop realisations={listeRealisations} />
              )}
            </div>
          </section>
        )}

        <section id="terrains" className="min-w-0 scroll-mt-24 rounded-lg bg-mtm-surface shadow-card" aria-labelledby="coop-terrains">
          <BandeauPanneau icone={MapPin} couleur="rouge" id="coop-terrains" titre={text('cooperative.terrains.title', 'Nos produits disponibles pour les coopératives')}>
            {catalogue.length > 1 && (
              <button
                type="button"
                onClick={() => setFiltresOuverts((ouverts) => !ouverts)}
                aria-expanded={filtresOuverts}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-white/70 px-2.5 py-1 text-xs font-bold hover:bg-white/10"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                Filtrer{nombreFiltresActifs(filtres) > 0 ? ` (${nombreFiltresActifs(filtres)})` : ''}
              </button>
            )}
          </BandeauPanneau>
          <div className="p-3 sm:p-4">
            {filtresOuverts && (
              <div className="mb-3">
                <FiltresTerrainsCoop terrains={catalogue} filtres={filtres} onChange={setFiltres} resultats={resultats.length} />
              </div>
            )}
            {terrains.loading ? (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {[1, 2, 3, 4, 5, 6].map((i) => (
                  <Skeleton key={i} className="h-48 w-full" />
                ))}
              </div>
            ) : terrains.error ? (
              <p className="py-8 text-center text-sm text-mtm-muted">
                Le catalogue ne s’est pas chargé.{' '}
                <button type="button" className="font-semibold text-mtm-primary hover:underline" onClick={() => terrains.refetch()}>
                  Réessayer
                </button>
              </p>
            ) : catalogue.length === 0 ? (
              <div className="py-8 text-center">
                <p className="font-bold text-mtm-text">Notre catalogue est en cours de mise à jour</p>
                <p className="mt-1 text-sm text-mtm-muted">Présentez-nous votre projet : nous vous proposons les sites correspondant à vos membres et à votre budget.</p>
                <button type="button" onClick={() => demander(null)} className="mt-4 rounded-md bg-mtm-accent px-4 py-2 text-sm font-bold text-white hover:bg-mtm-accent-dark">
                  Demander une proposition
                </button>
              </div>
            ) : resultats.length === 0 ? (
              <p className="py-8 text-center text-sm text-mtm-muted">
                Aucun site ne correspond à ces critères.{' '}
                <button type="button" className="font-semibold text-mtm-primary hover:underline" onClick={() => setFiltres(FILTRES_VIDES)}>
                  Réinitialiser les filtres
                </button>
              </p>
            ) : (
              <div className={`grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 ${avecRealisations ? '' : 'lg:grid-cols-4 xl:grid-cols-6'}`}>
                {resultats.map((terrain) => (
                  <TerrainCoopCard key={terrain.id} terrain={terrain} />
                ))}
              </div>
            )}
            <p className="mt-3 text-center text-xs text-mtm-muted">Prix indicatifs par parcelle, confirmés lors de notre échange. Titre Foncier ou Bail uniquement.</p>
          </div>
        </section>
      </div>

      {/* Bande « Notre accompagnement » : titre bleu, cinq étapes reliées par des flèches, bouton rouge WhatsApp. */}
      <section className="mx-auto max-w-7xl px-4 pb-8 sm:px-6" aria-labelledby="coop-etapes">
        <div className="flex flex-col items-stretch gap-5 rounded-lg bg-mtm-surface p-3 shadow-card lg:flex-row lg:items-center">
          <h2 id="coop-etapes" className="rounded-lg bg-mtm-primary-dark px-6 py-5 font-display text-xl font-bold leading-snug text-white lg:w-64 lg:shrink-0 xl:text-2xl">
            {text('cooperative.etapes.title', 'Notre accompagnement pour votre coopérative')}
          </h2>
          <ol className="grid flex-1 grid-cols-2 gap-y-5 sm:grid-cols-3 lg:flex lg:items-start lg:justify-between">
            {etapes.map((etape, index) => {
              const Icone = ICONES_ETAPES[index % ICONES_ETAPES.length];
              return (
                <Fragment key={etape.title}>
                  {index > 0 && (
                    <li aria-hidden="true" className="hidden pt-5 text-mtm-primary-dark lg:block">
                      <ArrowRight className="h-4 w-4" />
                    </li>
                  )}
                  <li className="flex flex-col items-center text-center">
                    <span className="flex h-12 w-12 items-center justify-center rounded-full border-2 border-mtm-primary-dark text-mtm-primary-dark">
                      <Icone className="h-6 w-6" strokeWidth={1.8} aria-hidden="true" />
                    </span>
                    <span className="mt-2 text-sm font-bold leading-tight text-mtm-text">
                      {index + 1}. {etape.title}
                    </span>
                    {etape.description && <span className="text-sm font-semibold leading-tight text-mtm-text">{etape.description}</span>}
                  </li>
                </Fragment>
              );
            })}
          </ol>
          <a
            href={lienWhatsapp}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => compterClicWhatsapp()}
            className="flex items-center justify-center gap-3 rounded-lg bg-mtm-accent px-5 py-4 text-left font-bold leading-snug text-white shadow-card hover:bg-mtm-accent-dark lg:w-72 lg:shrink-0"
          >
            <MessageCircle className="h-9 w-9 shrink-0" aria-hidden="true" />
            <span>Demander une proposition pour votre coopérative</span>
          </a>
        </div>
      </section>

      {/* Ce que demande en plus le cahier des charges : les services (§ 4.2) et le formulaire de partenariat (§ 4.8). */}
      <section className="mx-auto max-w-7xl px-4 pb-8 sm:px-6" aria-labelledby="coop-services">
        <div className="rounded-lg bg-mtm-surface shadow-card">
          <BandeauPanneau icone={Handshake} couleur="bleu" id="coop-services" titre={text('cooperative.services.title', 'Nos services aux coopératives')} />
          <ul className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3">
            {services.map((service, index) => {
              const Icone = ICONES_SERVICES[index % ICONES_SERVICES.length];
              return (
                <li key={service.title} className="flex gap-3">
                  <Icone className="h-7 w-7 shrink-0 text-mtm-accent" strokeWidth={1.6} aria-hidden="true" />
                  <span>
                    <span className="block text-sm font-bold text-mtm-text">{service.title}</span>
                    {service.description && <span className="mt-0.5 block text-sm text-mtm-muted">{service.description}</span>}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      <section id="demande" ref={formulaireRef} className="mx-auto max-w-7xl scroll-mt-24 px-4 pb-14 sm:px-6" aria-labelledby="coop-demande">
        <div className="rounded-lg bg-mtm-surface shadow-card">
          <BandeauPanneau icone={FileText} couleur="rouge" id="coop-demande" titre="Demander une proposition pour votre coopérative" />
          <div className="grid gap-8 p-4 sm:p-6 lg:grid-cols-[1fr_2fr]">
            <div>
              <p className="text-mtm-text">{text('cooperative.appel', APPEL_COOPERATIVE)}</p>
              <p className="mt-3 text-sm text-mtm-muted">Vous recevez un accusé de réception par e-mail, puis un conseiller vous recontacte pour étudier votre projet.</p>
              <BoutonWhatsappCoop message={MESSAGE_WHATSAPP_COOPERATIVE} className="mt-5" />
            </div>
            <FormulaireCooperative terrain={terrainDemande} onRetirerTerrain={() => setTerrainDemande(null)} />
          </div>
        </div>
      </section>
    </div>
  );
}
