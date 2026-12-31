/** Chemins de routes centralisés — évite les chaînes dupliquées dans Header/Footer/liens internes. */
export const ROUTES = {
  home: '/',
  catalog: '/terrains',
  terrainDetail: (id: string) => `/terrains/${id}`,
  /** Tous les lotissements en vente. */
  lotissements: '/lotissements',
  /** Un lotissement et la grille de ses lots libres. */
  programme: (id: string) => `/lotissements/${id}`,
  /** Annonces de location (biens en gestion locative publiés par MTM). */
  locations: '/locations',
  locationDetail: (id: string) => `/locations/${id}`,
  /** Biens et locations mis de côté par le visiteur (gardés sur son appareil). */
  favoris: '/favoris',
  about: '/a-propos',
  /** Tous les pôles d'activité de MTM (liste gérée dans le back-office). */
  services: '/nos-services',
  /** Page d'un pôle (clean, conciergerie, maintenance…), sous la liste de tous les services. */
  servicePole: (slug: string) => `/nos-services/${slug}`,
  gestionLocative: '/gestion-locative',
  construction: '/construction',
  demarches: '/demarches-administratives',
  /** Page des coopératives d'habitat : réalisations, terrains proposés et demande de partenariat. */
  cooperative: '/cooperative-habitat',
  cooperativeTerrain: (slug: string) => `/cooperative-habitat/terrains/${slug}`,
  cooperativeRealisation: (slug: string) => `/cooperative-habitat/realisations/${slug}`,
  realisations: '/realisations',
  projetsAVenir: '/projets-a-venir',
  /** Fiche d'une réalisation ou d'un projet à venir, sous sa liste d'origine. */
  showcaseDetail: (category: string, id: string) =>
    `${category === 'projet_a_venir' ? '/projets-a-venir' : '/realisations'}/${id}`,
  actualites: '/actualites',
  contact: '/contact',
  mentionsLegales: '/mentions-legales',
  confidentialite: '/confidentialite',
  clientLogin: '/espace-client/connexion',
  /** Espace client : une application à part (sans en-tête ni pied de page du site). */
  clientPortal: '/espace-client',
  clientDossiers: '/espace-client/dossiers',
  clientMissions: '/espace-client/verifications',
  clientDemandes: '/espace-client/demandes',
  clientCompte: '/espace-client/compte',
  clientNotifications: '/espace-client/notifications',
  clientDocuments: '/espace-client/documents',
  /** Gestion locative (J2.1) : visibles seulement pour un compte propriétaire ou locataire. */
  clientProprietaire: '/espace-client/mon-bien',
  clientLocataire: '/espace-client/ma-location',
  clientChantiers: '/espace-client/mon-chantier',
} as const;
