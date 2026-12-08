import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { comptesDuPlanDeReference } from '../src/modules/comptabilite/plan-reference';

const prisma = new PrismaClient();

// Actions génériques conformes à la section 24 du cahier des charges.
const ACTIONS = [
  'consulter',
  'creer',
  'modifier',
  'valider',
  'supprimer',
  'exporter',
  'payer',
  'publier',
  'administrer',
] as const;

// Ressources couvertes par le système MTM.
const PHASE_1_RESOURCES = [
  'terrains',
  'mandats',
  'crm',
  'users',
  'roles',
  'settings',
  'audit',
  'content',
  'contact',
  'proprietaires',
  'ventes',
  'protocoles',
  'materiel',
  'visites',
  'clients',
  'demarches',
  'locatif',
  'construction',
  'taches',
  'agenda',
  'messages',
  'notifications',
  'finances',
  'rapports',
  'comptabilite',
] as const;

// Rôles initiaux recommandés par la section 24 du CDC.
const INITIAL_ROLES = [
  {
    name: 'administrateur',
    description: 'Accès complet au système',
    isSystem: true,
  },
  { name: 'direction', description: 'Direction MTM Immobilier' },
  {
    name: 'secretaire',
    description:
      'Secrétariat : crée les dossiers, dépose les protocoles et les pièces, suit les signatures (sans suppression définitive)',
  },
  {
    name: 'manager',
    description:
      "Manager : second niveau d'encadrement — objectifs, validation des commissions, dossiers bloqués",
  },
  {
    name: 'responsable_commercial',
    description:
      "Responsable commercial : chef d'équipe terrain — fiches, mandats, affectations, estimation des commissions",
  },
  { name: 'commercial', description: 'Commercial' },
  {
    name: 'comptable',
    description:
      'Comptabilité : contrôle des encaissements et paiement des commissions (phase 1)',
  },
  {
    name: 'responsable_gestion_locative',
    description: 'Responsable gestion locative',
  },
  {
    name: 'responsable_demarches',
    description: 'Responsable démarches administratives',
  },
  { name: 'responsable_construction', description: 'Responsable construction' },
  { name: 'rh', description: 'Ressources humaines' },
  { name: 'client', description: 'Client MTM Immobilier' },
];

