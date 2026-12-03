import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ClientAccountDialog } from '../../../shared/dialogs/client-account-dialog';
import { VentesApiService } from '../../../core/services/api/ventes-api.service';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatSelectModule } from '@angular/material/select';
import { MatTooltipModule } from '@angular/material/tooltip';
import {
  LucideArrowLeft,
  LucideChevronDown,
  LucideFileText,
  LucidePencil,
  LucideMapPinned,
  LucidePlus,
  LucideTrash2,
  LucideUpload,
  LucideClipboardList,
  LucideExternalLink,
  LucideKeyRound,
  LucideMail,
  LucideMapPin,
  LucideUserRound,
  LucideCircleX,
  LucideCircleAlert,
  LucideEllipsis,
  LucideEye,
  LucideFolderOpen,
  LucideImage,
  LucideLock,
  LucideSearch,
  LucideInfo,
  LucideLayoutGrid,
  LucideReceipt,
} from '@lucide/angular';
import { MenuActions, type GroupeMenu } from '../../../shared/components/menu-actions/menu-actions';
import { forkJoin, type Observable } from 'rxjs';
import {
  indicateursPieces,
  lignesPieces,
  regrouperPieces,
  type FiltrePieces,
  type LignePiece,
  type VersionProtocole,
} from './pieces-groupes';
import { Pagination } from '../../../shared/components/pagination/pagination';
import { DemarchesApiService } from '../../../core/services/api/demarches-api.service';
import { TerrainsApiService } from '../../../core/services/api/terrains-api.service';
import type { TerrainCatalogueItem } from '../../../core/models/terrain.model';
import type {
  DocumentMission,
  ElementManquantProtocole,
  EtapeMission,
  MissionCollaborateur,
  MissionDetail as MissionDetailModel,
  MissionOptions,
} from '../../../core/models/mission.model';
import { SessionService } from '../../../core/services/session.service';
import { NotificationService } from '../../../shared/services/notification.service';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';
import { JustificationDialog } from '../../../shared/dialogs/justification-dialog';
import { ConstatDialog } from './constat-dialog';
import { ReglementsMissionComponent } from './reglements-mission';
import { estImageCloudinary, vignetteCloudinary } from '../../../shared/utils/cloudinary';
import {
  ADMINISTRATIONS,
  CONFORMITES,
  DECISIONS,
  ETAPES_TERMINALES,
  MISSION_ETAPES,
  RESULTATS_ADMINISTRATION,
  TYPES_DOCUMENT,
  TYPES_VERIFICATION,
  URGENCES,
  estEnRetard,
  help,
  label,
  nomPersonne,
  pillClass,
} from '../mission-status';
import { ConfirmService } from '../../../shared/dialogs/confirm-dialog';
import { FilDiscussion } from '../../../shared/components/fil-discussion/fil-discussion';
import {
  FicheOnglets,
  type OngletFiche,
} from '../../../shared/components/fiche-client/fiche-onglets';
import { TachesDossier } from '../../../shared/components/taches-dossier/taches-dossier';
import { LirePieceDirective } from '../../../shared/directives/lire-piece.directive';

/**
/**
 * Parcours d'une vérification, dans l'ordre de la section 14 du cahier des
 * charges. Il ne sert plus que de repli : le parcours réel dépend de la
 * famille de la prestation et vient des options de l'API, car un dépôt de
 * bail ne franchit pas les étapes d'une vérification foncière.
 */
/** « Client : … » « Bien : … » : ce qui manque, rangé par rubrique du protocole. */
export function messageProtocoleIncomplet(manques: ElementManquantProtocole[]): string {
  const rubriques = [...new Set(manques.map((m) => m.rubrique))];
  return [
    'Il manque, dans la fiche de la mission :',
    ...rubriques.map(
      (rubrique) =>
        `• ${rubrique} : ${manques
          .filter((m) => m.rubrique === rubrique)
          .map((m) => m.libelle)
          .join(' ; ')}`,
    ),
  ].join('\n');
}

const PARCOURS_VERIFICATION = [
  'demande',
  'faisabilite',
  'verification_physique',
  'verification_administrative',
  'rapport',
];

/**
 * Fiche d'une mission de vérification : les cinq étapes du cahier des charges
 * lues comme un parcours — l'étape en cours ouverte, celles qui sont franchies
 * repliées en une ligne, les suivantes annoncées. Le client, le terrain et le
 * suivi restent visibles en permanence dans la colonne latérale.
 */
