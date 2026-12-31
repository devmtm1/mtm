import { Suspense, lazy, type ComponentType, type ReactNode } from 'react';
import { Route, BrowserRouter, Routes } from 'react-router-dom';
import { Layout } from './components/layout/Layout';
import { HomePage } from './pages/HomePage';
import { NotFoundPage } from './pages/NotFoundPage';
import { PageFallback } from './components/layout/PageFallback';
import { AuthProvider } from './contexts/AuthContext';
import { ToastProvider } from './components/ui/ToastProvider';
import { RequireClientAuth } from './components/auth/RequireClientAuth';
import { ROUTES } from './routes';

/**
 * Les pages secondaires sont chargées à la demande : elles n'ont pas à peser
 * sur le premier affichage. C'est surtout vrai du catalogue et de la fiche
 * terrain, qui embarquent Leaflet — auparavant inclus dans le bundle unique,
 * donc téléchargé même sur des pages sans carte. Accueil et page 404 restent
 * dans le bundle principal : ce sont les points d'entrée, leur différer le
 * chargement ajouterait un aller-retour réseau au pire moment.
 */
function lazyPage(loader: () => Promise<ComponentType>): ComponentType {
  return lazy(() => loader().then((Page) => ({ default: Page })));
}

const LAZY_ROUTES: { path: string; Page: ComponentType }[] = [
  { path: ROUTES.catalog, Page: lazyPage(() => import('./pages/CatalogPage').then((m) => m.CatalogPage)) },
  {
    path: '/terrains/:id',
    Page: lazyPage(() => import('./pages/TerrainDetailPage').then((m) => m.TerrainDetailPage)),
  },
  { path: ROUTES.lotissements, Page: lazyPage(() => import('./pages/LotissementsPage').then((m) => m.LotissementsPage)) },
  {
    path: '/lotissements/:id',
    Page: lazyPage(() => import('./pages/ProgrammePage').then((m) => m.ProgrammePage)),
  },
  { path: ROUTES.locations, Page: lazyPage(() => import('./pages/LocationsPage').then((m) => m.LocationsPage)) },
  {
    path: '/locations/:id',
    Page: lazyPage(() => import('./pages/LocationDetailPage').then((m) => m.LocationDetailPage)),
  },
  { path: ROUTES.favoris, Page: lazyPage(() => import('./pages/FavorisPage').then((m) => m.FavorisPage)) },
  { path: ROUTES.about, Page: lazyPage(() => import('./pages/AboutPage').then((m) => m.AboutPage)) },
  { path: ROUTES.services, Page: lazyPage(() => import('./pages/ServicesPage').then((m) => m.ServicesPage)) },
  { path: ROUTES.servicePole(':slug'), Page: lazyPage(() => import('./pages/PolePage').then((m) => m.PolePage)) },
  {
    path: ROUTES.gestionLocative,
    Page: lazyPage(() => import('./pages/GestionLocativePage').then((m) => m.GestionLocativePage)),
  },
  {
    path: ROUTES.construction,
    Page: lazyPage(() => import('./pages/ConstructionPage').then((m) => m.ConstructionPage)),
  },
  {
    path: ROUTES.demarches,
    Page: lazyPage(() => import('./pages/DemarchesPage').then((m) => m.DemarchesPage)),
  },
  {
    path: ROUTES.cooperative,
    Page: lazyPage(() => import('./pages/CooperativePage').then((m) => m.CooperativePage)),
  },
  {
    path: ROUTES.cooperativeTerrain(':slug'),
    Page: lazyPage(() => import('./pages/CooperativeTerrainPage').then((m) => m.CooperativeTerrainPage)),
  },
  {
    path: ROUTES.cooperativeRealisation(':slug'),
    Page: lazyPage(() => import('./pages/CooperativeRealisationPage').then((m) => m.CooperativeRealisationPage)),
  },
  {
    path: ROUTES.realisations,
    Page: lazyPage(() => import('./pages/RealisationsPage').then((m) => m.RealisationsPage)),
  },
  {
    path: ROUTES.projetsAVenir,
    Page: lazyPage(() => import('./pages/ProjetsAVenirPage').then((m) => m.ProjetsAVenirPage)),
  },
  {
    path: '/realisations/:id',
    Page: lazyPage(() => import('./pages/ShowcaseDetailPage').then((m) => m.ShowcaseDetailPage)),
  },
  {
    path: '/projets-a-venir/:id',
    Page: lazyPage(() => import('./pages/ShowcaseDetailPage').then((m) => m.ShowcaseDetailPage)),
  },
  {
    path: ROUTES.actualites,
    Page: lazyPage(() => import('./pages/ActualitesPage').then((m) => m.ActualitesPage)),
  },
  { path: ROUTES.contact, Page: lazyPage(() => import('./pages/ContactPage').then((m) => m.ContactPage)) },
  {
    path: ROUTES.mentionsLegales,
    Page: lazyPage(() => import('./pages/LegalPages').then((m) => m.MentionsLegalesPage)),
  },
  {
    path: ROUTES.confidentialite,
    Page: lazyPage(() => import('./pages/LegalPages').then((m) => m.ConfidentialitePage)),
  },
  { path: ROUTES.clientLogin, Page: lazyPage(() => import('./pages/LoginPage').then((m) => m.LoginPage)) },
];