async function main(): Promise<void> {
  console.log('Seed Phase 0 — démarrage');

  // Le mot de passe initial ne sert qu'à créer le compte administrateur la
  // première fois. Le seed tourne à chaque déploiement : une fois le compte
  // créé (et son mot de passe changé par son titulaire), la variable peut
  // être retirée sans bloquer les déploiements suivants.
  const adminEmail = process.env.SEED_ADMIN_EMAIL ?? 'admin@mtm-immobilier.sn';
  const adminPassword = process.env.SEED_ADMIN_PASSWORD;
  const adminParDefautExiste = Boolean(
    await prisma.user.findUnique({
      where: { email: adminEmail },
      select: { id: true },
    }),
  );
  // Un administrateur existe déjà sous une autre adresse (cas de la production,
  // où le compte réel a remplacé celui par défaut) : inutile d'en recréer un.
  const unAdministrateurExiste = Boolean(
    await prisma.userRole.findFirst({
      where: { role: { name: 'administrateur' }, user: { isActive: true } },
      select: { userId: true },
    }),
  );
  const adminExists = adminParDefautExiste || unAdministrateurExiste;
  if (!adminExists && (!adminPassword || adminPassword.length < 12)) {
    throw new Error(
      'SEED_ADMIN_PASSWORD doit être configuré (12 caractères minimum) pour créer le compte administrateur',
    );
  }

  // --- Permissions ---
  const permissions = [
    {
      name: 'terrains:consulter_financier',
      resource: 'terrains',
      action: 'consulter_financier',
      description:
        "Consulter les prix d'acquisition, marges et commissions des terrains",
    },
    {
      name: 'ventes:consulter_financier',
      resource: 'ventes',
      action: 'consulter_financier',
      description:
        'Consulter les montants, commissions et soldes des dossiers de vente',
    },
  ];
  for (const resource of PHASE_1_RESOURCES) {
    for (const action of ACTIONS) {
      permissions.push({
        name: `${resource}:${action}`,
        resource,
        action,
        description: `${action} sur ${resource}`,
      });
    }
  }

  for (const permission of permissions) {
    await prisma.permission.upsert({
      where: { name: permission.name },
      update: {},
      create: permission,
    });
  }
  console.log(`  ${permissions.length} permissions créées/à jour`);

  // --- Permissions CRM (J1.5) ---
  const crmPermissions = [
    {
      name: 'crm:consulter',
      resource: 'crm',
      action: 'consulter',
      description: 'Consulter les prospects et le pipeline',
    },
    {
      name: 'crm:creer',
      resource: 'crm',
      action: 'creer',
      description: 'Créer des prospects et activités',
    },
    {
      name: 'crm:modifier',
      resource: 'crm',
      action: 'modifier',
      description: 'Modifier des prospects et activités',
    },
    {
      name: 'crm:supprimer',
      resource: 'crm',
      action: 'supprimer',
      description: 'Supprimer des prospects et activités',
    },
    {
      name: 'crm:exporter',
      resource: 'crm',
      action: 'exporter',
      description: 'Exporter la liste des prospects (export tracé)',
    },
    {
      name: 'crm:identite',
      resource: 'crm',
      action: 'identite',
      description:
        'Voir et saisir l’identité d’un client (naissance, pièce d’identité)',
    },
  ];
  for (const permission of crmPermissions) {
    await prisma.permission.upsert({
      where: { name: permission.name },
      update: {},
      create: permission,
    });
  }

  // --- Permission d'autorisation de la Direction (trésorerie et contrôle financier) ---
  await prisma.permission.upsert({
    where: { name: 'finances:autoriser' },
    update: {},
    create: {
      name: 'finances:autoriser',
      resource: 'finances',
      action: 'autoriser',
      description:
        'Autoriser une dépense au-delà du premier seuil, un reversement, un remboursement, une correction ou un écart de caisse',
    },
  });

  // --- Statistiques de fréquentation du site public ---
  await prisma.permission.upsert({
    where: { name: 'statistiques:consulter' },
    update: {},
    create: {
      name: 'statistiques:consulter',
      resource: 'statistiques',
      action: 'consulter',
      description:
        'Consulter les statistiques de visites du site public et les vues par bien',
    },
  });

  // --- Comptabilité générale : rouvrir un mois clôturé est réservé à la Direction ---
  await prisma.permission.upsert({
    where: { name: 'comptabilite:rouvrir' },
    update: {},
    create: {
      name: 'comptabilite:rouvrir',
      resource: 'comptabilite',
      action: 'rouvrir',
      description:
        'Rouvrir un mois comptable clôturé (motif obligatoire, consigné dans l’historique)',
    },
  });

  // --- Rôles ---
  for (const role of INITIAL_ROLES) {
    await prisma.role.upsert({
      where: { name: role.name },
      update: {},
      create: role,
    });
  }
  console.log(`  ${INITIAL_ROLES.length} rôles créés/à jour`);

  // --- Le rôle administrateur reçoit toutes les permissions ---
  const adminRole = await prisma.role.findUniqueOrThrow({
    where: { name: 'administrateur' },
  });
  const allPermissions = await prisma.permission.findMany();

  for (const permission of allPermissions) {
    await prisma.rolePermission.upsert({
      where: {
        roleId_permissionId: {
          roleId: adminRole.id,
          permissionId: permission.id,
        },
      },
      update: {},
      create: { roleId: adminRole.id, permissionId: permission.id },
    });
  }
  console.log('  Rôle administrateur : toutes permissions attribuées');

  // --- Permissions financières ventes par rôle ---
  const ventesFinancialPermission = await prisma.permission.findUniqueOrThrow({
    where: { name: 'ventes:consulter_financier' },
  });
  for (const roleName of [
    'direction',
    'comptable',
    'manager',
    'responsable_commercial',
  ]) {
    const role = await prisma.role.findUniqueOrThrow({
      where: { name: roleName },
    });
    await prisma.rolePermission.upsert({
      where: {
        roleId_permissionId: {
          roleId: role.id,
          permissionId: ventesFinancialPermission.id,
        },
      },
      update: {},
      create: { roleId: role.id, permissionId: ventesFinancialPermission.id },
    });
  }

  // --- Permissions financières terrains par rôle ---
  const financialPermission = await prisma.permission.findUniqueOrThrow({
    where: { name: 'terrains:consulter_financier' },
  });
  for (const roleName of ['direction', 'comptable', 'manager']) {
    const role = await prisma.role.findUniqueOrThrow({
      where: { name: roleName },
    });
    await prisma.rolePermission.upsert({
      where: {
        roleId_permissionId: {
          roleId: role.id,
          permissionId: financialPermission.id,
        },
      },
      update: {},
      create: { roleId: role.id, permissionId: financialPermission.id },
    });
  }

  // --- Permissions CRM par rôle métier ---
  const crmPermissionNames = [
    'crm:consulter',
    'crm:creer',
    'crm:modifier',
    'crm:supprimer',
    'crm:exporter',
    'crm:identite',
  ];
  const commercialPermissionNames = [
    'crm:consulter',
    'crm:creer',
    'crm:modifier',
  ];

  // La direction a la vue complète sur l'activité commerciale (section 24
  // CDC) : elle consulte et arbitre les prospects comme un manager.
  for (const roleName of ['manager', 'responsable_commercial', 'direction']) {
    const role = await prisma.role.findUniqueOrThrow({
      where: { name: roleName },
    });
    for (const permissionName of crmPermissionNames) {
      const permission = await prisma.permission.findUniqueOrThrow({
        where: { name: permissionName },
      });
      await prisma.rolePermission.upsert({
        where: {
          roleId_permissionId: { roleId: role.id, permissionId: permission.id },
        },
        update: {},
        create: { roleId: role.id, permissionId: permission.id },
      });
    }
    console.log(`  Rôle ${roleName} : permissions CRM attribuées`);
  }

  const commercialRole = await prisma.role.findUniqueOrThrow({
    where: { name: 'commercial' },
  });
  for (const permissionName of commercialPermissionNames) {
    const permission = await prisma.permission.findUniqueOrThrow({
      where: { name: permissionName },
    });
    await prisma.rolePermission.upsert({
      where: {
        roleId_permissionId: {
          roleId: commercialRole.id,
          permissionId: permission.id,
        },
      },
      update: {},
      create: { roleId: commercialRole.id, permissionId: permission.id },
    });
  }
  console.log('  Rôle commercial : permissions CRM limitées attribuées');

  // --- Permissions des démarches administratives (J2.2, section 14 CDC) ---
  // Le responsable des démarches pilote le service ; l'encadrement supervise ;
  // un commercial peut porter une mission pour son client de la diaspora.
  const demarchesPermissionsByRole: Record<string, string[]> = {
    responsable_demarches: [
      'demarches:consulter',
      'demarches:creer',
      'demarches:modifier',
      'demarches:valider',
      'demarches:publier',
      'demarches:exporter',
      'terrains:consulter',
      'crm:consulter',
      // Les factures et rapports de mission portent l'identité du client.
      'crm:identite',
    ],
    commercial: [
      'demarches:consulter',
      'demarches:creer',
      'demarches:modifier',
    ],
    responsable_commercial: [
      'demarches:consulter',
      'demarches:creer',
      'demarches:modifier',
      'demarches:valider',
      'demarches:publier',
    ],
    manager: [
      'demarches:consulter',
      'demarches:creer',
      'demarches:modifier',
      'demarches:valider',
      'demarches:publier',
      'demarches:exporter',
      'demarches:administrer',
    ],
    direction: [
      'demarches:consulter',
      'demarches:creer',
      'demarches:modifier',
      'demarches:valider',
      'demarches:publier',
      'demarches:exporter',
      'demarches:supprimer',
      'demarches:administrer',
    ],
    comptable: ['demarches:consulter'],
  };
  for (const [roleName, permissionNames] of Object.entries(
    demarchesPermissionsByRole,
  )) {
    const role = await prisma.role.findUniqueOrThrow({
      where: { name: roleName },
    });
    for (const permissionName of permissionNames) {
      const permission = await prisma.permission.findUniqueOrThrow({
        where: { name: permissionName },
      });
      await prisma.rolePermission.upsert({
        where: {
          roleId_permissionId: { roleId: role.id, permissionId: permission.id },
        },
        update: {},
        create: { roleId: role.id, permissionId: permission.id },
      });
    }
  }
  console.log('  Permissions démarches J2.2 attribuées');

  // --- Permissions gestion locative (J2.1, section 15 CDC) par rôle ---
  // Le responsable gestion locative pilote le service ; l'encadrement supervise.
  const locatifPermissionsByRole: Record<string, string[]> = {
    // La location est portée par les commerciaux : chacun gère ses propres biens
    // (périmètre limité à ses biens, voir LocatifAccessService). La publication,
    // la validation et les sorties d'argent restent à la gestion locative.
    commercial: [
      'locatif:consulter',
      'locatif:creer',
      'locatif:modifier',
      'locatif:exporter',
      'clients:creer',
    ],
    responsable_commercial: [
      'locatif:consulter',
      'locatif:creer',
      'locatif:modifier',
      'locatif:exporter',
      'clients:creer',
    ],
    responsable_gestion_locative: [
      'locatif:consulter',
      'locatif:creer',
      'locatif:modifier',
      'locatif:valider',
      'locatif:publier',
      'locatif:exporter',
      // Restitution de caution : sortie de trésorerie réservée par la section 24.
      'locatif:payer',
      'proprietaires:consulter',
      'clients:creer',
    ],
    manager: [
      'locatif:consulter',
      'locatif:creer',
      'locatif:modifier',
      'locatif:valider',
      'locatif:publier',
      'locatif:exporter',
      'locatif:payer',
      'locatif:administrer',
    ],
    direction: [
      'locatif:consulter',
      'locatif:creer',
      'locatif:modifier',
      'locatif:valider',
      'locatif:publier',
      'locatif:exporter',
      'locatif:payer',
      'locatif:supprimer',
      'locatif:administrer',
    ],
    // Le comptable contrôle les encaissements et les décaissements (section 24) :
    // il valide ou rejette les versements sans porter de bien lui-même.
    comptable: [
      'locatif:consulter',
      'locatif:valider',
      'locatif:payer',
      'locatif:exporter',
    ],
  };
  for (const [roleName, permissionNames] of Object.entries(
    locatifPermissionsByRole,
  )) {
    const role = await prisma.role.findUniqueOrThrow({
      where: { name: roleName },
    });
    for (const permissionName of permissionNames) {
      const permission = await prisma.permission.findUniqueOrThrow({
        where: { name: permissionName },
      });
      await prisma.rolePermission.upsert({
        where: {
          roleId_permissionId: { roleId: role.id, permissionId: permission.id },
        },
        update: {},
        create: { roleId: role.id, permissionId: permission.id },
      });
    }
  }
  console.log('  Permissions gestion locative J2.1 attribuées');

  // --- Permissions construction (J2.3, section 16 CDC) par rôle ---
  // Le responsable construction conduit les chantiers ; l'encadrement
  // supervise ; la comptabilité contrôle les dépenses sans en engager.
  const constructionPermissionsByRole: Record<string, string[]> = {
    responsable_construction: [
      'construction:consulter',
      'construction:creer',
      'construction:modifier',
      'construction:valider',
      'construction:publier',
      'construction:exporter',
      // Engagement de dépenses de chantier : sortie de trésorerie
      // réservée par la section 24.
      'construction:payer',
      'clients:creer',
    ],
    manager: [
      'construction:consulter',
      'construction:creer',
      'construction:modifier',
      'construction:valider',
      'construction:publier',
      'construction:exporter',
      'construction:payer',
      'construction:administrer',
    ],
    direction: [
      'construction:consulter',
      'construction:creer',
      'construction:modifier',
      'construction:valider',
      'construction:publier',
      'construction:exporter',
      'construction:payer',
      'construction:supprimer',
      'construction:administrer',
    ],
    // Le comptable valide ou rejette les dépenses engagées sur le
    // terrain, sans conduire de chantier lui-même : c'est la séparation
    // entre celui qui dépense et celui qui contrôle.
    comptable: [
      'construction:consulter',
      'construction:valider',
      'construction:payer',
      'construction:exporter',
    ],
  };
  for (const [roleName, permissionNames] of Object.entries(
    constructionPermissionsByRole,
  )) {
    const role = await prisma.role.findUniqueOrThrow({
      where: { name: roleName },
    });
    for (const permissionName of permissionNames) {
      const permission = await prisma.permission.findUniqueOrThrow({
        where: { name: permissionName },
      });
      await prisma.rolePermission.upsert({
        where: {
          roleId_permissionId: { roleId: role.id, permissionId: permission.id },
        },
        update: {},
        create: { roleId: role.id, permissionId: permission.id },
      });
    }
  }
  console.log('  Permissions construction J2.3 attribuées');

  // --- Permissions ventes J1.6 par rôle ---
  const salesPermissionsByRole: Record<string, string[]> = {
    commercial: [
      'ventes:consulter',
      'ventes:creer',
      'ventes:modifier',
      'clients:creer',
    ],
    // L'encadrement administre les ventes : objectifs, création et
    // validation des commissions.
    responsable_commercial: [
      'ventes:consulter',
      'ventes:creer',
      'ventes:modifier',
      'ventes:valider',
      'ventes:exporter',
      'ventes:administrer',
      'ventes:publier',
      'clients:creer',
    ],
    manager: [
      'ventes:consulter',
      'ventes:creer',
      'ventes:modifier',
      'ventes:valider',
      'ventes:exporter',
      'ventes:administrer',
      'ventes:publier',
      'clients:creer',
    ],
    // La comptabilité contrôle les encaissements et paie les commissions
    // validées par l'encadrement.
    comptable: [
      'ventes:consulter',
      'ventes:modifier',
      'ventes:valider',
      'ventes:payer',
      'ventes:exporter',
    ],
    direction: [
      'ventes:consulter',
      'ventes:creer',
      'ventes:modifier',
      'ventes:valider',
      'ventes:payer',
      'ventes:exporter',
      'ventes:administrer',
      'ventes:publier',
      'clients:creer',
      // Suivi des protocoles : la Direction contrôle et valide.
      'protocoles:consulter',
      'protocoles:creer',
      'protocoles:modifier',
      'protocoles:valider',
      'protocoles:exporter',
      // Patrimoine matériel : la Direction contrôle, fait sortir un objet du parc et exporte.
      'materiel:consulter',
      'materiel:creer',
      'materiel:modifier',
      'materiel:valider',
      'materiel:exporter',
    ],
    // Le secrétariat crée les dossiers, dépose les protocoles et les pièces, fait avancer les statuts. Il ne supprime rien
    // (aucune permission « supprimer ») et ne valide pas : le contrôle final revient à la Direction.
    secretaire: [
      'ventes:consulter',
      'ventes:creer',
      'ventes:modifier',
      'clients:creer',
      'protocoles:consulter',
      'protocoles:creer',
      'protocoles:modifier',
      // Le secrétariat tient le registre du matériel (sans sortie du parc : c'est une décision de la Direction).
      'materiel:consulter',
      'materiel:creer',
      'materiel:modifier',
    ],
  };
  for (const [roleName, permissionNames] of Object.entries(
    salesPermissionsByRole,
  )) {
    const role = await prisma.role.findUniqueOrThrow({
      where: { name: roleName },
    });
    for (const permissionName of permissionNames) {
      const permission = await prisma.permission.findUniqueOrThrow({
        where: { name: permissionName },
      });
      await prisma.rolePermission.upsert({
        where: {
          roleId_permissionId: { roleId: role.id, permissionId: permission.id },
        },
        update: {},
        create: { roleId: role.id, permissionId: permission.id },
      });
    }
  }
  console.log('  Permissions ventes J1.6 attribuées');

  const clientRole = await prisma.role.findUniqueOrThrow({
    where: { name: 'client' },
  });
  for (const permissionName of ['clients:consulter']) {
    const permission = await prisma.permission.findUniqueOrThrow({
      where: { name: permissionName },
    });
    await prisma.rolePermission.upsert({
      where: {
        roleId_permissionId: {
          roleId: clientRole.id,
          permissionId: permission.id,
        },
      },
      update: {},
      create: { roleId: clientRole.id, permissionId: permission.id },
    });
  }

  // Les propriétaires sont nécessaires aux parcours terrains et mandats.
  // Les rôles commerciaux peuvent les consulter et en créer ; la gestion
  // complète reste réservée à l'encadrement commercial.
  const proprietorPermissionsByRole: Record<string, string[]> = {
    commercial: ['proprietaires:consulter', 'proprietaires:creer'],
    responsable_commercial: [
      'proprietaires:consulter',
      'proprietaires:creer',
      'proprietaires:modifier',
      'proprietaires:supprimer',
      'proprietaires:exporter',
    ],
    manager: [
      'proprietaires:consulter',
      'proprietaires:creer',
      'proprietaires:modifier',
      'proprietaires:supprimer',
      'proprietaires:exporter',
    ],
  };
  for (const [roleName, permissionNames] of Object.entries(
    proprietorPermissionsByRole,
  )) {
    const role = await prisma.role.findUniqueOrThrow({
      where: { name: roleName },
    });
    for (const permissionName of permissionNames) {
      const permission = await prisma.permission.findUniqueOrThrow({
        where: { name: permissionName },
      });
      await prisma.rolePermission.upsert({
        where: {
          roleId_permissionId: { roleId: role.id, permissionId: permission.id },
        },
        update: {},
        create: { roleId: role.id, permissionId: permission.id },
      });
    }
  }

  // --- Terrains et mandats (J1.1 / J1.4) ---
  // Le CDC demande qu'un commercial puisse créer et faire évoluer une fiche
  // terrain ; l'encadrement valide les statuts et publie sur le site.
  const landPermissionsByRole: Record<string, string[]> = {
    // Le commercial prépare les mandats en brouillon ; l'activation est
    // réservée à mandats:valider (voir MandatsService.assertCanSetStatus).
    commercial: [
      'terrains:consulter',
      'terrains:creer',
      'terrains:modifier',
      'visites:consulter',
      'visites:creer',
      'visites:modifier',
      'mandats:consulter',
      'mandats:creer',
      'mandats:modifier',
    ],
    responsable_commercial: [
      'terrains:consulter',
      'terrains:creer',
      'terrains:modifier',
      'terrains:valider',
      'terrains:publier',
      'terrains:exporter',
      'visites:consulter',
      'visites:creer',
      'visites:modifier',
      'visites:exporter',
      'mandats:consulter',
      'mandats:creer',
      'mandats:modifier',
      'mandats:valider',
    ],
    manager: [
      'terrains:consulter',
      'terrains:creer',
      'terrains:modifier',
      'terrains:valider',
      'terrains:publier',
      'terrains:exporter',
      'visites:consulter',
      'visites:creer',
      'visites:modifier',
      'visites:exporter',
      'mandats:consulter',
      'mandats:creer',
      'mandats:modifier',
      'mandats:valider',
      'mandats:exporter',
    ],
    direction: [
      'terrains:consulter',
      'terrains:creer',
      'terrains:modifier',
      'terrains:valider',
      'terrains:publier',
      'terrains:exporter',
      'terrains:administrer',
      'visites:consulter',
      'visites:creer',
      'visites:modifier',
      'visites:exporter',
      'mandats:consulter',
      'mandats:creer',
      'mandats:modifier',
      'mandats:valider',
      'mandats:exporter',
      'mandats:administrer',
      'proprietaires:consulter',
      'proprietaires:creer',
      'proprietaires:modifier',
    ],
    comptable: ['terrains:consulter', 'mandats:consulter'],
    // Les équipes qui vont sur le terrain (visites de bien, de chantier, de logement) enregistrent leurs constats au retour.
    responsable_gestion_locative: [
      'terrains:consulter',
      'visites:consulter',
      'visites:creer',
      'visites:modifier',
    ],
    responsable_demarches: [
      'terrains:consulter',
      'visites:consulter',
      'visites:creer',
      'visites:modifier',
    ],
    responsable_construction: [
      'terrains:consulter',
      'visites:consulter',
      'visites:creer',
      'visites:modifier',
    ],
  };
  for (const [roleName, permissionNames] of Object.entries(
    landPermissionsByRole,
  )) {
    const role = await prisma.role.findUniqueOrThrow({
      where: { name: roleName },
    });
    for (const permissionName of permissionNames) {
      const permission = await prisma.permission.findUniqueOrThrow({
        where: { name: permissionName },
      });
      await prisma.rolePermission.upsert({
        where: {
          roleId_permissionId: { roleId: role.id, permissionId: permission.id },
        },
        update: {},
        create: { roleId: role.id, permissionId: permission.id },
      });
    }
  }
  console.log('  Permissions terrains / mandats attribuées');

  // --- Contenu du site et demandes web (J1.2 / J1.5) ---
  // Les demandes du formulaire de contact sont lues par l'équipe commerciale
  // (qui les transforme en prospects) ; les textes et le portfolio du site
  // sont gérés par l'encadrement, la direction publie.
  const contentPermissionsByRole: Record<string, string[]> = {
    commercial: ['contact:consulter', 'contact:modifier'],
    responsable_commercial: [
      'contact:consulter',
      'contact:modifier',
      'contact:exporter',
      'content:consulter',
    ],
    manager: [
      'contact:consulter',
      'contact:modifier',
      'contact:exporter',
      'contact:supprimer',
      'content:consulter',
      'content:creer',
      'content:modifier',
      'content:publier',
      'content:supprimer',
    ],
    direction: [
      'contact:consulter',
      'contact:modifier',
      'contact:exporter',
      'contact:supprimer',
      'content:consulter',
      'content:creer',
      'content:modifier',
      'content:publier',
      'content:supprimer',
      'content:administrer',
    ],
  };
  for (const [roleName, permissionNames] of Object.entries(
    contentPermissionsByRole,
  )) {
    const role = await prisma.role.findUniqueOrThrow({
      where: { name: roleName },
    });
    for (const permissionName of permissionNames) {
      const permission = await prisma.permission.findUniqueOrThrow({
        where: { name: permissionName },
      });
      await prisma.rolePermission.upsert({
        where: {
          roleId_permissionId: { roleId: role.id, permissionId: permission.id },
        },
        update: {},
        create: { roleId: role.id, permissionId: permission.id },
      });
    }
  }
  console.log('  Permissions contenu / demandes web attribuées');

  // Les chiffres de fréquentation sont lus par l'équipe commerciale et son encadrement
  // (ils servent à relancer ou à repositionner un bien) ; l'administrateur a déjà tout.
  const statistiquesPermission = await prisma.permission.findUniqueOrThrow({
    where: { name: 'statistiques:consulter' },
  });
  for (const roleName of [
    'direction',
    'manager',
    'responsable_commercial',
    'commercial',
    'responsable_gestion_locative',
  ]) {
    const role = await prisma.role.findUniqueOrThrow({
      where: { name: roleName },
    });
    await prisma.rolePermission.upsert({
      where: {
        roleId_permissionId: {
          roleId: role.id,
          permissionId: statistiquesPermission.id,
        },
      },
      update: {},
      create: { roleId: role.id, permissionId: statistiquesPermission.id },
    });
  }
  console.log('  Permission statistiques de visites attribuée');

  // --- Journal d'audit : la direction le consulte et l'exporte (tracé) ---
  const directionRole = await prisma.role.findUniqueOrThrow({
    where: { name: 'direction' },
  });
  for (const permissionName of ['audit:consulter', 'audit:exporter']) {
    const permission = await prisma.permission.findUniqueOrThrow({
      where: { name: permissionName },
    });
    await prisma.rolePermission.upsert({
      where: {
        roleId_permissionId: {
          roleId: directionRole.id,
          permissionId: permission.id,
        },
      },
      update: {},
      create: { roleId: directionRole.id, permissionId: permission.id },
    });
  }
  console.log('  Permissions journal d’audit attribuées à la direction');

  // --- Agenda, tâches et fils de discussion (J2.4) ---
  // Tout collaborateur interne tient ses tâches et son agenda et écrit sur les
  // dossiers qu'il peut ouvrir ; l'encadrement voit et assigne pour toute
  // l'équipe ; la direction règle les notifications.
  const collaborateurs = [
    'direction',
    'manager',
    'responsable_commercial',
    'commercial',
    'comptable',
    'responsable_gestion_locative',
    'responsable_demarches',
    'responsable_construction',
    'rh',
  ];
  const permissionsJ24: Record<string, string[]> = Object.fromEntries(
    collaborateurs.map((role) => [
      role,
      [
        'taches:consulter',
        'taches:creer',
        'taches:modifier',
        'agenda:consulter',
        'agenda:creer',
        'agenda:modifier',
        'messages:consulter',
        'messages:creer',
      ],
    ]),
  );
  for (const role of ['direction', 'manager', 'responsable_commercial']) {
    permissionsJ24[role].push(
      'taches:administrer',
      'taches:supprimer',
      'agenda:administrer',
      'agenda:supprimer',
    );
  }
  permissionsJ24['direction'].push('notifications:administrer');
  for (const [roleName, noms] of Object.entries(permissionsJ24)) {
    const role = await prisma.role.findUniqueOrThrow({
      where: { name: roleName },
    });
    for (const nom of noms) {
      const permission = await prisma.permission.findUniqueOrThrow({
        where: { name: nom },
      });
      await prisma.rolePermission.upsert({
        where: {
          roleId_permissionId: { roleId: role.id, permissionId: permission.id },
        },
        update: {},
        create: { roleId: role.id, permissionId: permission.id },
      });
    }
  }
  console.log('  Permissions agenda, tâches et messages attribuées');

  // --- Finances (J3.1) ---
  // La comptabilité saisit, valide (par une autre personne que l'auteur) et
  // exporte ; la direction a la main complète, y compris la clôture des mois ;
  // le manager consulte.
  const permissionsFinances: Record<string, string[]> = {
    comptable: [
      'finances:consulter',
      'finances:creer',
      'finances:modifier',
      'finances:valider',
      'finances:exporter',
      'finances:payer',
    ],
    direction: [
      'finances:consulter',
      'finances:creer',
      'finances:modifier',
      'finances:valider',
      'finances:exporter',
      'finances:administrer',
      'finances:autoriser',
      'finances:payer',
    ],
    manager: ['finances:consulter'],
  };
  for (const [roleName, noms] of Object.entries(permissionsFinances)) {
    const role = await prisma.role.findUniqueOrThrow({
      where: { name: roleName },
    });
    for (const nom of noms) {
      const permission = await prisma.permission.findUniqueOrThrow({
        where: { name: nom },
      });
      await prisma.rolePermission.upsert({
        where: {
          roleId_permissionId: { roleId: role.id, permissionId: permission.id },
        },
        update: {},
        create: { roleId: role.id, permissionId: permission.id },
      });
    }
  }
  console.log('  Permissions finances attribuées');

  // --- Comptabilité générale SYSCOHADA (étape 1 : exercices et périodes) ---
  // La comptabilité paramètre les exercices et clôture les mois ; seule la
  // Direction rouvre un mois clôturé ; le manager ne voit pas la comptabilité.
  const permissionsComptabilite: Record<string, string[]> = {
    comptable: [
      'comptabilite:consulter',
      'comptabilite:creer',
      'comptabilite:modifier',
      'comptabilite:valider',
      'comptabilite:exporter',
      'comptabilite:administrer',
    ],
    direction: [
      'comptabilite:consulter',
      'comptabilite:creer',
      'comptabilite:modifier',
      'comptabilite:valider',
      'comptabilite:exporter',
      'comptabilite:administrer',
      'comptabilite:rouvrir',
    ],
  };
  for (const [roleName, noms] of Object.entries(permissionsComptabilite)) {
    const role = await prisma.role.findUniqueOrThrow({
      where: { name: roleName },
    });
    for (const nom of noms) {
      const permission = await prisma.permission.findUniqueOrThrow({
        where: { name: nom },
      });
      await prisma.rolePermission.upsert({
        where: {
          roleId_permissionId: { roleId: role.id, permissionId: permission.id },
        },
        update: {},
        create: { roleId: role.id, permissionId: permission.id },
      });
    }
  }
  console.log('  Permissions comptabilité attribuées');

  // --- Plan comptable SYSCOHADA révisé de référence (étape 2) ---
  // Seuls les comptes absents sont ajoutés : un intitulé corrigé par la
  // comptabilité, un compte importé du cabinet ou mis en sommeil n'est jamais
  // écrasé par un déploiement.
  const planAjoute = await prisma.compteGeneral.createMany({
    data: comptesDuPlanDeReference(),
    skipDuplicates: true,
  });
  console.log(
    `  Plan comptable SYSCOHADA : ${planAjoute.count} compte(s) ajouté(s)`,
  );

  // --- Tableaux de bord et rapports (J3.2) ---
  // Le manager et le responsable commercial consultent l'activité de l'équipe ;
  // la direction a aussi son propre tableau ; la comptabilité lit les rapports
  // financiers ; l'export des rapports est tracé et réservé à ceux qui en
  // répondent.
  const permissionsRapports: Record<string, string[]> = {
    direction: [
      'rapports:consulter',
      'rapports:exporter',
      'rapports:administrer',
    ],
    manager: ['rapports:consulter', 'rapports:exporter'],
    responsable_commercial: ['rapports:consulter'],
    comptable: ['rapports:consulter', 'rapports:exporter'],
  };
  for (const [roleName, noms] of Object.entries(permissionsRapports)) {
    const role = await prisma.role.findUniqueOrThrow({
      where: { name: roleName },
    });
    for (const nom of noms) {
      const permission = await prisma.permission.findUniqueOrThrow({
        where: { name: nom },
      });
      await prisma.rolePermission.upsert({
        where: {
          roleId_permissionId: { roleId: role.id, permissionId: permission.id },
        },
        update: {},
        create: { roleId: role.id, permissionId: permission.id },
      });
    }
  }
  console.log('  Permissions tableaux de bord et rapports attribuées');

  // --- Utilisateur administrateur par défaut ---
  // Créé seulement s'il n'y a encore aucun administrateur (première installation).
  if (adminParDefautExiste || !unAdministrateurExiste) {
    const adminUser = await prisma.user.upsert({
      where: { email: adminEmail },
      update: {},
      create: {
        email: adminEmail,
        // Présent par construction quand le compte n'existe pas encore (contrôle
        // en début de seed) ; jamais utilisé quand il existe déjà.
        password: await bcrypt.hash(adminPassword ?? '', 12),
        firstName: 'Admin',
        lastName: 'MTM',
        isActive: true,
        // Force le changement dès la première connexion réelle, même si
        // SEED_ADMIN_PASSWORD a été fourni explicitement.
        mustChangePassword: true,
      },
    });

    await prisma.userRole.upsert({
      where: {
        userId_roleId: { userId: adminUser.id, roleId: adminRole.id },
      },
      update: {},
      create: { userId: adminUser.id, roleId: adminRole.id },
    });

    console.log(`  Utilisateur administrateur : ${adminEmail}`);
  } else {
    console.log(
      '  Administrateur existant conservé : aucun compte par défaut créé',
    );
  }
  // --- Paramètres système de base ---
  await prisma.systemSetting.upsert({
    where: { key: 'app.name' },
    update: {},
    create: {
      key: 'app.name',
      value: 'MTM Immobilier',
      description: "Nom de l'application affiché dans le back-office",
      isSensitive: false,
    },
  });

  // --- Statuts juridiques configurables (J1.1) ---
  await prisma.systemSetting.upsert({
    where: { key: 'terrains.statutJuridique' },
    update: {},
    create: {
      key: 'terrains.statutJuridique',
      value: [
        'Titre foncier',
        'Bail',
        'Délibération',
        'Morcellement',
        'Régularisation en cours',
        'Notification de bail',
        'Attribution',
        'Bail individuel',
        'Délibération double tampon',
        'Délibération NICAD',
      ],
      description:
        'Liste des statuts juridiques configurables pour les terrains',
      isSensitive: false,
    },
  });

  // --- Modalités de paiement et suivi de visite (reprise du tableur) ---
  await prisma.systemSetting.upsert({
    where: { key: 'terrains.modalitePaiement' },
    update: {},
    create: {
      key: 'terrains.modalitePaiement',
      value: ['Cash', 'Moratoire', 'Autre'],
      description: 'Modalités de paiement proposées sur un bien à vendre',
      isSensitive: false,
    },
  });
  await prisma.systemSetting.upsert({
    where: { key: 'terrains.statutVisite' },
    update: {},
    create: {
      key: 'terrains.statutVisite',
      value: ['À visiter', 'Visité'],
      description: 'Suivi des visites d’un bien, distinct de sa disponibilité',
      isSensitive: false,
    },
  });

  // --- Niveaux de vérification configurables (J1.1) ---
  await prisma.systemSetting.upsert({
    where: { key: 'terrains.niveauVerification' },
    update: {},
    create: {
      key: 'terrains.niveauVerification',
      value: ['Non vérifié', 'En cours', 'Vérifié', 'À compléter'],
      description:
        'Liste des niveaux de vérification configurables pour les terrains',
      isSensitive: false,
    },
  });

  // --- Statuts commerciaux configurables (J1.1) ---
  await prisma.systemSetting.upsert({
    where: { key: 'terrains.statutCommercial' },
    update: {},
    create: {
      key: 'terrains.statutCommercial',
      value: ['Brouillon', 'Disponible', 'Réservé', 'Vendu', 'Suspendu'],
      description:
        'Liste des statuts commerciaux configurables pour les terrains',
      isSensitive: false,
    },
  });

  // --- Vocations et natures de bien configurables ---
  // Saisies librement jusqu'ici : les écrans produisaient des doublons de
  // casse que le filtre public proposait comme des critères distincts.
  await prisma.systemSetting.upsert({
    where: { key: 'terrains.vocation' },
    update: {},
    create: {
      key: 'terrains.vocation',
      value: [
        'residentiel',
        'commercial',
        'agricole',
        'touristique',
        'industriel',
        'mixte',
        'autre',
      ],
      description: 'Usages prévus du sol, proposés à la saisie d’un bien',
      isSensitive: false,
    },
  });

  await prisma.systemSetting.upsert({
    where: { key: 'terrains.typeBien' },
    update: {},
    create: {
      key: 'terrains.typeBien',
      value: [
        'terrain',
        'villa',
        'appartement',
        'studio',
        'commerce',
        'bureau',
        'autre',
      ],
      description: 'Natures de bien mises en vente (terrain nu, villa…)',
      isSensitive: false,
    },
  });

  // --- Types de mandats configurables (J1.4) ---
  await prisma.systemSetting.upsert({
    where: { key: 'mandats.typeMandat' },
    update: {},
    create: {
      key: 'mandats.typeMandat',
      value: ['Vente', 'Location', 'Gestion'],
      description: 'Liste des types de mandats configurables',
      isSensitive: false,
    },
  });

  // --- Statuts de mandats configurables (J1.4) ---
  await prisma.systemSetting.upsert({
    where: { key: 'mandats.statut' },
    update: {},
    create: {
      key: 'mandats.statut',
      value: ['Brouillon', 'Actif', 'Expiré', 'Résilié', 'Clôturé'],
      description: 'Liste des statuts configurables pour les mandats',
      isSensitive: false,
    },
  });

  // --- Statuts de lots de mandats configurables (J1.4) ---
  await prisma.systemSetting.upsert({
    where: { key: 'mandats.statutLot' },
    update: {},
    create: {
      key: 'mandats.statutLot',
      value: ['Confie', 'Disponible', 'Réservé', 'Vendu'],
      description: 'Liste des statuts configurables pour les lots de mandats',
      isSensitive: false,
    },
  });

  // --- Types de documents de mandats configurables (J1.4) ---
  await prisma.systemSetting.upsert({
    where: { key: 'mandats.documentTypes' },
    update: {},
    create: {
      key: 'mandats.documentTypes',
      value: [
        'contrat',
        'avenant',
        'preuve_signature',
        'correspondance',
        'justificatif',
        'autre',
      ],
      description: 'Liste des types de documents contractuels pour les mandats',
      isSensitive: false,
    },
  });

  await prisma.systemSetting.upsert({
    where: { key: 'mandats.commissionRate' },
    update: {},
    create: {
      key: 'mandats.commissionRate',
      value: 5,
      description: 'Taux de commission par défaut des mandats, en pourcentage',
      isSensitive: true,
    },
  });

  // --- Parcours commercial configurable (cahier CRM § 2) ---
  await prisma.systemSetting.upsert({
    where: { key: 'crm.pipelineStages' },
    update: {},
    create: {
      key: 'crm.pipelineStages',
      value: [
        'nouveau',
        'contacte',
        'qualifie',
        'visite_programmee',
        'visite_effectuee',
        'en_reflexion',
        'a_relancer',
        'negociation',
        'reservation',
        'vente',
        'refuse',
        'abandonne',
        'injoignable',
      ],
      description:
        'Étapes du parcours commercial, sorties comprises (refusé, abandonné, injoignable)',
      isSensitive: false,
    },
  });

  // --- Sources d'acquisition des prospects (cahier CRM § 3) ---
  await prisma.systemSetting.upsert({
    where: { key: 'crm.sourcesAcquisition' },
    update: {},
    create: {
      key: 'crm.sourcesAcquisition',
      value: [
        'facebook',
        'tiktok',
        'instagram',
        'whatsapp',
        'site',
        'recommandation',
        'autre',
      ],
      description: 'Canaux par lesquels un prospect arrive chez MTM',
      isSensitive: false,
    },
  });

  // --- Niveaux d'intérêt (cahier CRM § 3) ---
  await prisma.systemSetting.upsert({
    where: { key: 'crm.niveauxInteret' },
    update: {},
    create: {
      key: 'crm.niveauxInteret',
      value: ['faible', 'moyen', 'fort', 'tres_interesse'],
      description: 'Niveau d’intérêt d’un prospect',
      isSensitive: false,
    },
  });

  // --- Démarches : étapes de la mission (section 14 CDC) ---
  await prisma.systemSetting.upsert({
    where: { key: 'demarches.statuts' },
    update: {},
    create: {
      key: 'demarches.statuts',
      value: [
        'demande',
        'faisabilite',
        'verification_physique',
        'verification_administrative',
        'rapport',
        'cloturee',
        'abandonnee',
      ],
      description: 'Étapes d’une mission de vérification foncière',
      isSensitive: false,
    },
  });

  // --- Démarches : nature des missions demandées ---
  await prisma.systemSetting.upsert({
    where: { key: 'demarches.typesVerification' },
    update: {},
    create: {
      key: 'demarches.typesVerification',
      value: [
        'verification_fonciere',
        'verification_physique',
        'verification_administrative',
        'accompagnement_achat',
        'autre',
      ],
      description: 'Types de vérification proposés aux clients',
      isSensitive: false,
    },
  });

  // --- Démarches : administrations consultées (varie selon la localité) ---
  await prisma.systemSetting.upsert({
    where: { key: 'demarches.administrations' },
    update: {},
    create: {
      key: 'demarches.administrations',
      value: [
        'mairie',
        'service_domaines',
        'cadastre',
        'conservation_fonciere',
        'prefecture',
        'sous_prefecture',
        'autre',
      ],
      description:
        'Administrations consultées lors d’une vérification (à étendre selon les localités)',
      isSensitive: false,
    },
  });

  // --- Démarches : numérotation des missions et des factures ---
  // MTM-VF-001/2026 : {code} = famille de prestation, {seq:3} = rang dans
  // l'année pour ce code, {annee} = année. Modifiable en back-office.
  for (const parametre of [
    {
      key: 'demarches.referenceFormat',
      value: 'MTM-{code}-{seq:3}/{annee}',
      description:
        'Format de la référence d’une mission : {code}, {annee} et {seq:N} (rang sur N chiffres)',
    },
    {
      key: 'demarches.factureFormat',
      value: 'MTM-FAC-{code}-{seq:3}/{annee}',
      description: 'Format du numéro de facture d’une mission',
    },
    {
      key: 'demarches.codesFamille',
      value: { verification: 'VF', demarche: 'DA', technique: 'PT' },
      description:
        'Code de chaque famille de prestation dans les références (vérification, démarche, prestation technique)',
    },
  ]) {
    await prisma.systemSetting.upsert({
      where: { key: parametre.key },
      update: {},
      create: { ...parametre, isSensitive: false },
    });
  }

  // --- Démarches : tarifs indicatifs, jamais figés dans le code ---
  await prisma.systemSetting.upsert({
    where: { key: 'demarches.tarifs' },
    update: {},
    create: {
      key: 'demarches.tarifs',
      value: {
        verification_fonciere: 150000,
        verification_physique: 100000,
        verification_administrative: 120000,
        accompagnement_achat: 200000,
        autre: 0,
      },
      description:
        'Tarif indicatif par type de vérification, en FCFA (section 14 CDC : configurable)',
      isSensitive: false,
    },
  });

  // --- Objections rencontrées après une visite (cahier CRM § 7) ---
  await prisma.systemSetting.upsert({
    where: { key: 'crm.objections' },
    update: {},
    create: {
      key: 'crm.objections',
      value: [
        'prix',
        'emplacement',
        'distance',
        'environnement',
        'documents',
        'surface',
        'delais',
        'autre',
      ],
      description: 'Objections principales relevées après une visite',
      isSensitive: false,
    },
  });

  // --- Types d'activités CRM configurables (J1.5) ---
  await prisma.systemSetting.upsert({
    where: { key: 'crm.activiteTypes' },
    update: {},
    create: {
      key: 'crm.activiteTypes',
      value: ['appel', 'rendez-vous', 'tache', 'relance', 'email', 'note'],
      description: "Types d'activités CRM disponibles",
      isSensitive: false,
    },
  });

  // --- Réglages des finances, du pilotage et des alertes (J3.1, J3.2, J2.4) ---
  // Créés ici : la page Paramètres n'accepte que des clés en minuscules, elle
  // ne pourrait pas les créer à la main.
  const reglagesPilotage: Array<{
    key: string;
    value:
      | string[]
      | number
      | boolean
      | Record<string, number | boolean | string | string[]>;
    description: string;
  }> = [
    {
      key: 'finances.tauxGestionDefaut',
      value: 10,
      description:
        'Commission de gestion de MTM, en % des loyers encaissés, pour un bien sans taux propre',
    },
    {
      key: 'finances.doubleValidation',
      value: true,
      description:
        'Une saisie financière doit être validée par une autre personne que son auteur',
    },
    {
      key: 'finances.categoriesDepenses',
      value: [
        'salaires',
        'loyer_bureaux',
        'electricite_internet',
        'transport',
        'fournitures',
        'communication',
        'honoraires_externes',
        'impots_taxes',
        'autre_depense',
      ],
      description: 'Catégories des dépenses saisies à la main',
    },
    {
      key: 'finances.categoriesRecettes',
      value: [
        'recette_chantier',
        'honoraires_divers',
        'subvention',
        'autre_recette',
      ],
      description: 'Catégories des recettes saisies à la main',
    },
    {
      key: 'finances.seuilsValidation',
      value: { palier1: 50000, palier2: 200000, palier3: 500000 },
      description:
        'Seuils de validation des dépenses, en FCFA : la comptable seule jusqu’au premier, la Direction au-delà (autorisation expresse au deuxième, contrôle renforcé au troisième)',
    },
    {
      key: 'finances.justificatifObligatoire',
      value: true,
      description:
        'Une dépense ne se valide qu’avec sa pièce justificative (facture, reçu, bon de dépense)',
    },
    {
      key: 'finances.delegations',
      value: {},
      description:
        'Délégations de signature : identifiant de l’utilisateur → plafond en FCFA qu’il peut autoriser en l’absence de la Direction',
    },
    {
      key: 'finances.desistement',
      value: { retenuePct: 50, delaiMois: 6, validee: false, version: '' },
      description:
        'Règle de désistement : part de l’avance retenue (%) et délai de remboursement (mois). « validee » passe à vrai quand la clause a été validée juridiquement : tant qu’elle ne l’est pas, un remboursement ne peut pas être accepté',
    },
    {
      key: 'pilotage.seuilsBlocage',
      value: { vente: 15, mission: 10, chantier: 7, prospect: 14, tache: 3 },
      description:
        'Jours sans mouvement au-delà desquels un dossier est dit bloqué (tableau de bord manager)',
    },
    {
      key: 'pilotage.envoiAutomatique',
      value: {
        actif: false,
        frequence: 'hebdomadaire',
        rapports: ['rentabilite_activite', 'ventes_periode'],
        formats: ['pdf'],
        destinataires: [],
      },
      description:
        'Envoi automatique de rapports par e-mail (lundi pour hebdomadaire, le 1er du mois pour mensuel) : activer et renseigner les destinataires',
    },
    {
      key: 'notifications.documentManquantJours',
      value: 7,
      description:
        'Jours après lesquels un dossier de vente réservé sans contrat déclenche une alerte',
    },
  ];
  for (const reglage of reglagesPilotage) {
    await prisma.systemSetting.upsert({
      where: { key: reglage.key },
      update: {},
      create: { ...reglage, isSensitive: false },
    });
  }

  // --- Comptes de trésorerie : la caisse, la banque et les deux portefeuilles mobiles ---
  // Le solde initial se règle à la mise en service (page Trésorerie) ; les mouvements
  // se rattachent au compte qui sert leur mode de paiement. « mobile_money » (mode des
  // modules existants, sans opérateur) va sur Wave tant qu'il n'est pas précisé.
  const comptesTresorerie = [
    { code: 'CAISSE', nom: 'Caisse', type: 'caisse', modes: ['especes'] },
    {
      code: 'BANQUE',
      nom: 'Compte bancaire',
      type: 'banque',
      modes: ['virement', 'cheque'],
    },
    {
      code: 'WAVE',
      nom: 'Wave',
      type: 'wave',
      modes: ['wave', 'mobile_money'],
    },
    {
      code: 'ORANGE_MONEY',
      nom: 'Orange Money',
      type: 'orange_money',
      modes: ['orange_money'],
    },
  ];
  for (const compte of comptesTresorerie) {
    await prisma.compteTresorerie.upsert({
      where: { code: compte.code },
      update: {},
      create: compte,
    });
  }
  console.log('  Comptes de trésorerie créés/à jour');

  // --- Statuts d'activités CRM configurables (J1.5) ---
  await prisma.systemSetting.upsert({
    where: { key: 'crm.activiteStats' },
    update: {},
    create: {
      key: 'crm.activiteStats',
      value: ['a_faire', 'realise', 'reporte', 'annule'],
      description: 'Statuts disponibles pour les activités CRM',
      isSensitive: false,
    },
  });

  // --- Priorités d'activités CRM configurables (J1.5) ---
  await prisma.systemSetting.upsert({
    where: { key: 'crm.priorites' },
    update: {},
    create: {
      key: 'crm.priorites',
      value: ['basse', 'moyenne', 'haute'],
      description: 'Niveaux de priorité pour les activités CRM',
      isSensitive: false,
    },
  });

  // --- Types de documents CRM (J1.5) ---
  await prisma.systemSetting.upsert({
    where: { key: 'crm.documentTypes' },
    update: {},
    create: {
      key: 'crm.documentTypes',
      value: [
        'contrat',
        'avenant',
        'preuve_signature',
        'correspondance',
        'justificatif',
        'autre',
      ],
      description: 'Types de documents CRM disponibles',
      isSensitive: false,
    },
  });

  // --- Statuts de vente configurables (J1.6) ---
  await prisma.systemSetting.upsert({
    where: { key: 'ventes.statuts' },
    update: {},
    create: {
      key: 'ventes.statuts',
      value: [
        'en_cours',
        'pre_reserve',
        'reserve',
        'paiement_partiel',
        'solde',
        'annule',
      ],
      description: 'Statuts configurables des dossiers de vente',
      isSensitive: false,
    },
  });

  // --- Transitions autorisées entre statuts de vente (J1.6) ---
  await prisma.systemSetting.upsert({
    where: { key: 'ventes.transitions' },
    update: {},
    create: {
      key: 'ventes.transitions',
      value: {
        en_cours: ['pre_reserve', 'reserve', 'annule'],
        pre_reserve: ['reserve', 'en_cours', 'annule'],
        reserve: ['paiement_partiel', 'en_cours', 'annule'],
        paiement_partiel: ['solde', 'annule'],
        solde: [],
        annule: ['en_cours'],
      },
      description: 'Matrice des transitions autorisées entre statuts de vente',
      isSensitive: false,
    },
  });

  // --- Modes de paiement autorisés (J1.6) ---
  await prisma.systemSetting.upsert({
    where: { key: 'paiements.modesAutorises' },
    update: {},
    create: {
      key: 'paiements.modesAutorises',
      value: ['especes', 'virement', 'en_ligne'],
      description: 'Modes de paiement autorisés pour les ventes',
      isSensitive: false,
    },
  });

  // --- Types de documents de vente configurables (J1.6) ---
  await prisma.systemSetting.upsert({
    where: { key: 'ventes.documentTypes' },
    update: {},
    create: {
      key: 'ventes.documentTypes',
      value: [
        'bon_reservation',
        'recu',
        'facture',
        'contrat',
        'etat_paiement',
        'justificatif',
        'autre',
      ],
      description: 'Types de documents générables pour les ventes',
      isSensitive: false,
    },
  });

  // --- Nombre d\'échéances par défaut pour les ventes (J1.6) ---
  await prisma.systemSetting.upsert({
    where: { key: 'ventes.echeancesDefaut' },
    update: {},
    create: {
      key: 'ventes.echeancesDefaut',
      value: 3,
      description:
        "Nombre d'échéances par défaut lors de la création d'un dossier de vente",
      isSensitive: false,
    },
  });

  // --- Séparation des tâches sur la validation des paiements ---
  await prisma.systemSetting.upsert({
    where: { key: 'paiements.validationParUnAutre' },
    update: {},
    create: {
      key: 'paiements.validationParUnAutre',
      value: false,
      description:
        'Si vrai, la personne qui enregistre un paiement ne peut pas le valider elle-même (contrôle à deux personnes)',
      isSensitive: false,
    },
  });

  // --- Durée de blocage d'une réservation, en jours (section 12 CDC) ---
  await prisma.systemSetting.upsert({
    where: { key: 'reservations.dureeBlocageJours' },
    update: {},
    create: {
      key: 'reservations.dureeBlocageJours',
      value: 15,
      description:
        "Durée de blocage par défaut d'un terrain réservé (jours), quand elle n'est pas précisée à la réservation",
      isSensitive: false,
    },
  });

  await prisma.systemSetting.upsert({
    where: { key: 'ventes.reglesCommissions' },
    update: {},
    create: {
      key: 'ventes.reglesCommissions',
      value: [
        {
          id: 'commission-standard',
          typeRegle: 'pourcentage',
          taux: 2.5,
          description: 'Commission standard : 2,5 % du prix de vente',
        },
        {
          id: 'commission-forfait',
          typeRegle: 'montant_fixe',
          montantFixe: 500000,
          description: 'Commission forfaitaire : 500 000 FCFA',
        },
        {
          id: 'commission-palier',
          typeRegle: 'pourcentage',
          taux: 2,
          palier: 10000000,
          bonus: 200000,
          description:
            'Commission avec palier : 2 % + 200 000 FCFA bonus au-delà de 10 M FCFA',
        },
      ],
      description: 'Règles de commission configurables par l’administrateur',
      isSensitive: true,
    },
  });

  // --- Référentiels et délais de la gestion locative (J2.1, sections 15 et 25) ---
  // Semés pour que MTM les retrouve dans l'écran Paramétrage et les modifie
  // sans code : sans ces lignes, les listes n'existent que dans le code.
  const locatifSettings: {
    key: string;
    value: unknown;
    description: string;
  }[] = [
    {
      key: 'locatif.typesBien',
      value: ['villa', 'appartement', 'studio', 'bureau', 'commerce', 'autre'],
      description: 'Types de biens mis en location',
    },
    {
      key: 'locatif.statutsBien',
      value: ['disponible', 'loue', 'en_travaux', 'indisponible'],
      description: 'Statuts commerciaux d’un bien locatif',
    },
    {
      key: 'locatif.statutsBail',
      value: ['actif', 'preavis', 'termine', 'resilie_sans_preavis'],
      description: 'Cycle de vie d’un bail (section 15)',
    },
    {
      key: 'locatif.situationsPaiement',
      value: ['a_jour', 'retard', 'impaye_prolonge'],
      description:
        'Situation de paiement d’un bail, recalculée automatiquement (cas « impayé prolongé »)',
    },
    {
      key: 'locatif.statutsCaution',
      value: [
        'non_versee',
        'partiellement_versee',
        'versee',
        'partiellement_retenue',
        'retenue_totale',
        'remboursee',
      ],
      description: 'Statuts de caution, déduits de l’historique des mouvements',
    },
    {
      key: 'locatif.typesPaiement',
      value: ['avance', 'normal', 'partiel', 'regularisation'],
      description: 'Natures de versement de loyer (section 15)',
    },
    {
      key: 'locatif.statutsPaiement',
      value: ['en_attente', 'valide', 'rejete'],
      description:
        'Contrôle des encaissements : un versement n’est imputé qu’une fois validé (section 24)',
    },
    {
      key: 'locatif.modesPaiement',
      value: ['especes', 'virement', 'mobile_money', 'cheque', 'autre'],
      description: 'Modes de règlement acceptés pour les loyers',
    },
    {
      key: 'locatif.statutsEcheance',
      value: [
        'a_venir',
        'partielle',
        'en_retard',
        'impayee',
        'payee',
        'annulee',
      ],
      description: 'Statuts d’échéance de loyer, recalculés automatiquement',
    },
    {
      key: 'locatif.typesMouvementCaution',
      value: ['versement', 'retenue', 'remboursement', 'ajustement'],
      description: 'Mouvements composant l’historique de caution (section 15)',
    },
    {
      key: 'locatif.typesIncident',
      value: ['plomberie', 'electricite', 'serrurerie', 'autre'],
      description: 'Types d’incident signalables sur un bien loué',
    },
    {
      key: 'locatif.typesDemande',
      value: [
        'renouvellement_bail',
        'attestation',
        'travaux',
        'depart',
        'autre',
      ],
      description: 'Types de demande du locataire (sections 4 et 15)',
    },
    {
      key: 'locatif.statutsIncident',
      value: ['signale', 'en_cours', 'resolu'],
      description: 'Statuts de suivi d’un incident ou d’une demande',
    },
    {
      key: 'locatif.typesDocument',
      value: [
        'contrat',
        'quittance',
        'etat_lieux_entree',
        'etat_lieux_sortie',
        'releve_gestion',
        'rapport',
        'autre',
      ],
      description: 'Types de pièces classées sur un bail',
    },
    {
      key: 'locatif.relanceSeuilJours',
      value: 5,
      description:
        'Jours de retard avant la première relance de loyer (délai paramétrable, section 15)',
    },
    {
      key: 'locatif.impayeProlongeJours',
      value: 60,
      description:
        'Jours d’impayé au-delà desquels un bail passe en « impayé prolongé » (section 15)',
    },
    {
      key: 'locatif.horizonEcheancesMois',
      value: 3,
      description:
        'Mois d’échéances maintenus d’avance sur un bail en cours par la tâche quotidienne',
    },
    {
      key: 'locatif.relanceModeles',
      value: [
        {
          code: 'rappel_amiable',
          libelle: 'Rappel amiable',
          joursRetard: 5,
          canal: 'email',
          objet: 'Rappel : loyer de {{periode}} — {{reference}}',
          message:
            'Bonjour {{locataire}},\n\nLe loyer de {{periode}} pour {{bien}} reste dû à hauteur de {{montantDu}}.\n\nSi le règlement a déjà été effectué, merci de nous transmettre la référence du versement.\n\nCordialement,\nMTM Immobilier — Gestion locative',
        },
        {
          code: 'relance_ferme',
          libelle: 'Relance ferme',
          joursRetard: 15,
          canal: 'email',
          objet:
            'Relance : loyer de {{periode}} impayé depuis {{joursRetard}} jours',
          message:
            'Bonjour {{locataire}},\n\nMalgré notre premier rappel, le loyer de {{periode}} pour {{bien}} reste impayé ({{montantDu}}), soit {{joursRetard}} jours de retard.\n\nNous vous invitons à régulariser sans délai ou à nous contacter pour convenir d’un échéancier.\n\nCordialement,\nMTM Immobilier — Gestion locative',
        },
        {
          code: 'mise_en_demeure',
          libelle: 'Mise en demeure',
          joursRetard: 30,
          canal: 'email',
          objet: 'Mise en demeure — loyer de {{periode}} ({{reference}})',
          message:
            'Bonjour {{locataire}},\n\nLe loyer de {{periode}} pour {{bien}} demeure impayé à hauteur de {{montantDu}}, {{joursRetard}} jours après son échéance.\n\nSans règlement de votre part, MTM Immobilier engagera la procédure prévue au bail.\n\nCordialement,\nMTM Immobilier — Gestion locative',
        },
      ],
      description:
        'Calendrier et modèles de relance de loyer : un palier par niveau, jetons {{locataire}}, {{bien}}, {{periode}}, {{montantDu}}, {{joursRetard}}, {{reference}}',
    },
  ];
  for (const setting of locatifSettings) {
    await prisma.systemSetting.upsert({
      where: { key: setting.key },
      update: {},
      create: {
        key: setting.key,
        value: setting.value as never,
        description: setting.description,
        isSensitive: false,
      },
    });
  }
  console.log('  Référentiels gestion locative J2.1 semés');

  // --- Référentiels construction et chantier (J2.3, section 16 CDC) ---
  // La section 25 impose que MTM fasse évoluer ses listes sans
  // développement : rien de métier n’est figé dans le code.
  const constructionSettings: {
    key: string;
    value: unknown;
    description: string;
  }[] = [
    {
      key: 'construction.statuts',
      value: [
        'prepare',
        'en_cours',
        'suspendu',
        'receptionne',
        'cloture',
        'abandonne',
      ],
      description: 'Cycle de vie d’un chantier (section 16)',
    },
    {
      key: 'construction.typesProjet',
      value: [
        'villa',
        'immeuble',
        'local_commercial',
        'cloture',
        'renovation',
        'viabilisation',
        'autre',
      ],
      description: 'Nature de l’ouvrage construit',
    },
    {
      key: 'construction.statutsJalon',
      value: ['a_venir', 'en_cours', 'termine', 'bloque', 'annule'],
      description: 'États d’un jalon du planning',
    },
    {
      key: 'construction.jalonsType',
      value: [
        'etudes_et_permis',
        'terrassement',
        'fondations',
        'elevation',
        'dalle',
        'toiture',
        'second_oeuvre',
        'finitions',
        'reception',
      ],
      description:
        'Déroulé type proposé à la création d’un chantier, adaptable projet par projet',
    },
    {
      key: 'construction.metiers',
      value: [
        'maconnerie',
        'terrassement',
        'ferraillage',
        'charpente',
        'electricite',
        'plomberie',
        'menuiserie',
        'peinture',
        'carrelage',
        'etudes',
        'controle',
        'autre',
      ],
      description: 'Corps de métier des prestataires de chantier',
    },
    {
      key: 'construction.statutsIntervenant',
      value: ['pressenti', 'engage', 'en_cours', 'termine', 'resilie'],
      description: 'Situation contractuelle d’un prestataire',
    },
    {
      key: 'construction.postesBudget',
      value: [
        'materiaux',
        'main_oeuvre',
        'equipement',
        'etudes',
        'administratif',
        'divers',
      ],
      description: 'Postes du budget prévisionnel d’un chantier',
    },
    {
      key: 'construction.unites',
      value: ['u', 'm', 'm2', 'm3', 'kg', 'tonne', 'sac', 'camion', 'forfait'],
      description: 'Unités de quantité des postes de matériaux',
    },
    {
      key: 'construction.statutsDepense',
      value: ['en_attente', 'valide', 'rejete'],
      description:
        'Contrôle comptable d’une dépense : elle ne pèse sur le budget qu’une fois validée',
    },
    {
      key: 'construction.modesPaiement',
      value: ['especes', 'virement', 'mobile_money', 'cheque', 'autre'],
      description: 'Modes de règlement des dépenses de chantier',
    },
    {
      key: 'construction.meteos',
      value: ['ensoleille', 'nuageux', 'pluie', 'vent', 'intemperies'],
      description: 'Conditions du jour notées au journal de chantier',
    },
    {
      key: 'construction.typesDocument',
      value: [
        'plan',
        'permis_construire',
        'devis',
        'contrat',
        'facture',
        'photo_chantier',
        'proces_verbal',
        'rapport_avancement',
        'autre',
      ],
      description: 'Types de pièces attachées à un chantier',
    },
    {
      key: 'construction.seuilAlerteBudget',
      value: 100,
      description:
        'Pourcentage du budget consommé au-delà duquel le chantier alerte (section 16)',
    },
    {
      key: 'construction.horizonEcheanceJours',
      value: 14,
      description:
        'Fenêtre, en jours, des échéances de jalon signalées comme proches',
    },
    {
      key: 'construction.retardCritiqueJours',
      value: 30,
      description:
        'Retard, en jours, au-delà duquel un chantier est signalé comme durablement en retard',
    },
  ];
  for (const setting of constructionSettings) {
    await prisma.systemSetting.upsert({
      where: { key: setting.key },
      update: {},
      create: {
        key: setting.key,
        value: setting.value as never,
        description: setting.description,
        isSensitive: false,
      },
    });
  }
  console.log('  Référentiels construction J2.3 semés');

  // --- Contenus marketing (J1.2) ---
  const contentBlocks = [
    {
      key: 'home.hero.title',
      title: 'Hero principal',
      content: 'Votre projet.\nNotre engagement.',
      type: 'hero',
      ordre: 0,
    },
    {
      key: 'home.hero.subtitle',
      title: 'Sous-titre hero',
      content:
        'Terrains et villas vérifiés, accompagnement transparent et solutions concrètes pour investir, construire et transmettre au Sénégal.',
      type: 'hero',
      ordre: 1,
    },
    {
      key: 'home.cta.title',
      title: 'CTA principal',
      content: 'Découvrir nos biens',
      type: 'stat',
      ordre: 2,
    },
    {
      key: 'about.title',
      title: 'Titre À propos',
      content: 'Une présence locale,\nune vision ouverte.',
      type: 'text',
      ordre: 10,
    },
    {
      key: 'about.text',
      title: 'Texte À propos',
      content:
        'MTM Immobilier accompagne les particuliers, les investisseurs et la diaspora dans leurs projets immobiliers au Sénégal avec une approche fondée sur la proximité et la transparence.',
      type: 'text',
      ordre: 11,
    },
    {
      key: 'testimonial.1',
      title: 'Aminata D. · Dakar',
      content:
        'Terrain idéal pour mon projet de construction. L’équipe MTM a été à l’écoute tout au long du processus.',
      type: 'testimonial',
      ordre: 20,
    },
    {
      key: 'testimonial.2',
      title: 'Mamadou S. · Saly',
      content:
        'Grâce à MTM Immobilier, j’ai pu acquérir mon terrain à Saly en toute confiance.',
      type: 'testimonial',
      ordre: 21,
    },
    {
      key: 'testimonial.3',
      title: 'Fatou N. · Thiès',
      content:
        'Professionnels et réactifs. Je recommande vivement MTM pour toute démarche foncière.',
      type: 'testimonial',
      ordre: 22,
    },
    {
      key: 'news.1.title',
      title: 'Actualité 1',
      content: "Étapes essentielles avant d'acheter un terrain",
      type: 'text',
      ordre: 30,
    },
    {
      key: 'news.1.tag',
      title: 'Tag actualité 1',
      content: 'Investissement',
      type: 'stat',
      ordre: 31,
    },
    {
      key: 'news.1.excerpt',
      title: 'Extrait actualité 1',
      content: 'Les points à vérifier pour avancer avec clarté.',
      type: 'text',
      ordre: 32,
    },
    {
      key: 'news.2.title',
      title: 'Actualité 2',
      content: 'Investir depuis la diaspora, simplement',
      type: 'text',
      ordre: 33,
    },
    {
      key: 'news.2.tag',
      title: 'Tag actualité 2',
      content: 'Conseil',
      type: 'stat',
      ordre: 34,
    },
    {
      key: 'news.2.excerpt',
      title: 'Extrait actualité 2',
      content: 'Les bons réflexes pour piloter un projet à distance.',
      type: 'text',
      ordre: 35,
    },
    {
      key: 'news.3.title',
      title: 'Actualité 3',
      content: 'Comprendre les statuts fonciers',
      type: 'text',
      ordre: 36,
    },
    {
      key: 'news.3.tag',
      title: 'Tag actualité 3',
      content: 'Territoire',
      type: 'stat',
      ordre: 37,
    },
    {
      key: 'news.3.excerpt',
      title: 'Extrait actualité 3',
      content: "Un éclairage pour mieux lire les documents d'un bien.",
      type: 'text',
      ordre: 38,
    },
    // --- Coordonnées de l'entreprise (affichées dans le pied de page, la page
    // Contact et le bouton WhatsApp du site public) : administrables sans
    // intervention développeur, conformément à la section 5 du CDC.
    {
      key: 'contact.adresse',
      title: 'Adresse',
      content: 'Dakar, Sénégal',
      type: 'text',
      ordre: 40,
    },
    {
      key: 'contact.telephone',
      title: 'Téléphone',
      content: '+221 78 366 26 51',
      type: 'text',
      ordre: 41,
    },
    {
      key: 'contact.email',
      title: 'E-mail',
      content: 'contact@mtm-immobilier.sn',
      type: 'text',
      ordre: 42,
    },
    {
      key: 'contact.whatsapp',
      title: 'Numéro WhatsApp (format international, sans +)',
      content: '221783662651',
      type: 'text',
      ordre: 43,
    },
    // Les démarches administratives sont suivies directement par la direction,
    // qui reçoit donc ces demandes sur son propre numéro. Le site public
    // retombe sur `contact.whatsapp` si ce bloc est vidé.
    {
      key: 'contact.whatsapp.demarches',
      title:
        'Numéro WhatsApp — démarches administratives (format international, sans +)',
      content: '221771551810',
      type: 'text',
      ordre: 44,
    },
    // --- Pages de services (Phase 2 côté métier, présentation éditable dès maintenant).
    // Une ligne par point/étape, séparées par un retour à la ligne.
    {
      key: 'gestion-locative.intro',
      title: 'Gestion locative — introduction',
      content:
        'Confiez-nous la gestion de vos biens : nous nous occupons des locataires, des loyers et du suivi administratif, pour une tranquillité d’esprit totale.',
      type: 'text',
      ordre: 50,
    },
    {
      key: 'construction.intro',
      title: 'Construction — introduction',
      content:
        'Du devis à la livraison, MTM Immobilier accompagne vos projets de construction avec un suivi rigoureux et transparent.',
      type: 'text',
      ordre: 52,
    },
    {
      key: 'construction.etapes',
      title:
        'Construction — étapes (une par ligne, format « Titre | Description »)',
      content:
        'Étude et devis | Analyse de votre terrain et de votre programme, chiffrage détaillé.\nPlanification | Planning de chantier avec jalons et points de contrôle réguliers.\nSuivi de chantier | Journal de chantier, photos et rapports partagés avec vous.\nLivraison | Réception des travaux et remise des documents du projet.',
      type: 'text',
      ordre: 53,
    },
    {
      key: 'demarches.intro',
      title: 'Démarches — introduction',
      content:
        'Vous envisagez d’acheter un terrain ou une villa, notamment depuis l’étranger ? Notre équipe se déplace pour vérifier le bien avant votre engagement. Tarif communiqué sur devis selon la nature du dossier.',
      type: 'text',
      ordre: 54,
    },
    // La liste des prestations annoncées au public. Elle vit ici plutôt que
    // dans le code du site : le catalogue commercial bouge plus vite que les
    // déploiements.
    {
      key: 'demarches.prestations',
      title:
        'Démarches — prestations (une par ligne, format « Titre | Description »)',
      content:
        'Vérification avant achat | Contrôle du bien et de sa situation administrative avant votre engagement.\nDépôt de mutation | Transfert de propriété déposé au service des Impôts et Domaines.\nDépôt de bail | Constitution du dossier et dépôt auprès du service compétent.\nDépôt d’autorisation de construire | Demande déposée auprès de la mairie, suivie jusqu’à la décision.\nRetrait de documents | Retrait de vos pièces auprès des mairies ou des services des Impôts et Domaines.\nAutres démarches foncières | Décrivez votre besoin : nous vous disons si nous pouvons le traiter.',
      type: 'text',
      ordre: 53,
    },
    {
      key: 'demarches.prestations-techniques',
      title:
        'Démarches — services techniques (une par ligne, format « Titre | Description »)',
      content:
        'Plans architecturaux | Conception de vos plans par un architecte.\nPlans de géomètre | Levé, bornage et plan établis par un géomètre.',
      type: 'text',
      ordre: 54,
    },
    {
      key: 'demarches.etapes',
      title:
        'Démarches — étapes (une par ligne, format « Titre | Description »)',
      content:
        'Demande | Vous nous transmettez le bien concerné et vos pièces disponibles.\nÉtude de faisabilité | Une étude préalable peut être réalisée avant engagement complet.\nVérification physique | Visite sur site : constat, photos, accès, environnement.\nVérification administrative | Consultation des administrations compétentes (mairie, service des Domaines...).\nRapport | Conclusion structurée et recommandation : favorable, défavorable ou à compléter.',
      type: 'text',
      ordre: 55,
    },
  ];

  for (const block of contentBlocks) {
    await prisma.contentBlock.upsert({
      where: { key: block.key },
      // Les contenus peuvent être personnalisés depuis le back-office.
      // Le seed ne doit jamais remplacer une valeur existante.
      update: {},
      create: block,
    });
  }

  console.log('Seed Phase 0 — terminé');
}

main()
  .catch((error) => {
    console.error('Erreur durant le seed :', error);
    process.exit(1);
  })
  .finally(() => {
    void prisma.$disconnect();
  });