@Component({
  selector: 'app-mission-detail',
  imports: [
    Pagination,
    LirePieceDirective,
    MenuActions,
    LucideUserRound,
    LucideMapPin,
    LucideMail,
    LucideKeyRound,
    LucideExternalLink,
    LucideClipboardList,
    FicheOnglets,
    RouterLink,
    FilDiscussion,
    TachesDossier,
    DatePipe,
    MoneyPipe,
    ReactiveFormsModule,
    MatButtonModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatInputModule,
    MatMenuModule,
    MatSelectModule,
    MatTooltipModule,
    ReglementsMissionComponent,
    LucideArrowLeft,
    LucideChevronDown,
    LucideFileText,
    LucidePencil,
    LucideCircleAlert,
    LucideEllipsis,
    LucideEye,
    LucideFolderOpen,
    LucideImage,
    LucideLock,
    LucideSearch,
    LucideInfo,
    LucideLayoutGrid,
    LucideReceipt,
    LucideMapPinned,
    LucidePlus,
    LucideTrash2,
    LucideUpload,
  ],
  templateUrl: './mission-detail.html',
  styleUrl: './mission-detail.scss',
})
export class MissionDetail implements OnInit {
  private readonly confirmer = inject(ConfirmService);
  private readonly api = inject(DemarchesApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);
  private readonly notify = inject(NotificationService);
  private readonly formBuilder = inject(FormBuilder);
  private readonly sessionService = inject(SessionService);
  private readonly terrainsApi = inject(TerrainsApiService);
  private readonly ventesApi = inject(VentesApiService);

  protected readonly mission = signal<MissionDetailModel | null>(null);
  protected readonly options = signal<Partial<MissionOptions>>({});
  protected readonly collaborateurs = signal<MissionCollaborateur[]>([]);
  protected readonly terrains = signal<TerrainCatalogueItem[]>([]);
  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  /** Joindre l'annexe photo au rapport : au choix, à chaque génération. */
  protected readonly avecPhotos = signal(true);

  protected readonly canCreateClient = this.sessionService.hasPermission('clients:creer');

  protected readonly canModify = computed(() =>
    this.sessionService.hasPermission('demarches:modifier'),
  );
  /**
   * Décision, conclusion, génération du rapport et clôture : ce que l'API
   * exige derrière `demarches:valider`, distinct de la simple saisie.
   */
  protected readonly canValidate = computed(() =>
    this.sessionService.hasPermission('demarches:valider'),
  );
  protected readonly canPublish = computed(() =>
    this.sessionService.hasPermission('demarches:publier'),
  );
  protected readonly canDelete = computed(() =>
    this.sessionService.hasPermission('demarches:supprimer'),
  );

  /**
   * Le parcours d'une vérification, dans l'ordre de la section 14 du cahier
   * des charges. La fiche se lit comme ce parcours : l'étape en cours est
   * ouverte, celles qui sont franchies se replient en une ligne, les
   * suivantes restent annoncées mais fermées.
   */
  /**
   * Famille de la prestation ouverte. Sans options chargées, on suppose une
   * vérification : c'est le parcours historique du module.
   */
  protected readonly famille = computed(() => {
    const type = this.mission()?.typeVerification;
    const table = this.options().famillesParType ?? {};
    return (type && table[type]) || 'verification';
  });

  /** Vrai pour le parcours historique, qui a ses écrans dédiés. */
  protected readonly estVerification = computed(() => this.famille() === 'verification');

  /** Étapes du parcours, fins de parcours exclues : c'est le fil de lecture. */
  protected readonly parcours = computed(() => {
    const table = this.options().parcoursParFamille ?? {};
    const etapes = table[this.famille()] ?? PARCOURS_VERIFICATION;
    return etapes.filter((etape) => !ETAPES_TERMINALES.includes(etape));
  });

  /** Étapes à dérouler sous la demande, pour les parcours sans écran dédié. */
  protected readonly etapesGeneriques = computed(() =>
    this.parcours().filter((etape) => etape !== 'demande'),
  );

  /**
   * Étape dépliée. `null` : celle en cours, ce qui est le cas au chargement.
   * Une chaîne vide referme tout, y compris l'étape en cours.
   */
  protected readonly etapeOuverte = signal<string | null>(null);

