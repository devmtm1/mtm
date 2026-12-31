import { Routes } from '@angular/router';
import { Shell } from './layout/shell';
import { authGuard } from './core/guards/auth.guard';
import { passwordChangeGuard } from './core/guards/password-change.guard';
import { permissionsGuard } from './core/guards/permissions.guard';
import { twoFactorGuard } from './core/guards/two-factor.guard';
import { comptabiliteOuverteGuard } from './core/guards/comptabilite-ouverte.guard';
import { modificationsNonEnregistreesGuard } from './core/guards/modifications-non-enregistrees.guard';

export const routes: Routes = [
  {
    path: 'login',
    title: 'Connexion',
    loadComponent: () => import('./features/auth/login/login').then((m) => m.Login),
  },
  {
    path: 'password-reset',
    title: 'Mot de passe oublié',
    loadComponent: () =>
      import('./features/auth/password-reset/password-reset').then((m) => m.PasswordReset),
  },
  {
    path: 'change-password',
    title: 'Nouveau mot de passe',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/auth/change-password/change-password').then(
        (m) => m.ChangePassword,
      ),
  },
  {
    path: '',
    component: Shell,
    canActivate: [authGuard, passwordChangeGuard],
    canActivateChild: [twoFactorGuard, comptabiliteOuverteGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      {
        path: 'dashboard',
        title: 'Tableau de bord',
        data: { preload: true },
        loadComponent: () =>
          import('./features/dashboard/dashboard').then((m) => m.Dashboard),
      },
      {
        path: 'security',
        title: 'Sécurité du compte',
        loadComponent: () =>
          import('./features/security/security').then((m) => m.Security),
      },
      {
        path: 'users',
        title: 'Utilisateurs',
        canActivate: [permissionsGuard(['users:consulter'])],
        loadComponent: () =>
          import('./features/users/users').then((m) => m.Users),
      },
      {
        path: 'terrains/import',
        title: 'Importer des biens',
        canActivate: [permissionsGuard(['terrains:creer'])],
        loadComponent: () =>
          import('./features/terrains/terrain-import/terrain-import').then(
            (m) => m.TerrainImport,
          ),
      },
      {
        path: 'terrains/nouveau',
        title: 'Nouveau bien',
        canActivate: [permissionsGuard(['terrains:creer'])],
        loadComponent: () =>
          import('./features/terrains/terrain-form/terrain-form').then(
            (m) => m.TerrainForm,
          ),
      },
      {
        path: 'terrains/:id/modifier',
        title: 'Modifier le bien',
        canDeactivate: [modificationsNonEnregistreesGuard],
        canActivate: [permissionsGuard(['terrains:modifier'])],
        loadComponent: () =>
          import('./features/terrains/terrain-form/terrain-form').then(
            (m) => m.TerrainForm,
          ),
      },
      {
        path: 'programmes/:id',
        title: 'Programme',
        canActivate: [permissionsGuard(['terrains:consulter'])],
        loadComponent: () =>
          import('./features/programmes/programme-detail').then((m) => m.ProgrammeDetail),
      },
      {
        path: 'programmes',
        title: 'Programmes',
        data: { preload: true },
        canActivate: [permissionsGuard(['terrains:consulter'])],
        loadComponent: () => import('./features/programmes/programmes').then((m) => m.Programmes),
      },
      {
        path: 'terrains/:id',
        title: 'Fiche du bien',
        data: { preload: true },
        canActivate: [permissionsGuard(['terrains:consulter'])],
        loadComponent: () =>
          import('./features/terrains/terrain-detail/terrain-detail').then(
            (m) => m.TerrainDetail,
          ),
      },
      {
        path: 'terrains',
        title: 'Biens à vendre',
        data: { preload: true },
        canActivate: [permissionsGuard(['terrains:consulter'])],
        loadComponent: () =>
          import('./features/terrains/terrains').then((m) => m.Terrains),
      },
      {
        path: 'roles',
        title: 'Rôles et accès',
        canActivate: [permissionsGuard(['roles:consulter'])],
        loadComponent: () =>
          import('./features/roles/roles').then((m) => m.Roles),
      },
      {
        path: 'finances/tresorerie',
        title: 'Trésorerie',
        canActivate: [permissionsGuard(['finances:consulter'])],
        loadComponent: () => import('./features/finances/tresorerie').then((m) => m.Tresorerie),
      },
      {
        path: 'finances/rapprochement',
        title: 'Contrôle des relevés',
        canActivate: [permissionsGuard(['finances:consulter'])],
        loadComponent: () => import('./features/finances/rapprochement').then((m) => m.RapprochementBancaire),
      },
      {
        path: 'finances/reversements',
        title: 'Reversements',
        canActivate: [permissionsGuard(['finances:consulter'])],
        loadComponent: () => import('./features/finances/reversements').then((m) => m.Reversements),
      },
      {
        path: 'finances/remboursements',
        title: 'Remboursements',
        canActivate: [permissionsGuard(['finances:consulter'])],
        loadComponent: () => import('./features/finances/remboursements').then((m) => m.Remboursements),
      },
      {
        path: 'finances/chantiers/:id',
        title: 'Finances du chantier',
        canActivate: [permissionsGuard(['finances:consulter'])],
        loadComponent: () => import('./features/finances/chantier-finance-fiche').then((m) => m.ChantierFinanceFiche),
      },
      {
        path: 'finances/chantiers',
        title: 'Rentabilité des chantiers',
        canActivate: [permissionsGuard(['finances:consulter'])],
        loadComponent: () => import('./features/finances/chantiers-finance').then((m) => m.ChantiersFinance),
      },
      {
        path: 'finances/etats',
        title: 'Tableaux de gestion',
        canActivate: [permissionsGuard(['finances:consulter'])],
        loadComponent: () => import('./features/finances/etats').then((m) => m.EtatsFinanciers),
      },
      {
        path: 'finances/rapport-quotidien',
        title: 'Rapport quotidien',
        canActivate: [permissionsGuard(['finances:consulter'])],
        loadComponent: () => import('./features/finances/rapport-quotidien').then((m) => m.RapportQuotidienPage),
      },
      {
        path: 'finances/journal',
        title: 'Journal financier',
        canActivate: [permissionsGuard(['finances:consulter'])],
        loadComponent: () => import('./features/finances/journal').then((m) => m.JournalFinancier),
      },
      {
        path: 'finances/operations',
        title: 'Opérations',
        canActivate: [permissionsGuard(['finances:consulter'])],
        loadComponent: () => import('./features/finances/operations').then((m) => m.OperationsFinancieres),
      },
      {
        path: 'finances/clotures',
        title: 'Verrouillage des mois',
        canActivate: [permissionsGuard(['finances:consulter'])],
        loadComponent: () => import('./features/finances/clotures').then((m) => m.CloturesFinancieres),
      },
      {
        path: 'finances',
        title: 'Finances',
        canActivate: [permissionsGuard(['finances:consulter'])],
        loadComponent: () => import('./features/finances/tableau-financier').then((m) => m.TableauFinancierPage),
      },
      {
        path: 'pilotage/reglages',
        title: 'Réglages du pilotage',
        canActivate: [permissionsGuard(['rapports:administrer'])],
        loadComponent: () => import('./features/pilotage/reglages-pilotage').then((m) => m.ReglagesPilotageComponent),
      },
      {
        path: 'rapports',
        title: 'Rapports',
        canActivate: [permissionsGuard(['rapports:consulter'])],
        loadComponent: () => import('./features/rapports/rapports').then((m) => m.Rapports),
      },
      {
        path: 'agenda',
        title: 'Agenda',
        data: { preload: true },
        canActivate: [permissionsGuard(['agenda:consulter'])],
        loadComponent: () => import('./features/agenda/agenda').then((m) => m.Agenda),
      },
      {
        path: 'taches',
        title: 'Tâches',
        data: { preload: true },
        canActivate: [permissionsGuard(['taches:consulter'])],
        loadComponent: () => import('./features/taches/taches').then((m) => m.Taches),
      },
      {
        path: 'notifications/regles',
        title: 'Règles de notification',
        canActivate: [permissionsGuard(['notifications:administrer'])],
        loadComponent: () =>
          import('./features/notifications/regles-notification').then((m) => m.ReglesNotification),
      },
      {
        path: 'notifications',
        title: 'Notifications',
        data: { preload: true },
        loadComponent: () =>
          import('./features/notifications/mes-notifications').then((m) => m.MesNotifications),
      },
      {
        path: 'workflows',
        title: 'Workflows',
        canActivate: [permissionsGuard(['settings:consulter'])],
        loadComponent: () => import('./features/workflows/workflows').then((m) => m.Workflows),
      },
      {
        path: 'entreprise',
        title: 'Entreprise',
        canActivate: [permissionsGuard(['settings:consulter'])],
        loadComponent: () =>
          import('./features/entreprise/entreprise').then((m) => m.Entreprise),
      },
      {
        path: 'settings',
        title: 'Réglages',
        canActivate: [permissionsGuard(['settings:consulter'])],
        loadComponent: () =>
          import('./features/settings/settings').then((m) => m.Settings),
      },
      {
        path: 'contacts',
        title: 'Demandes du site',
        canActivate: [permissionsGuard(['contact:consulter'])],
        loadComponent: () =>
          import('./features/contacts/contacts').then((m) => m.Contacts),
      },
      {
        path: 'audit',
        title: 'Journal d’audit',
        canActivate: [permissionsGuard(['audit:consulter'])],
        loadComponent: () =>
          import('./features/audit/audit').then((m) => m.Audit),
      },
      {
        path: 'statistiques',
        title: 'Fréquentation du site',
        canActivate: [permissionsGuard(['statistiques:consulter'])],
        loadComponent: () => import('./features/statistiques/statistiques').then((m) => m.Statistiques),
      },
      {
        path: 'content',
        title: 'Contenus du site',
        canActivate: [permissionsGuard(['content:consulter'])],
        loadComponent: () =>
          import('./features/content/content-blocks').then((m) => m.ContentBlocks),
      },
      {
        path: 'content/showcase',
        title: 'Réalisations et projets',
        canActivate: [permissionsGuard(['content:consulter'])],
        loadComponent: () =>
          import('./features/content/showcase-items/showcase-items').then(
            (m) => m.ShowcaseItems,
          ),
      },
      {
        path: 'content/cooperatives',
        pathMatch: 'full',
        redirectTo: 'content/cooperatives/terrains',
      },
      {
        path: 'content/cooperatives/:onglet',
        title: 'Coopératives d’habitat',
        canActivate: [permissionsGuard(['content:consulter'])],
        loadComponent: () =>
          import('./features/content/cooperatives/cooperatives').then((m) => m.Cooperatives),
      },
      {
        path: 'content/actualites',
        title: 'Actualités et conseils',
        canActivate: [permissionsGuard(['content:consulter'])],
        loadComponent: () =>
          import('./features/content/publications/publications').then((m) => m.Publications),
      },
      {
        path: 'content/promotions',
        title: 'Publicités du bandeau',
        canActivate: [permissionsGuard(['content:consulter'])],
        loadComponent: () =>
          import('./features/content/promotions/promotions').then((m) => m.Promotions),
      },
      {
        path: 'content/poles',
        title: 'Pôles et services',
        canActivate: [permissionsGuard(['content:consulter'])],
        loadComponent: () =>
          import('./features/content/poles/poles').then((m) => m.Poles),
      },
      {
        path: 'content/equipe',
        title: 'Équipe du site',
        canActivate: [permissionsGuard(['content:consulter'])],
        loadComponent: () =>
          import('./features/content/team/team').then((m) => m.Team),
      },
      {
        path: 'mandats/nouveau',
        title: 'Nouveau mandat',
        canDeactivate: [modificationsNonEnregistreesGuard],
        canActivate: [permissionsGuard(['mandats:creer'])],
        loadComponent: () =>
          import('./features/mandats/mandat-form/mandat-form').then(
            (m) => m.MandatForm,
          ),
      },
      {
        path: 'mandats/:id/modifier',
        title: 'Modifier le mandat',
        canDeactivate: [modificationsNonEnregistreesGuard],
        canActivate: [permissionsGuard(['mandats:modifier'])],
        loadComponent: () =>
          import('./features/mandats/mandat-form/mandat-form').then(
            (m) => m.MandatForm,
          ),
      },
      {
        path: 'mandats/:id',
        title: 'Fiche du mandat',
        canActivate: [permissionsGuard(['mandats:consulter'])],
        loadComponent: () =>
          import('./features/mandats/mandat-detail/mandat-detail').then(
            (m) => m.MandatDetail,
          ),
      },
      {
        path: 'mandats',
        title: 'Mandats',
        data: { preload: true },
        canActivate: [permissionsGuard(['mandats:consulter'])],
        loadComponent: () =>
          import('./features/mandats/mandats/mandats').then(
            (m) => m.Mandats,
          ),
      },
      {
        path: 'repertoire',
        title: 'Répertoire des personnes',
        canActivate: [permissionsGuard(['crm:consulter'])],
        loadComponent: () =>
          import('./features/personnes/personnes').then((m) => m.Personnes),
      },
      {
        path: 'proprietaires',
        title: 'Propriétaires',
        data: { preload: true },
        canActivate: [permissionsGuard(['proprietaires:consulter'])],
        loadComponent: () =>
          import('./features/proprietaires/proprietaires').then(
            (m) => m.Proprietaires,
          ),
      },
      {
        path: 'proprietaires/:id',
        title: 'Fiche du propriétaire',
        canActivate: [permissionsGuard(['proprietaires:consulter'])],
        loadComponent: () =>
          import('./features/proprietaires/proprietaire-detail/proprietaire-detail').then(
            (m) => m.ProprietaireDetail,
          ),
      },
      {
        path: 'crm/prospects/nouveau',
        title: 'Nouveau prospect',
        canDeactivate: [modificationsNonEnregistreesGuard],
        canActivate: [permissionsGuard(['crm:creer'])],
        loadComponent: () =>
          import('./features/crm/prospect-form/prospect-form').then(
            (m) => m.ProspectForm,
          ),
      },
      // Routes fixes d'abord : « ventes/:id » capturerait « objectifs » et « documents ».
      {
        path: 'documents',
        title: 'Documents',
        loadComponent: () =>
          import('./features/documents/documents').then((m) => m.DocumentsPage),
      },
      {
        path: 'visites',
        title: 'Visites de terrain',
        canActivate: [permissionsGuard(['visites:consulter'])],
        loadComponent: () => import('./features/visites/visites').then((m) => m.VisitesPage),
      },
      {
        path: 'visites/nouvelle',
        title: 'Nouvelle visite de terrain',
        canActivate: [permissionsGuard(['visites:creer'])],
        loadComponent: () => import('./features/visites/visite-nouvelle').then((m) => m.VisiteNouvellePage),
      },
      {
        path: 'visites/:id',
        title: 'Visite de terrain',
        canActivate: [permissionsGuard(['visites:consulter'])],
        loadComponent: () => import('./features/visites/visite-fiche').then((m) => m.VisiteFichePage),
      },
      {
        // Passage d'un instant, quand on change d'exercice dans l'en-tête : la page affichée est recréée.
        path: 'comptabilite/changement-exercice',
        title: 'Comptabilité',
        canActivate: [permissionsGuard(['comptabilite:consulter'])],
        loadComponent: () =>
          import('./features/comptabilite/changement-exercice').then((m) => m.ChangementExercicePage),
      },
      {
        path: 'comptabilite/plan',
        title: 'Plan comptable',
        canActivate: [permissionsGuard(['comptabilite:consulter'])],
        loadComponent: () => import('./features/comptabilite/plan-comptable').then((m) => m.PlanComptablePage),
      },
      {
        path: 'comptabilite/plan/nouveau',
        title: 'Nouveau compte',
        canActivate: [permissionsGuard(['comptabilite:administrer'])],
        canDeactivate: [modificationsNonEnregistreesGuard],
        loadComponent: () => import('./features/comptabilite/compte-nouveau').then((m) => m.CompteNouveauPage),
      },
      {
        path: 'comptabilite/plan/import',
        title: 'Importer un plan comptable',
        canActivate: [permissionsGuard(['comptabilite:administrer'])],
        loadComponent: () => import('./features/comptabilite/plan-import').then((m) => m.PlanImportPage),
      },
      {
        path: 'comptabilite/plan/:numero',
        title: 'Compte du plan comptable',
        canActivate: [permissionsGuard(['comptabilite:consulter'])],
        canDeactivate: [modificationsNonEnregistreesGuard],
        loadComponent: () => import('./features/comptabilite/compte-fiche').then((m) => m.CompteFichePage),
      },
      {
        path: 'comptabilite/exercices',
        title: 'Exercices comptables',
        canActivate: [permissionsGuard(['comptabilite:consulter'])],
        loadComponent: () => import('./features/comptabilite/exercices').then((m) => m.ExercicesComptablesPage),
      },
      {
        path: 'comptabilite/pieces',
        title: 'Saisie des pièces',
        canActivate: [permissionsGuard(['comptabilite:consulter'])],
        loadComponent: () => import('./features/comptabilite/pieces').then((m) => m.PiecesPage),
      },
      {
        path: 'comptabilite/pieces/nouvelle',
        title: 'Nouvelle pièce',
        canActivate: [permissionsGuard(['comptabilite:creer'])],
        canDeactivate: [modificationsNonEnregistreesGuard],
        loadComponent: () =>
          import('./features/comptabilite/piece-saisie').then((m) => m.PieceSaisiePage),
      },
      {
        path: 'comptabilite/pieces/:id',
        title: 'Pièce comptable',
        canActivate: [permissionsGuard(['comptabilite:consulter'])],
        canDeactivate: [modificationsNonEnregistreesGuard],
        loadComponent: () =>
          import('./features/comptabilite/piece-saisie').then((m) => m.PieceSaisiePage),
      },
      {
        path: 'comptabilite/a-comptabiliser',
        title: 'À comptabiliser',
        canActivate: [permissionsGuard(['comptabilite:consulter'])],
        canDeactivate: [modificationsNonEnregistreesGuard],
        loadComponent: () =>
          import('./features/comptabilite/a-comptabiliser').then((m) => m.AComptabiliserPage),
      },
      {
        path: 'comptabilite/etats',
        title: 'États comptables',
        canActivate: [permissionsGuard(['comptabilite:consulter'])],
        loadComponent: () =>
          import('./features/comptabilite/etats-comptables').then((m) => m.EtatsComptablesPage),
      },
      {
        path: 'comptabilite/etats-financiers',
        title: 'États financiers SYSCOHADA',
        canActivate: [permissionsGuard(['comptabilite:consulter'])],
        loadComponent: () =>
          import('./features/comptabilite/etats-financiers').then((m) => m.EtatsFinanciersPage),
      },
      {
        path: 'comptabilite/analytique',
        title: 'Analytique',
        canActivate: [permissionsGuard(['comptabilite:consulter'])],
        loadComponent: () =>
          import('./features/comptabilite/analytique').then((m) => m.AnalytiquePage),
      },
      {
        path: 'comptabilite/sage',
        title: 'Échanges avec Sage',
        canActivate: [permissionsGuard(['comptabilite:consulter'])],
        loadComponent: () =>
          import('./features/comptabilite/echanges-sage').then((m) => m.EchangesSagePage),
      },
      {
        path: 'comptabilite/sage/format',
        title: 'Format du fichier pour Sage',
        canActivate: [permissionsGuard(['comptabilite:consulter'])],
        canDeactivate: [modificationsNonEnregistreesGuard],
        loadComponent: () =>
          import('./features/comptabilite/format-sage').then((m) => m.FormatSagePage),
      },
      {
        path: 'comptabilite/tableau-de-bord',
        title: 'Tableau de bord comptable',
        canActivate: [permissionsGuard(['comptabilite:consulter'])],
        loadComponent: () =>
          import('./features/comptabilite/tableau-de-bord-comptable').then(
            (m) => m.TableauDeBordComptablePage,
          ),
      },
      {
        path: 'comptabilite/tiers',
        title: 'Plan tiers',
        canActivate: [permissionsGuard(['comptabilite:consulter'])],
        loadComponent: () => import('./features/comptabilite/plan-tiers').then((m) => m.PlanTiersPage),
      },
      {
        path: 'comptabilite/tiers/nouveau-fournisseur',
        title: 'Nouveau fournisseur',
        canActivate: [permissionsGuard(['comptabilite:creer'])],
        canDeactivate: [modificationsNonEnregistreesGuard],
        loadComponent: () =>
          import('./features/comptabilite/fournisseur-nouveau').then((m) => m.FournisseurNouveauPage),
      },
      {
        path: 'comptabilite/tiers/:code',
        title: 'Compte tiers',
        canActivate: [permissionsGuard(['comptabilite:consulter'])],
        canDeactivate: [modificationsNonEnregistreesGuard],
        loadComponent: () => import('./features/comptabilite/tiers-fiche').then((m) => m.TiersFichePage),
      },
      {
        path: 'comptabilite/lettrage',
        title: 'Lettrage',
        canActivate: [permissionsGuard(['comptabilite:consulter'])],
        canDeactivate: [modificationsNonEnregistreesGuard],
        loadComponent: () => import('./features/comptabilite/lettrage').then((m) => m.LettragePage),
      },
      {
        path: 'comptabilite/balance-agee',
        title: 'Balance âgée des tiers',
        canActivate: [permissionsGuard(['comptabilite:consulter'])],
        loadComponent: () => import('./features/comptabilite/balance-agee').then((m) => m.BalanceAgeePage),
      },
      {
        path: 'comptabilite/rapprochement',
        title: 'Pointage bancaire',
        canActivate: [permissionsGuard(['comptabilite:consulter'])],
        canDeactivate: [modificationsNonEnregistreesGuard],
        loadComponent: () =>
          import('./features/comptabilite/rapprochement-bancaire').then((m) => m.RapprochementBancairePage),
      },
      {
        path: 'comptabilite/tva',
        title: 'TVA et retenues',
        canActivate: [permissionsGuard(['comptabilite:consulter'])],
        canDeactivate: [modificationsNonEnregistreesGuard],
        loadComponent: () => import('./features/comptabilite/tva').then((m) => m.TvaPage),
      },
      {
        path: 'comptabilite/cloture-mois',
        title: 'Clôture du mois',
        canActivate: [permissionsGuard(['comptabilite:consulter'])],
        canDeactivate: [modificationsNonEnregistreesGuard],
        loadComponent: () =>
          import('./features/comptabilite/cloture-mois').then((m) => m.ClotureMoisPage),
      },
      {
        path: 'comptabilite/cloture-exercice',
        title: 'Clôture de l’exercice',
        canActivate: [permissionsGuard(['comptabilite:consulter'])],
        loadComponent: () =>
          import('./features/comptabilite/cloture-exercice').then((m) => m.ClotureExercicePage),
      },
      {
        path: 'comptabilite/cloture-exercice/regularisation',
        title: 'Nouvelle régularisation',
        canActivate: [permissionsGuard(['comptabilite:creer'])],
        canDeactivate: [modificationsNonEnregistreesGuard],
        loadComponent: () =>
          import('./features/comptabilite/regularisation-saisie').then(
            (m) => m.RegularisationSaisiePage,
          ),
      },
      {
        path: 'comptabilite/cloture-exercice/affectation',
        title: 'Affectation du résultat',
        canActivate: [permissionsGuard(['comptabilite:administrer'])],
        canDeactivate: [modificationsNonEnregistreesGuard],
        loadComponent: () =>
          import('./features/comptabilite/affectation-resultat').then(
            (m) => m.AffectationResultatPage,
          ),
      },
      {
        path: 'comptabilite/immobilisations',
        title: 'Immobilisations',
        canActivate: [permissionsGuard(['comptabilite:consulter'])],
        loadComponent: () =>
          import('./features/comptabilite/immobilisations').then((m) => m.ImmobilisationsPage),
      },
      {
        path: 'comptabilite/immobilisations/nouvelle',
        title: 'Nouvelle immobilisation',
        canActivate: [permissionsGuard(['comptabilite:creer'])],
        canDeactivate: [modificationsNonEnregistreesGuard],
        loadComponent: () =>
          import('./features/comptabilite/immobilisation-saisie').then((m) => m.ImmobilisationSaisiePage),
      },
      {
        path: 'comptabilite/immobilisations/:id/modifier',
        title: 'Modifier l’immobilisation',
        canActivate: [permissionsGuard(['comptabilite:modifier'])],
        canDeactivate: [modificationsNonEnregistreesGuard],
        loadComponent: () =>
          import('./features/comptabilite/immobilisation-saisie').then((m) => m.ImmobilisationSaisiePage),
      },
      {
        path: 'comptabilite/immobilisations/:id',
        title: 'Immobilisation',
        canActivate: [permissionsGuard(['comptabilite:consulter'])],
        canDeactivate: [modificationsNonEnregistreesGuard],
        loadComponent: () =>
          import('./features/comptabilite/immobilisation').then((m) => m.ImmobilisationPage),
      },
      {
        path: 'comptabilite/reprise',
        title: 'Reprise à la date de bascule',
        canActivate: [permissionsGuard(['comptabilite:consulter'])],
        canDeactivate: [modificationsNonEnregistreesGuard],
        loadComponent: () => import('./features/comptabilite/reprise').then((m) => m.ReprisePage),
      },
      {
        path: 'comptabilite/parametres',
        title: 'Paramètres de la comptabilité',
        canActivate: [permissionsGuard(['comptabilite:consulter'])],
        loadComponent: () =>
          import('./features/comptabilite/parametres-comptables').then((m) => m.ParametresComptablesPage),
      },
      {
        path: 'materiel',
        title: 'Patrimoine matériel',
        canActivate: [permissionsGuard(['materiel:consulter'])],
        loadComponent: () => import('./features/materiel/materiel').then((m) => m.MaterielPage),
      },
      {
        path: 'materiel/inventaire',
        title: 'Inventaire du matériel',
        canActivate: [permissionsGuard(['materiel:modifier'])],
        loadComponent: () => import('./features/materiel/inventaire').then((m) => m.InventaireMaterielPage),
      },
      {
        path: 'materiel/nouveau',
        title: 'Nouveau matériel',
        canActivate: [permissionsGuard(['materiel:creer'])],
        loadComponent: () => import('./features/materiel/materiel-nouveau').then((m) => m.MaterielNouveauPage),
      },
      {
        path: 'materiel/:id',
        title: 'Fiche du matériel',
        canActivate: [permissionsGuard(['materiel:consulter'])],
        loadComponent: () => import('./features/materiel/materiel-fiche').then((m) => m.MaterielFichePage),
      },
      {
        path: 'protocoles',
        title: 'Protocoles et signatures',
        canActivate: [permissionsGuard(['protocoles:consulter'])],
        loadComponent: () =>
          import('./features/protocoles/protocoles').then((m) => m.ProtocolesPage),
      },
      {
        path: 'ventes/commissions',
        title: 'Commissions',
        canActivate: [permissionsGuard(['ventes:consulter'])],
        loadComponent: () => import('./features/ventes/commissions/mes-commissions').then((m) => m.MesCommissionsComponent),
      },
      {
        path: 'ventes/objectifs',
        title: 'Objectifs de vente',
        canActivate: [permissionsGuard(['ventes:consulter'])],
        loadComponent: () =>
          import('./features/ventes/objectifs/objectifs').then((m) => m.Objectifs),
      },
      {
        path: 'ventes/documents',
        title: 'Documents de vente',
        canActivate: [permissionsGuard(['ventes:consulter'])],
        loadComponent: () =>
          import('./features/ventes/documents/documents').then(
            (m) => m.VenteDocumentsPage,
          ),
      },
      {
        path: 'ventes/:id',
        title: 'Dossier de vente',
        data: { preload: true },
        canActivate: [permissionsGuard(['ventes:consulter'])],
        loadComponent: () =>
          import('./features/ventes/vente-detail/vente-detail').then(
            (m) => m.VenteDetailPage,
          ),
      },
      {
        path: 'ventes',
        title: 'Dossiers de vente',
        data: { preload: true },
        canActivate: [permissionsGuard(['ventes:consulter'])],
        loadComponent: () =>
          import('./features/ventes/ventes').then((m) => m.Ventes),
      },
      {
        path: 'crm/prospects/:id/modifier',
        title: 'Modifier le prospect',
        canDeactivate: [modificationsNonEnregistreesGuard],
        canActivate: [permissionsGuard(['crm:modifier'])],
        loadComponent: () =>
          import('./features/crm/prospect-form/prospect-form').then(
            (m) => m.ProspectForm,
          ),
      },
      // L'ancienne « vue 360° » est intégrée à la fiche prospect.
      { path: 'crm/prospects/:id/360', redirectTo: 'crm/prospects/:id' },
      {
        path: 'crm/prospects/:id',
        title: 'Fiche du prospect',
        data: { preload: true },
        canActivate: [permissionsGuard(['crm:consulter'])],
        loadComponent: () =>
          import('./features/crm/prospect-detail/prospect-detail').then(
            (m) => m.ProspectDetail,
          ),
      },
      {
        path: 'demarches/missions/nouvelle',
        title: 'Nouvelle mission',
        canDeactivate: [modificationsNonEnregistreesGuard],
        canActivate: [permissionsGuard(['demarches:creer'])],
        loadComponent: () =>
          import('./features/demarches/mission-form/mission-form').then(
            (m) => m.MissionForm,
          ),
      },
      {
        // Lecture d'une pièce venue de n'importe quel écran (chantier, bien, mandat…) : le lien signé suffit comme droit.
        path: 'lecture',
        title: 'Lecture d’une pièce',
        loadComponent: () =>
          import('./features/demarches/piece-lecteur/piece-lecteur').then(
            (m) => m.PieceLecteurPage,
          ),
      },
      {
        path: 'demarches/missions/:id/protocole/edition',
        title: 'Modifier le protocole',
        canDeactivate: [modificationsNonEnregistreesGuard],
        canActivate: [permissionsGuard(['demarches:valider'])],
        loadComponent: () =>
          import('./features/demarches/protocole-edition/protocole-edition').then(
            (m) => m.ProtocoleEditionPage,
          ),
      },
      {
        path: 'demarches/missions/:id/pieces/:documentId',
        title: 'Pièce du dossier',
        canActivate: [permissionsGuard(['demarches:consulter'])],
        loadComponent: () =>
          import('./features/demarches/piece-lecteur/piece-lecteur').then(
            (m) => m.PieceLecteurPage,
          ),
      },
      {
        path: 'demarches/missions/:id',
        title: 'Mission de vérification',
        canActivate: [permissionsGuard(['demarches:consulter'])],
        loadComponent: () =>
          import('./features/demarches/mission-detail/mission-detail').then(
            (m) => m.MissionDetail,
          ),
      },
      {
        path: 'demarches/missions',
        title: 'Vérifications et démarches',
        canActivate: [permissionsGuard(['demarches:consulter'])],
        loadComponent: () =>
          import('./features/demarches/missions/missions').then((m) => m.Missions),
      },
      {
        path: 'locatif/immeubles/nouveau',
        title: 'Nouvel immeuble',
        canDeactivate: [modificationsNonEnregistreesGuard],
        canActivate: [permissionsGuard(['locatif:creer'])],
        loadComponent: () =>
          import('./features/locatif/immeubles/immeuble-form/immeuble-form').then((m) => m.ImmeubleForm),
      },
      {
        path: 'locatif/immeubles/:id/modifier',
        title: 'Modifier la propriété',
        canDeactivate: [modificationsNonEnregistreesGuard],
        canActivate: [permissionsGuard(['locatif:modifier'])],
        loadComponent: () =>
          import('./features/locatif/immeubles/immeuble-form/immeuble-form').then((m) => m.ImmeubleForm),
      },
      {
        path: 'locatif/immeubles/:id',
        title: 'Fiche de la propriété',
        canActivate: [permissionsGuard(['locatif:consulter'])],
        loadComponent: () =>
          import('./features/locatif/immeubles/immeuble-detail/immeuble-detail').then(
            (m) => m.ImmeubleDetailPage,
          ),
      },
      {
        path: 'locatif/immeubles',
        title: 'Immeubles',
        canActivate: [permissionsGuard(['locatif:consulter'])],
        loadComponent: () =>
          import('./features/locatif/immeubles/immeubles').then((m) => m.Immeubles),
      },
      {
        path: 'locatif/biens/nouveau',
        title: 'Nouveau bien locatif',
        canDeactivate: [modificationsNonEnregistreesGuard],
        canActivate: [permissionsGuard(['locatif:creer'])],
        loadComponent: () =>
          import('./features/locatif/bien-form/bien-form').then((m) => m.BienForm),
      },
      {
        path: 'locatif/biens/:id',
        title: 'Fiche du bien locatif',
        canActivate: [permissionsGuard(['locatif:consulter'])],
        loadComponent: () =>
          import('./features/locatif/bien-detail/bien-detail').then(
            (m) => m.BienDetailPage,
          ),
      },
      {
        path: 'locatif/biens',
        title: 'Gestion locative',
        canActivate: [permissionsGuard(['locatif:consulter'])],
        loadComponent: () =>
          import('./features/locatif/biens/biens').then((m) => m.Biens),
      },
      {
        path: 'locatif/sejours/:id',
        title: 'Séjour',
        canActivate: [permissionsGuard(['locatif:consulter'])],
        loadComponent: () =>
          import('./features/locatif/sejours/sejour-detail/sejour-detail').then(
            (m) => m.SejourDetailPage,
          ),
      },
      {
        path: 'locatif/sejours',
        title: 'Séjours de courte durée',
        canActivate: [permissionsGuard(['locatif:consulter'])],
        loadComponent: () =>
          import('./features/locatif/sejours/sejours').then((m) => m.Sejours),
      },
      {
        path: 'locatif/resiliations',
        title: 'Résiliations',
        canActivate: [permissionsGuard(['locatif:consulter'])],
        loadComponent: () =>
          import('./features/locatif/resiliations/resiliations').then(
            (m) => m.Resiliations,
          ),
      },
      {
        path: 'locatif/relances',
        title: 'Relances de loyers',
        canActivate: [permissionsGuard(['locatif:consulter'])],
        loadComponent: () =>
          import('./features/locatif/relances/relances').then((m) => m.Relances),
      },
      {
        path: 'locatif/locataires/:id',
        title: 'Fiche du locataire',
        canActivate: [permissionsGuard(['locatif:consulter'])],
        loadComponent: () =>
          import('./features/locatif/locataires/locataire-detail/locataire-detail').then(
            (m) => m.LocataireDetail,
          ),
      },
      {
        path: 'locatif/locataires',
        title: 'Locataires',
        canActivate: [permissionsGuard(['locatif:consulter'])],
        loadComponent: () =>
          import('./features/locatif/locataires/locataires').then((m) => m.Locataires),
      },
      {
        path: 'construction/chantiers/nouveau',
        title: 'Nouveau chantier',
        canDeactivate: [modificationsNonEnregistreesGuard],
        canActivate: [permissionsGuard(['construction:creer'])],
        loadComponent: () =>
          import('./features/construction/chantier-form/chantier-form').then(
            (m) => m.ChantierForm,
          ),
      },
      {
        path: 'construction/chantiers/:id',
        title: 'Fiche du chantier',
        canActivate: [permissionsGuard(['construction:consulter'])],
        loadComponent: () =>
          import('./features/construction/chantier-detail/chantier-detail').then(
            (m) => m.ChantierDetailPage,
          ),
      },
      {
        path: 'construction/chantiers',
        title: 'Chantiers',
        canActivate: [permissionsGuard(['construction:consulter'])],
        loadComponent: () =>
          import('./features/construction/chantiers/chantiers').then(
            (m) => m.Chantiers,
          ),
      },
      {
        path: 'crm/prospects',
        title: 'Prospects',
        data: { preload: true },
        canActivate: [permissionsGuard(['crm:consulter'])],
        loadComponent: () =>
          import('./features/crm/prospects/prospects').then(
            (m) => m.Prospects,
          ),
      },
    ],
  },
  { path: '**', redirectTo: 'dashboard' },
];
