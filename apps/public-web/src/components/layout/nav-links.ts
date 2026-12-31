import { ROUTES } from '../../routes';

/** Liens principaux du site, partagés par le menu ordinateur et le menu mobile. */
export const PRIMARY_LINKS = [
  { to: ROUTES.home, label: 'Accueil' },
  { to: ROUTES.catalog, label: 'Nos biens' },
  { to: ROUTES.lotissements, label: 'Lotissements' },
  { to: ROUTES.cooperative, label: 'Coopératives' },
  { to: ROUTES.locations, label: 'Locations' },
  { to: ROUTES.realisations, label: 'Nos réalisations' },
  { to: ROUTES.projetsAVenir, label: 'Projets à venir' },
  { to: ROUTES.about, label: 'À propos' },
];

/** Regroupés sous « Projets » dans le menu ordinateur. */
export const PROJECT_LINKS = [
  { to: ROUTES.realisations, label: 'Nos réalisations' },
  { to: ROUTES.projetsAVenir, label: 'Projets à venir' },
];

export const SERVICE_LINKS = [
  { to: ROUTES.services, label: 'Tous nos services' },
  { to: ROUTES.gestionLocative, label: 'Gestion locative' },
  { to: ROUTES.construction, label: 'Construction' },
  { to: ROUTES.demarches, label: 'Démarches administratives' },
];