  /** Rang atteint dans le parcours ; une mission close les a toutes franchies. */
  private readonly rangAtteint = computed(() => {
    const statut = this.mission()?.statut ?? 'demande';
    const parcours = this.parcours();
    if (ETAPES_TERMINALES.includes(statut)) return parcours.length;
    const rang = parcours.indexOf(statut);
    return rang < 0 ? 0 : rang;
  });

  protected etatEtape(code: string): 'fait' | 'en_cours' | 'a_venir' {
    const rang = this.parcours().indexOf(code);
    const atteint = this.rangAtteint();
    if (rang < atteint) return 'fait';
    return rang === atteint ? 'en_cours' : 'a_venir';
  }

  protected estOuverte(code: string): boolean {
    const ouverte = this.etapeOuverte();
    return ouverte === null ? this.etatEtape(code) === 'en_cours' : ouverte === code;
  }

  protected etatLabel(etat: 'fait' | 'en_cours' | 'a_venir'): string {
    if (etat === 'fait') return 'Fait';
    return etat === 'en_cours' ? 'En cours' : 'À venir';
  }

  protected basculerEtape(code: string): void {
    this.etapeOuverte.set(this.estOuverte(code) ? '' : code);
  }

  /** L'étape qui suit, quand elle est autorisée : le geste principal de la fiche. */
  protected readonly etapeSuivante = computed(() => {
    if (this.estTerminee()) return null;
    const suivante = this.parcours()[this.rangAtteint() + 1] ?? 'cloturee';
    return this.etapesSelectionnables().includes(suivante) ? suivante : null;
  });

  /**
   * Étapes proposables dans le sélecteur : celles du parcours de la
   * prestation, et non plus tout le référentiel — proposer « vérification
   * physique » sur un dépôt de bail ne mènerait qu'à un refus de l'API. La
   * clôture exige en plus la validation.
   */
  protected readonly etapesSelectionnables = computed(() => {
    const table = this.options().parcoursParFamille ?? {};
    const toutes = table[this.famille()] ?? [...PARCOURS_VERIFICATION, ...ETAPES_TERMINALES];
    return toutes.filter((etape) => etape !== 'cloturee' || this.canValidate());
  });

  /** Constats rattachés à une étape donnée, pour les parcours génériques. */
  protected constatsDeLEtape(code: string) {
    return (this.mission()?.etapes ?? []).filter((etape) => etape.type === code);
  }

  /** Constats de terrain et administrations, séparés comme dans le rapport. */
  protected readonly constatsPhysiques = computed(() =>
    (this.mission()?.etapes ?? []).filter((etape) => etape.type === 'verification_physique'),
  );
  protected readonly constatsAdministratifs = computed(() =>
    (this.mission()?.etapes ?? []).filter((etape) => etape.type === 'verification_administrative'),
  );
  protected readonly rapports = computed(() =>
    (this.mission()?.documents ?? []).filter((doc) => doc.type === 'rapport'),
  );
  protected readonly pieces = computed(() =>
    (this.mission()?.documents ?? []).filter((doc) => doc.type !== 'rapport' && !doc.etapeId),
  );
  protected readonly onglet = signal('parcours');
  protected readonly onglets = computed<OngletFiche[]>(() => [
    { id: 'parcours', libelle: 'Parcours', icone: 'etapes' },
    { id: 'reglements', libelle: 'Prix et règlements', icone: 'paiements' },
    {
      id: 'pieces',
      libelle: 'Pièces du dossier',
      icone: 'documents',
      pastille: this.pieces().length || null,
    },
    { id: 'suivi', libelle: 'Tâches et échanges', icone: 'suivi' },
  ]);
  protected readonly estTerminee = computed(() =>
    ETAPES_TERMINALES.includes(this.mission()?.statut ?? ''),
  );

  /**
   * La demande du client (étape 1). Modifiable : une localisation se précise
   * après un appel, une échéance se pose — et une mission déposée depuis
   * l'espace client arrive sans échéance ni terrain rattaché.
   */
  protected readonly demande = this.formBuilder.nonNullable.group({
    typeVerification: [''],
    objectif: [''],
    terrainId: [''],
    localisation: [''],
    commune: [''],
    region: [''],
    departement: [''],
    quartier: [''],
    lot: [''],
    parcelle: [''],
    natureBien: ['terrain'],
    superficieAnnoncee: [null as number | null],
    referenceFoncier: [''],
    vendeurDeclare: [''],
    dateVisitePrevue: [''],
    heureVisite: [''],
    lieuRdv: [''],
    contactSite: [''],
    dateDebutRecherche: [''],
    dateRemiseRapport: [''],
    urgence: [''],
    dateEcheance: [''],
    budgetAnnonce: [null as number | null],
  });