// L'espace client est une application à part (coquille, onglets, données
// partagées) : ses écrans sont chargés ensemble, à la première visite.
const ClientLayout = lazyPage(() =>
  import('./components/client/shell/ClientLayout').then((m) => m.ClientLayout),
);
const ClientHomePage = lazyPage(() => import('./pages/client/ClientHomePage').then((m) => m.ClientHomePage));
const ClientDossiersPage = lazyPage(() =>
  import('./pages/client/ClientDossiersPage').then((m) => m.ClientDossiersPage),
);
const ClientMissionsPage = lazyPage(() =>
  import('./pages/client/ClientMissionsPage').then((m) => m.ClientMissionsPage),
);
const ClientNotificationsPage = lazyPage(() =>
  import('./pages/client/ClientNotificationsPage').then((m) => m.ClientNotificationsPage),
);
const ClientDemandesPage = lazyPage(() =>
  import('./pages/client/ClientDemandesPage').then((m) => m.ClientDemandesPage),
);
const ClientDocumentsPage = lazyPage(() =>
  import('./pages/client/ClientDocumentsPage').then((m) => m.ClientDocumentsPage),
);
const ClientAccountPage = lazyPage(() =>
  import('./pages/client/ClientAccountPage').then((m) => m.ClientAccountPage),
);
const ClientProprietairePage = lazyPage(() =>
  import('./pages/client/ClientProprietairePage').then((m) => m.ClientProprietairePage),
);
const ClientLocatairePage = lazyPage(() =>
  import('./pages/client/ClientLocatairePage').then((m) => m.ClientLocatairePage),
);
const ClientChantiersPage = lazyPage(() =>
  import('./pages/client/ClientChantiersPage').then((m) => m.ClientChantiersPage),
);

function Deferred({ children }: { children: ReactNode }) {
  return <Suspense fallback={<PageFallback />}>{children}</Suspense>;
}

export function App() {
  return (
    <AuthProvider>
      <ToastProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route path={ROUTES.home} element={<HomePage />} />

            {LAZY_ROUTES.map(({ path, Page }) => (
              <Route
                key={path}
                path={path}
                element={
                  <Deferred>
                    <Page />
                  </Deferred>
                }
              />
            ))}

            <Route path="*" element={<NotFoundPage />} />
          </Route>

          <Route
            path={ROUTES.clientPortal}
            element={
              <RequireClientAuth>
                <Deferred>
                  <ClientLayout />
                </Deferred>
              </RequireClientAuth>
            }
          >
            <Route index element={<Deferred><ClientHomePage /></Deferred>} />
            <Route path="dossiers" element={<Deferred><ClientDossiersPage /></Deferred>} />
            <Route path="verifications" element={<Deferred><ClientMissionsPage /></Deferred>} />
            <Route path="demandes" element={<Deferred><ClientDemandesPage /></Deferred>} />
            <Route path="notifications" element={<Deferred><ClientNotificationsPage /></Deferred>} />
            <Route path="documents" element={<Deferred><ClientDocumentsPage /></Deferred>} />
            <Route path="compte" element={<Deferred><ClientAccountPage /></Deferred>} />
            <Route path="mon-bien" element={<Deferred><ClientProprietairePage /></Deferred>} />
            <Route path="ma-location" element={<Deferred><ClientLocatairePage /></Deferred>} />
            <Route path="mon-chantier" element={<Deferred><ClientChantiersPage /></Deferred>} />
          </Route>
        </Routes>
      </BrowserRouter>
      </ToastProvider>
    </AuthProvider>
  );
}
