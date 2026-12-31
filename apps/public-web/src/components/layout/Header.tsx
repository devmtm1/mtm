import { useEffect, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { ChevronDown, Heart, KeyRound, LayoutGrid, User } from 'lucide-react';
import { ROUTES } from '../../routes';
import { useAuth } from '../../contexts/auth-context-store';
import { useFavorites } from '../../hooks/useFavorites';
import { PRIMARY_LINKS, PROJECT_LINKS, SERVICE_LINKS } from './nav-links';

// Lien actif : couleur + filet sous le libellé, pour que l'état ne repose pas
// sur la seule couleur (lisibilité, daltonisme).
function navLinkClass({ isActive }: { isActive: boolean }): string {
  return `relative whitespace-nowrap py-1 before:absolute before:-inset-y-2.5 before:inset-x-0 text-sm font-semibold transition-colors after:absolute after:inset-x-0 after:-bottom-0.5 after:h-0.5 after:rounded-full after:bg-mtm-accent after:transition-transform after:duration-200 ${
    isActive
      ? 'text-mtm-accent after:scale-x-100'
      : 'text-mtm-text hover:text-mtm-accent after:scale-x-0 hover:after:scale-x-100'
  }`;
}

/**
 * En-tête de l'interface ordinateur. Sur téléphone et petite tablette, c'est
 * la barre d'application (`MobileAppBar`) qui prend le relais, avec son menu.
 */
interface DropdownLink {
  to: string;
  label: string;
}

/**
 * Entrée du menu qui regroupe plusieurs pages (Projets, Services) : ouverte au
 * survol comme au clic, refermée par Échap ou à tout changement de route.
 */
function NavDropdown({ label, links, to }: { label: string; links: DropdownLink[]; /** Page où mène le clic sur l'entrée elle-même. */ to?: string }) {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const active = links.some((link) => pathname.startsWith(link.to));

  // Tout changement de route referme le menu déroulant, quelle que soit la
  // façon dont la navigation a été déclenchée (clic, clavier, bouton Retour).
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  // Échap referme le menu déroulant, comme attendu de tout menu au clavier.
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open]);

  return (
    <div className="relative" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button
        type="button"
        className={`relative flex items-center gap-1 py-1 before:absolute before:-inset-y-2.5 before:inset-x-0 text-sm font-semibold transition-colors hover:text-mtm-accent ${
          active ? 'text-mtm-accent' : 'text-mtm-text'
        }`}
        onClick={() => (to ? navigate(to) : setOpen((value) => !value))}
        aria-expanded={open}
      >
        {label}
        <ChevronDown className={`h-4 w-4 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {open && (
        <div className="absolute left-0 top-full w-56 rounded-md border border-mtm-border bg-mtm-surface py-2 shadow-card-hover motion-safe:animate-slide-down">
          {links.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              onClick={() => setOpen(false)}
              className="block px-4 py-2 text-sm text-mtm-text hover:bg-mtm-bg hover:text-mtm-accent"
            >
              {link.label}
            </NavLink>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * En-tête de l'interface ordinateur. Sur téléphone et petite tablette, c'est
 * la barre d'application (`MobileAppBar`) qui prend le relais, avec son menu.
 */
export function Header() {
  const { user } = useAuth();
  const { count: favoris } = useFavorites();
  const clientLabel = user ? user.firstName : 'Espace client';

  return (
    <header className="sticky top-0 z-40 border-b border-mtm-border bg-mtm-surface/95 shadow-[0_1px_0_rgba(31,41,55,0.04)] backdrop-blur">
      {/* Un peu plus large que les pages dès 1280 px : le menu complet (avec « Coopératives ») tient sans écraser le logo. */}
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 xl:max-w-7xl">
        <NavLink to={ROUTES.home} className="flex shrink-0 items-center gap-2" aria-label="MTM Immobilier, accueil">
          {/* Le symbole seul (le cube) : le logo rond complet, réduit à cette
              taille, rendait son texte illisible ; le nom est écrit à côté. */}
          <img src="/logomtm-mark.png" alt="" className="h-10 w-10 object-contain" />
          {/* Entre 1024 et 1279 px, le cube seul : la place va au menu. */}
          <span className="hidden whitespace-nowrap font-display text-lg font-bold xl:inline">
            <span className="text-mtm-accent">MTM</span> <span className="text-mtm-primary">Immobilier</span>
          </span>
        </NavLink>

        <nav className="flex items-center gap-2.5 whitespace-nowrap xl:gap-3">
          {/* « Accueil » reste dans le menu mobile ; sur ordinateur, le logo y
              mène. Réalisations et projets à venir sont regroupés sous
              « Projets » pour alléger la barre. */}
          {PRIMARY_LINKS.filter((link) => link.to !== ROUTES.home && !PROJECT_LINKS.some((p) => p.to === link.to)).map((link) => (
            link.to === ROUTES.locations ? (
              // La location est l'activité phare de MTM : son entrée de menu se distingue des autres.
              <NavLink
                key={link.to}
                to={link.to}
                className={({ isActive }) =>
                  `inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-sm font-bold xl:px-3 transition-colors ${
                    isActive ? 'bg-mtm-accent text-white' : 'bg-mtm-accent-subtle text-mtm-accent hover:bg-mtm-accent hover:text-white'
                  }`
                }
              >
                <KeyRound className="hidden h-4 w-4 xl:block" aria-hidden="true" />
                {link.label}
              </NavLink>
            ) : link.to === ROUTES.cooperative ? (
              // Comme sur la maquette de la page : ouverte, l'entrée devient une pastille rouge.
              <NavLink
                key={link.to}
                to={link.to}
                className={({ isActive }) =>
                  `rounded-md px-2.5 py-1.5 text-sm font-bold transition-colors xl:px-3 ${
                    isActive ? 'bg-mtm-accent text-white' : 'text-mtm-text hover:text-mtm-accent'
                  }`
                }
              >
                {link.label}
              </NavLink>
            ) : link.to === ROUTES.lotissements ? (
              // Les lotissements sont mis en avant : même forme que « Locations », aux couleurs du bleu de MTM.
              <NavLink
                key={link.to}
                to={link.to}
                className={({ isActive }) =>
                  `inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-sm font-bold xl:px-3 transition-colors ${
                    isActive ? 'bg-mtm-primary text-white' : 'bg-mtm-primary-subtle text-mtm-primary hover:bg-mtm-primary hover:text-white'
                  }`
                }
              >
                <LayoutGrid className="hidden h-4 w-4 xl:block" aria-hidden="true" />
                {link.label}
              </NavLink>
            ) : (
              <NavLink key={link.to} to={link.to} className={navLinkClass}>
                {link.label}
              </NavLink>
            )
          ))}
          <NavDropdown label="Projets" links={PROJECT_LINKS} />
          <NavDropdown label="Services" links={SERVICE_LINKS} to={ROUTES.services} />

          <NavLink to={ROUTES.actualites} className={navLinkClass}>
            Actualités
          </NavLink>
          {/* Les favoris se gardent sans compte : un visiteur qui a touché un
              cœur doit pouvoir les retrouver depuis l'ordinateur aussi. */}
          {favoris > 0 && (
            <NavLink
              to={ROUTES.favoris}
              aria-label={`Mes favoris (${favoris})`}
              className="relative flex items-center text-mtm-text hover:text-mtm-accent"
            >
              <Heart className="h-5 w-5" aria-hidden="true" />
              <span className="absolute -right-2 -top-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-mtm-accent px-1 text-[10px] font-bold leading-none text-white">
                {favoris}
              </span>
            </NavLink>
          )}
          <NavLink to={ROUTES.clientPortal} aria-label={clientLabel} className="flex items-center gap-1.5 text-sm font-semibold text-mtm-text hover:text-mtm-accent">
            <User className="h-4 w-4" aria-hidden="true" />
            <span className="hidden xl:inline">{clientLabel}</span>
          </NavLink>
          <NavLink
            to={ROUTES.contact}
            className="rounded-md bg-mtm-primary px-4 py-2 text-sm font-semibold text-white hover:bg-mtm-primary-dark"
          >
            Contact
          </NavLink>
        </nav>
      </div>
    </header>
  );
}