  /** Étude de faisabilité et facturation (étape 2). */
  protected readonly faisabilite = this.formBuilder.nonNullable.group({
    faisabiliteConclusion: [''],
    faisabiliteNotes: [''],
    montantDevis: [null as number | null],
    fraisEtude: [null as number | null],
  });

  /** Conclusion du rapport (étape 5). */
  protected readonly conclusion = this.formBuilder.nonNullable.group({
    decision: [''],
    conclusion: [''],
    reserves: [''],
    recommandation: [''],
  });

  protected readonly actionsPlus = computed<GroupeMenu[]>(() => [
    {
      actions: [
        {
          libelle: 'Abandonner la mission',
          aide: 'Le motif reste sur la fiche et explique l’arrêt au client',
          icone: LucideCircleX,
          action: () => this.changerEtape('abandonnee'),
        },
      ],
    },
    {
      actions: [
        {
          libelle: 'Supprimer la mission',
          aide: 'Efface le dossier et ses constats',
          icone: LucideTrash2,
          danger: true,
          action: () => this.supprimerMission(),
        },
      ],
    },
  ]);

  ngOnInit(): void {
    // « ?onglet=pieces » : on revient d'une pièce ouverte dans le back-office, sur l'onglet d'où l'on venait.
    const onglet = this.route.snapshot.queryParamMap.get('onglet');
    if (onglet && this.onglets().some((o) => o.id === onglet)) this.onglet.set(onglet);
    this.api.getOptions().subscribe({
      next: (options) => this.options.set(options),
      error: () => this.options.set({}),
    });
    this.terrainsApi.catalogueProposition().subscribe({
      next: (items) => this.terrains.set(items),
      error: () => this.terrains.set([]),
    });
    this.api.getCollaborateurs().subscribe({
      next: (liste) => this.collaborateurs.set(liste),
      error: () => this.collaborateurs.set([]),
    });
    this.charger();
  }

  protected retour(): void {
    void this.router.navigate(['/demarches/missions']);
  }

  // --- Libellés ---

  protected etapeLabel(etape: string | null): string {
    return label(MISSION_ETAPES, etape);
  }

  protected etapePill(etape: string | null): string {
    return pillClass(MISSION_ETAPES, etape);
  }

  protected etapeAide(etape: string | null): string {
    return help(MISSION_ETAPES, etape);
  }

  protected typeLabel(type: string | null): string {
    return label(TYPES_VERIFICATION, type);
  }

  protected urgenceLabel(urgence: string | null): string {
    return label(URGENCES, urgence);
  }

  protected urgencePill(urgence: string | null): string {
    return pillClass(URGENCES, urgence);
  }

  protected decisionLabel(decision: string | null): string {
    return label(DECISIONS, decision);
  }

  protected decisionPill(decision: string | null): string {
    return pillClass(DECISIONS, decision);
  }

  protected conformiteLabel(valeur: string | null): string {
    return label(CONFORMITES, valeur);
  }

  protected conformitePill(valeur: string | null): string {
    return pillClass(CONFORMITES, valeur);
  }

  protected administrationLabel(valeur: string | null): string {
    return label(ADMINISTRATIONS, valeur);
  }

  protected resultatLabel(valeur: string | null): string {
    return label(RESULTATS_ADMINISTRATION, valeur);
  }

  protected resultatPill(valeur: string | null): string {
    return pillClass(RESULTATS_ADMINISTRATION, valeur);
  }

  protected documentLabel(type: string): string {
    return label(TYPES_DOCUMENT, type);
  }

  protected personne(valeur: { firstName: string | null; lastName: string | null } | null): string {
    return nomPersonne(valeur);
  }

  /** Pièces rattachées à un constat précis : photos de cette visite-là. */
  protected piecesDuConstat(constatId: string): DocumentMission[] {
    return (this.mission()?.documents ?? []).filter((document) => document.etapeId === constatId);
  }

  protected photosDuConstat(constatId: string): DocumentMission[] {
    return this.piecesDuConstat(constatId).filter((document) =>
      estImageCloudinary(document.secureUrl),
    );
  }

  protected autresPiecesDuConstat(constatId: string): DocumentMission[] {
    return this.piecesDuConstat(constatId).filter(
      (document) => !estImageCloudinary(document.secureUrl),
    );
  }

  /** Photos du dossier sans constat rattaché (pièces fournies par le client). */
  protected readonly photosLibres = computed(() =>
    this.pieces().filter((document) => estImageCloudinary(document.secureUrl)),
  );

  /** Les pièces rangées par nature : protocole (versions), factures, photos, autres. */
  protected readonly groupes = computed(() => regrouperPieces(this.pieces()));

  // Tableau des pièces : filtre par nature, recherche et pagination.
  protected readonly filtresPieces: { cle: FiltrePieces; libelle: string }[] = [
    { cle: 'tous', libelle: 'Tous' },
    { cle: 'protocoles', libelle: 'Protocoles' },
    { cle: 'factures', libelle: 'Factures' },
    { cle: 'photos', libelle: 'Photos' },
    { cle: 'autres', libelle: 'Autres' },
  ];
  protected readonly filtrePieces = signal<FiltrePieces>('tous');
  protected readonly recherchePieces = signal('');
  protected readonly pagePieces = signal(1);
  protected readonly taillePieces = signal(10);
  protected readonly indicateursPieces = computed(() => indicateursPieces(this.pieces()));
  protected readonly lignesPiecesFiltrees = computed(() =>
    lignesPieces(this.pieces(), this.filtrePieces(), this.recherchePieces()),
  );
  protected readonly lignesPiecesPage = computed(() => {
    const debut = (this.pagePieces() - 1) * this.taillePieces();
    return this.lignesPiecesFiltrees().slice(debut, debut + this.taillePieces());
  });

  protected choisirFiltrePieces(filtre: FiltrePieces): void {
    this.filtrePieces.set(filtre);
    this.pagePieces.set(1);
  }

  protected rechercherPieces(terme: string): void {
    this.recherchePieces.set(terme);
    this.pagePieces.set(1);
  }

  protected libelleGroupe(groupe: LignePiece['groupe']): string {
    return { protocole: 'Protocole', facture: 'Facture', photo: 'Photo', autre: 'Autre' }[groupe];
  }

  /** Supprimer depuis le tableau : une version du protocole emporte son PDF et son Word. */
  protected supprimerLigne(ligne: LignePiece): void {
    if (ligne.groupe === 'protocole' && ligne.word) {
      this.supprimerVersion({
        cle: ligne.piece.id,
        libelle: `Version ${ligne.version ?? ''}`.trim(),
        date: ligne.piece.createdAt,
        principal: ligne.piece,
        word: ligne.word,
        depose: false,
      });
    } else {
      this.supprimerDocument(ligne.piece);
    }
  }

  protected readonly autresPieces = computed(() =>
    this.pieces().filter((document) => !estImageCloudinary(document.secureUrl)),
  );

  protected vignette(url: string): string {
    return vignetteCloudinary(url, 320);
  }

  protected enRetard(): boolean {
    const mission = this.mission();
    return mission ? estEnRetard(mission) : false;
  }

  /** Localisation affichée : le terrain du catalogue, sinon la description libre. */
  protected lieu(): string {
    const mission = this.mission();
    if (!mission) return '—';
    if (mission.terrain) {
      return [mission.terrain.nom, mission.terrain.commune, mission.terrain.region]
        .filter(Boolean)
        .join(' · ');
    }
    return (
      [mission.localisation, mission.commune, mission.region].filter(Boolean).join(', ') ||
      'Localisation non précisée'
    );
  }

  protected coordonnees(): string | null {
    const mission = this.mission();
    if (!mission?.latitude || !mission?.longitude) return null;
    return `${mission.latitude}, ${mission.longitude}`;
  }

  // --- Actions ---

  protected ajouterConstat(type: string): void {
    const mission = this.mission();
    if (!mission) return;
    ConstatDialog.open(this.dialog, {
      type,
      conformites: this.options().conformites ?? [],
      administrations: this.options().administrations ?? [],
      resultats: this.options().resultatsAdministration ?? [],
    }).subscribe((payload) => {
      if (!payload) return;
      this.executer(this.api.addEtape(mission.id, payload), 'Constat enregistré');
    });
  }

  protected modifierConstat(constat: EtapeMission): void {
    const mission = this.mission();
    if (!mission) return;
    ConstatDialog.open(this.dialog, {
      type: constat.type,
      constat,
      conformites: this.options().conformites ?? [],
      administrations: this.options().administrations ?? [],
      resultats: this.options().resultatsAdministration ?? [],
    }).subscribe((payload) => {
      if (!payload) return;
      this.executer(this.api.updateEtape(mission.id, constat.id, payload), 'Constat mis à jour');
    });
  }

  protected supprimerConstat(constat: EtapeMission): void {
    const mission = this.mission();
    if (!mission) return;
    this.confirmer
      .ask(`Supprimer le constat « ${constat.titre} » ? Il disparaîtra du rapport remis au client.`)
      .subscribe((confirme) => {
        if (!confirme) return;
        this.executer(this.api.removeEtape(mission.id, constat.id), 'Constat supprimé');
      });
  }

  protected enregistrerDemande(): void {
    const mission = this.mission();
    if (!mission) return;
    const valeur = this.demande.getRawValue();
    const texte = (item: string) => (item.trim() ? item.trim() : undefined);
    this.executer(
      this.api.update(mission.id, {
        typeVerification: valeur.typeVerification || undefined,
        objectif: texte(valeur.objectif),
        terrainId: valeur.terrainId || undefined,
        localisation: texte(valeur.localisation),
        commune: texte(valeur.commune),
        region: texte(valeur.region),
        departement: texte(valeur.departement),
        quartier: texte(valeur.quartier),
        lot: texte(valeur.lot),
        parcelle: texte(valeur.parcelle),
        natureBien: texte(valeur.natureBien),
        superficieAnnoncee: valeur.superficieAnnoncee ?? undefined,
        referenceFoncier: texte(valeur.referenceFoncier),
        vendeurDeclare: texte(valeur.vendeurDeclare),
        dateVisitePrevue: valeur.dateVisitePrevue
          ? new Date(valeur.dateVisitePrevue).toISOString()
          : undefined,
        heureVisite: texte(valeur.heureVisite),
        lieuRdv: texte(valeur.lieuRdv),
        contactSite: texte(valeur.contactSite),
        dateDebutRecherche: valeur.dateDebutRecherche
          ? new Date(valeur.dateDebutRecherche).toISOString()
          : undefined,
        dateRemiseRapport: valeur.dateRemiseRapport
          ? new Date(valeur.dateRemiseRapport).toISOString()
          : undefined,
        urgence: valeur.urgence || undefined,
        dateEcheance: valeur.dateEcheance ? new Date(valeur.dateEcheance).toISOString() : undefined,
        budgetAnnonce: valeur.budgetAnnonce ?? undefined,
      }),
      'Demande mise à jour',
    );
  }

  /** Supprime la mission : réservé à la direction, et tracé. */
  protected supprimerMission(): void {
    const mission = this.mission();
    if (!mission) return;
    this.confirmer
      .ask(
        `Supprimer définitivement la mission ${mission.referenceInterne ?? ''} ? Constats et pièces seront perdus. Cette action est tracée.`,
      )
      .subscribe((confirme) => {
        if (!confirme) return;
        this.api.remove(mission.id).subscribe({
          next: () => {
            this.notify.success('Mission supprimée');
            this.retour();
          },
          error: (error: unknown) => this.notify.error(error, 'Suppression impossible'),
        });
      });
  }

  protected enregistrerFaisabilite(): void {
    const mission = this.mission();
    if (!mission) return;
    const valeur = this.faisabilite.getRawValue();
    const texte = (item: string) => (item.trim() ? item.trim() : undefined);
    this.executer(
      this.api.update(mission.id, {
        faisabiliteConclusion: valeur.faisabiliteConclusion || undefined,
        faisabiliteNotes: texte(valeur.faisabiliteNotes),
        montantDevis: valeur.montantDevis ?? undefined,
        fraisEtude: valeur.fraisEtude ?? undefined,
      }),
      'Étude de faisabilité enregistrée',
    );
  }

  protected enregistrerConclusion(): void {
    const mission = this.mission();
    if (!mission) return;
    const valeur = this.conclusion.getRawValue();
    const texte = (item: string) => (item.trim() ? item.trim() : undefined);
    this.executer(
      this.api.update(mission.id, {
        decision: valeur.decision || undefined,
        conclusion: texte(valeur.conclusion),
        reserves: texte(valeur.reserves),
        recommandation: texte(valeur.recommandation),
      }),
      'Conclusion enregistrée',
    );
  }

  protected changerEtape(statut: string): void {
    const mission = this.mission();
    if (!mission || statut === mission.statut) return;
    if (statut === 'abandonnee') {
      JustificationDialog.ask(this.dialog, {
        title: 'Abandonner la mission',
        description:
          'Le motif reste sur la fiche et explique au client pourquoi la mission s’arrête.',
        confirmLabel: 'Abandonner la mission',
      }).subscribe((justification) => {
        if (!justification) return;
        this.executer(this.api.transition(mission.id, statut, justification), 'Mission abandonnée');
      });
      return;
    }
    this.executer(
      this.api.transition(mission.id, statut),
      `Mission passée à « ${this.etapeLabel(statut)} »`,
    );
  }

  /**
   * Confie la mission à un collaborateur. C'est ce qui vide la vue « sans
   * responsable » : une mission que personne ne porte n'avance pas.
   */
  protected affecter(responsableId: string): void {
    const mission = this.mission();
    if (!mission || responsableId === (mission.responsable?.id ?? '')) return;
    this.executer(this.api.update(mission.id, { responsableId }), 'Mission confiée');
  }

  protected genererRapport(): void {
    const mission = this.mission();
    if (!mission) return;
    this.executer(
      this.api.generateReport(mission.id, this.avecPhotos()),
      'Rapport généré et publié dans l’espace client',
    );
  }

  /**
   * Avant de générer, on dit ce qui manque dans la fiche : un protocole sans prix, sans pièce d'identité ou sans date de visite
   * n'est pas signable. Rien n'est bloquant — la personne peut compléter la fiche d'abord, ou produire un brouillon.
   */
  protected genererProtocole(): void {
    const mission = this.mission();
    if (!mission) return;
    const generer = () =>
      this.executer(
        this.api.generateProtocol(mission.id),
        'Protocole généré et archivé dans les pièces du dossier',
      );
    this.api.controlerProtocole(mission.id).subscribe({
      next: (controle) => {
        if (controle.complet) {
          generer();
          return;
        }
        this.confirmer
          .ask({
            title: 'Le protocole n’est pas complet',
            message: `${messageProtocoleIncomplet(controle.manques)}\n\nComplétez la fiche, ou générez un brouillon à ne pas faire signer en l’état.`,
            confirmLabel: 'Générer un brouillon',
            cancelLabel: 'Compléter d’abord',
            danger: false,
          })
          .subscribe((confirme) => {
            if (confirme) generer();
          });
      },
      // Si le contrôle lui-même échoue, on ne bloque pas : le serveur reste juge de la génération.
      error: () => generer(),
    });
  }

  protected televerser(evenement: Event, type: string, etapeId?: string): void {
    const mission = this.mission();
    const input = evenement.target as HTMLInputElement;
    const fichier = input.files?.[0];
    if (!mission || !fichier) return;
    this.executer(
      this.api.addDocument(mission.id, type, fichier, { etapeId }),
      etapeId ? 'Photo ajoutée au constat' : 'Pièce ajoutée',
    );
    input.value = '';
  }

  protected basculerVisibilite(document: DocumentMission): void {
    const mission = this.mission();
    if (!mission) return;
    this.executer(
      this.api.setDocumentVisibility(mission.id, document.id, !document.isPublic),
      document.isPublic ? 'Pièce retirée de l’espace client' : 'Pièce visible par le client',
    );
  }

  /** Supprime une version du protocole : son PDF et son Word partent ensemble. */
  protected supprimerVersion(version: VersionProtocole): void {
    const mission = this.mission();
    if (!mission) return;
    const pieces = [version.principal, ...(version.word ? [version.word] : [])];
    this.confirmer
      .ask({
        title: `Supprimer la ${version.libelle.toLowerCase()} du protocole ?`,
        message:
          pieces.length > 1
            ? 'Son PDF et son Word seront supprimés du dossier. Les autres versions restent.'
            : 'Ce fichier sera supprimé du dossier. Les autres versions restent.',
        confirmLabel: 'Supprimer',
        danger: true,
      })
      .subscribe((confirme) => {
        if (!confirme) return;
        this.executer(
          forkJoin(pieces.map((piece) => this.api.removeDocument(mission.id, piece.id))),
          'Version du protocole supprimée',
        );
      });
  }

  protected supprimerDocument(document: DocumentMission): void {
    const mission = this.mission();
    if (!mission) return;
    this.confirmer.ask('Supprimer cette pièce du dossier ?').subscribe((confirme) => {
      if (!confirme) return;
      this.executer(this.api.removeDocument(mission.id, document.id), 'Pièce supprimée');
    });
  }

  /** Relit la fiche après une action du bloc « Règlements et facture ». */
  /** Ouvre l'accès espace client du demandeur depuis la mission, sans passer par sa fiche. */
  protected ouvrirEspaceClient(): void {
    const prospect = this.mission()?.prospect;
    if ((!prospect?.email && !prospect?.telephone) || !this.canCreateClient) return;
    ClientAccountDialog.open(this.dialog, {
      email: prospect.email,
      telephone: prospect.telephone,
      name: [prospect.prenom, prospect.nom].filter(Boolean).join(' '),
      scopeDescription: 'suivre sa mission, ses paiements et ses documents',
      create: (password) => this.ventesApi.createClientAccount(prospect.id, password),
    }).subscribe((cree) => {
      if (cree) this.recharger();
    });
  }

  protected recharger(): void {
    this.charger();
  }

  private charger(): void {
    const id = this.route.snapshot.paramMap.get('id');
    if (!id) return;
    if (!this.chargementInitialFait) this.loading.set(true);
    this.api.findOne(id).subscribe({
      next: (mission) => {
        this.appliquer(mission);
        this.finChargement();
      },
      error: (error: unknown) => {
        this.finChargement();
        this.notify.error(error, 'Mission introuvable');
        this.retour();
      },
    });
  }

  /** Le squelette ne s'affiche qu'au premier chargement : ensuite l'écran se met à jour en place, sans clignoter ni remonter. */
  private chargementInitialFait = false;

  private finChargement(): void {
    this.loading.set(false);
    this.chargementInitialFait = true;
  }

  private appliquer(mission: MissionDetailModel): void {
    this.mission.set(mission);
    const nombre = (valeur: number | string | null): number | null =>
      valeur === null || valeur === undefined ? null : Number(valeur);
    this.demande.patchValue({
      typeVerification: mission.typeVerification,
      objectif: mission.objectif ?? '',
      terrainId: mission.terrain?.id ?? '',
      localisation: mission.localisation ?? '',
      commune: mission.commune ?? '',
      region: mission.region ?? '',
      departement: mission.departement ?? '',
      quartier: mission.quartier ?? '',
      lot: mission.lot ?? '',
      parcelle: mission.parcelle ?? '',
      natureBien: mission.natureBien ?? 'terrain',
      superficieAnnoncee: nombre(mission.superficieAnnoncee),
      referenceFoncier: mission.referenceFoncier ?? '',
      vendeurDeclare: mission.vendeurDeclare ?? '',
      dateVisitePrevue: mission.dateVisitePrevue ? mission.dateVisitePrevue.slice(0, 10) : '',
      heureVisite: mission.heureVisite ?? '',
      lieuRdv: mission.lieuRdv ?? '',
      contactSite: mission.contactSite ?? '',
      dateDebutRecherche: mission.dateDebutRecherche ? mission.dateDebutRecherche.slice(0, 10) : '',
      dateRemiseRapport: mission.dateRemiseRapport ? mission.dateRemiseRapport.slice(0, 10) : '',
      urgence: mission.urgence,
      dateEcheance: mission.dateEcheance ? mission.dateEcheance.slice(0, 10) : '',
      budgetAnnonce: nombre(mission.budgetAnnonce),
    });
    this.faisabilite.patchValue({
      faisabiliteConclusion: mission.faisabiliteConclusion ?? '',
      faisabiliteNotes: mission.faisabiliteNotes ?? '',
      montantDevis: nombre(mission.montantDevis),
      fraisEtude: nombre(mission.fraisEtude),
    });
    this.conclusion.patchValue({
      decision: mission.decision ?? '',
      conclusion: mission.conclusion ?? '',
      reserves: mission.reserves ?? '',
      recommandation: mission.recommandation ?? '',
    });
  }

  /** Exécute une action puis recharge la fiche : un seul point d'erreur. */
  private executer(action: Observable<unknown>, succes: string): void {
    this.saving.set(true);
    action.subscribe({
      next: () => {
        this.saving.set(false);
        this.notify.success(succes);
        this.charger();
      },
      error: (error: unknown) => {
        this.saving.set(false);
        this.notify.error(error, 'Action impossible');
      },
    });
  }
}
