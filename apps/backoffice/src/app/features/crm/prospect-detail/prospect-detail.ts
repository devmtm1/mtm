import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import {
  MISSION_ETAPES,
  TYPES_VERIFICATION,
  label as libelleMission,
  pillClass as classeMission,
} from '../../demarches/mission-status';
import { STATUTS_CHANTIER, label as libelleChantier, pillClass as classeStatutChantier } from '../../construction/chantier-status';
import { FicheCarte } from '../../../shared/components/fiche-client/fiche-carte';
import { FicheEntete } from '../../../shared/components/fiche-client/fiche-entete';
import { FicheEspaceClient } from '../../../shared/components/fiche-client/fiche-espace-client';
import { FicheIdentite, type ComplementFiche } from '../../../shared/components/fiche-client/fiche-identite';
import { FicheOnglets, type OngletFiche } from '../../../shared/components/fiche-client/fiche-onglets';
import { completudeFiche, type DonneesFiche } from '../../../core/models/fiche-client';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe, LowerCasePipe } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatMenuModule } from '@angular/material/menu';
import { MatTooltipModule } from '@angular/material/tooltip';
import {
  LucideCheck,
  LucideClock,
  LucideFileText,
  LucidePencil,
  LucidePlus,
  LucideReceipt,
  LucideShieldCheck,
  LucideTrash2,
  LucideUpload,
  LucidePhone,
  LucideMessageCircle,
  LucideStickyNote,
  LucideCalendarClock,
  LucideArrowRightLeft,
  LucideUserPlus,
  LucideKeyRound,
  LucideHistory,
} from '@lucide/angular';
import { MenuActions, type GroupeMenu } from '../../../shared/components/menu-actions/menu-actions';
import { CrmApiService } from '../../../core/services/api/crm-api.service';
import { VentesApiService } from '../../../core/services/api/ventes-api.service';
import { SessionService } from '../../../core/services/session.service';
import type { ActiviteCrmItem, CommercialSummary, ProspectDetail as ProspectDetailModel, ProspectOptions, VisiteProspectItem } from '../../../core/models/prospect.model';
import { NotificationService } from '../../../shared/services/notification.service';
import { LabelPipe } from '../../../shared/pipes/label.pipe';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';
import { NextActionDialog } from '../../../shared/dialogs/next-action-dialog';
import { TextPromptDialog } from '../../../shared/dialogs/text-prompt-dialog';
import { StatusChoiceDialog } from '../../../shared/dialogs/status-choice-dialog';
import { HistoryDialog } from '../../../shared/dialogs/history-dialog';
import { ActiviteDialog } from '../activite-dialog/activite-dialog';
import { ClientAccountDialog } from '../../../shared/dialogs/client-account-dialog';
import { SalesDossierDialog } from '../sales-dossier-dialog/sales-dossier-dialog';
import { VisiteDialog } from '../visite-dialog/visite-dialog';
import { PARCOURS_CLIENT,
  ACTIVITY_STATUS,
  ACTIVITY_TYPES,
  CLOSED_STAGES,
  CONTACT_CHANNELS,
  EXIT_STAGES,
  INTEREST_LEVELS,
  OBJECTIONS,
  PIPELINE,
  PRICE_FEEDBACK,
  PRIORITIES,
  PURCHASE_GOALS,
  RECHERCHE_ACCES,
  RECHERCHE_DELAIS,
  RECHERCHE_DISPONIBILITES,
  RECHERCHE_EXIGENCES,
  RECHERCHE_FINANCEMENTS,
  RECHERCHE_STATUS,
  SOURCES,
  VISITE_CANCEL_REASONS,
  VISITE_FEEDBACK,
  VISITE_STATUS,
  dueLabel,
  help,
  isOverdue,
  label,
  pillClass,
  prospectName,
  relanceState,
  statusChoices,
  telLink,
  whatsappLink,
} from '../crm-status';
import { ConfirmService } from '../../../shared/dialogs/confirm-dialog';
import { FilDiscussion } from '../../../shared/components/fil-discussion/fil-discussion';
import { TachesDossier } from '../../../shared/components/taches-dossier/taches-dossier';
import { LirePieceDirective } from '../../../shared/directives/lire-piece.directive';

const ACTION_LABELS: Record<string, string> = {
  'prospect.created': 'Création du prospect',
  'prospect.updated': 'Modification de la fiche',
  'prospect.deleted': 'Suppression',
  'prospect.pipeline.transition': 'Changement d’étape',
  'prospect.commercial.assigned': 'Affectation à un commercial',
  'prospect.activite.created': 'Action planifiée',
  'prospect.activite.updated': 'Action modifiée',
  'prospect.activite.deleted': 'Action supprimée',
  'prospect.visite.created': 'Bien proposé',
  'prospect.visite.updated': 'Visite ou retour mis à jour',
  'prospect.visite.deleted': 'Proposition supprimée',
  'prospect.document.created': 'Document ajouté',
  'prospect.document.deleted': 'Document supprimé',
  'contact.converted': 'Converti depuis une demande web',
};

const FIELD_LABELS: Record<string, string> = {
  nom: 'Nom',
  prenom: 'Prénom',
  email: 'E-mail',
  telephone: 'Téléphone',
  paysResidence: 'Pays de résidence',
  sourceAcquisition: 'Source',
  whatsapp: 'WhatsApp',
  villeResidence: 'Ville',
  dateNaissance: 'Date de naissance',
  lieuNaissance: 'Lieu de naissance',
  typePieceIdentite: 'Type de pièce d’identité',
  niveauInteret: 'Niveau d’intérêt',
  zoneRecherchee: 'Zone recherchée',
  surfaceSouhaitee: 'Surface souhaitée',
  typeDocumentSouhaite: 'Document attendu',
  objectifAchat: 'Objectif',
  premierContactLe: 'Premier contact',
  premierContactMoyen: 'Moyen du premier contact',
  prochaineAction: 'Prochaine action',
  prochaineRelanceLe: 'Date de relance',
  motifSortie: 'Motif de sortie',
  terrainChoisiId: 'Bien choisi',
  offreClient: 'Offre du client',
  prixNegocie: 'Prix négocié',
  commentaireNegociation: 'Commentaire de négociation',
  besoins: 'Besoins',
  budgetMin: 'Budget min',
  budgetMax: 'Budget max',
  preferences: 'Préférences',
  commercialResponsableId: 'Commercial',
  statutPipeline: 'Étape',
  score: 'Score',
  titre: 'Titre',
  type: 'Type',
  statut: 'Statut',
  priorite: 'Priorité',
  dateEcheance: 'Échéance',
};

/**
 * Fiche prospect (J1.5) — vue 360° : coordonnées et besoins, étape du
 * pipeline, actions à faire, dossiers de vente, documents et historique,
 * avec les actions possibles depuis un seul endroit.
 */
@Component({
  selector: 'app-prospect-detail',
  imports: [
    LirePieceDirective,
    MenuActions,
    NgTemplateOutlet,
    FicheCarte,
    FicheEntete,
    FicheEspaceClient,
    FicheIdentite,
    FicheOnglets,
    RouterLink,
    FilDiscussion,
    TachesDossier,
    LabelPipe,
    MoneyPipe,
    DatePipe,
    LowerCasePipe,
    MatButtonModule,
    MatDialogModule,
    MatMenuModule,
    MatTooltipModule,
    LucideCheck,
    LucideClock,
    LucideFileText,
    LucidePencil,
    LucidePlus,
    LucideReceipt,
    LucideShieldCheck,
    LucideTrash2,
    LucideUpload,
  ],
  templateUrl: './prospect-detail.html',
  styleUrl: './prospect-detail.scss',
})
export class ProspectDetail implements OnInit {
  private readonly confirmer = inject(ConfirmService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly api = inject(CrmApiService);
  private readonly ventesApi = inject(VentesApiService);
  private readonly session = inject(SessionService);
  private readonly notify = inject(NotificationService);
  private readonly dialog = inject(MatDialog);

  protected readonly prospect = signal<ProspectDetailModel | null>(null);
  protected readonly loading = signal(true);
  protected readonly busy = signal(false);
  protected readonly options = signal<ProspectOptions | null>(null);
  protected readonly commercials = signal<CommercialSummary[]>([]);
  protected readonly canModify = this.session.hasPermission('crm:modifier');
  protected readonly canDelete = this.session.hasPermission('crm:supprimer');
  protected readonly canCreateClient = this.session.hasPermission('clients:creer');
  protected readonly canCreateSale = this.session.hasPermission('ventes:creer');
  /** Ce client peut se voir ouvrir une mission de vérification foncière (J2.2). */
  protected readonly canCreateMission = computed(() => this.session.hasPermission('demarches:creer'));
  protected readonly canSeeSales = this.session.hasPermission('ventes:consulter');
  protected readonly isSupervisor = this.session.hasSupervisionScope('crm');
  protected readonly peutLireIdentite = this.session.hasPermission('crm:identite');
  /** Un client de vérification ou de chantier ne suit pas le pipeline de vente : sa fiche montre sa mission ou son chantier. */
  protected readonly clientServices = computed(() => (this.prospect()?.parcours ?? 'acheteur') !== 'acheteur');
  protected readonly parcoursSens = computed(() => PARCOURS_CLIENT[this.prospect()?.parcours ?? 'acheteur']);
  protected readonly onglet = signal('identite');
  /** L'identité rangée au format commun des fiches (la même que pour un propriétaire ou un locataire). */
  protected readonly donneesFiche = computed<DonneesFiche>(() => {
    const p = this.prospect();
    return {
      prenom: p?.prenom,
      nom: p?.nom,
      telephone: p?.telephone,
      whatsapp: p?.whatsapp,
      email: p?.email,
      adresse: p?.adresse,
      ville: p?.villeResidence,
      pays: p?.paysResidence,
      dateNaissance: p?.dateNaissance,
      lieuNaissance: p?.lieuNaissance,
      nationalite: p?.nationalite,
      profession: p?.profession,
      typePiece: p?.typePieceIdentite,
      numeroPiece: p?.numeroPieceIdentite,
      pieceValiditeLe: p?.pieceValiditeLe,
      urgenceNom: p?.urgenceNom,
      urgenceLien: p?.urgenceLien,
      urgenceTelephone: p?.urgenceTelephone,
    };
  });
  /** Ce qu'il reste à renseigner ; vide pour qui n'a pas le droit de lire l'identité (les champs manqueraient à tort). */
  protected readonly completude = computed(() =>
    this.prospect() && this.peutLireIdentite ? completudeFiche(this.donneesFiche(), false) : null,
  );
  /** Origine de la fiche, à la suite de l'identité. */
  protected readonly rubriquesFiche = computed<ComplementFiche[]>(() => {
    const p = this.prospect();
    if (!p) return [];
    const jour = (iso: string) => new Date(iso).toLocaleDateString('fr-FR');
    return [
      {
        titre: 'Origine de la fiche',
        lignes: [
          { libelle: 'Source', valeur: p.sourceAcquisition ? this.sourceLabel(p.sourceAcquisition) : null },
          {
            libelle: 'Premier contact',
            valeur: p.premierContactLe
              ? jour(p.premierContactLe) + (p.premierContactMoyen ? ` · ${this.channelLabel(p.premierContactMoyen)}` : '')
              : null,
          },
          { libelle: 'Fiche créée le', valeur: jour(p.createdAt) },
        ],
      },
    ];
  });
  /** « P-2026-0010 · Vérification foncière » : de quelle fiche il s'agit, sans rouvrir l'identité (le nom est le titre de la page). */
  protected readonly sousTitre = computed(() => {
    const p = this.prospect();
    if (!p) return null;
    const etat = this.clientServices() ? this.parcoursSens().label : this.stageLabel(p.statutPipeline);
    return [p.referenceInterne, etat].filter(Boolean).join(' · ');
  });
  /** Le bouton principal invite à compléter tant qu'il manque des informations. */
  protected readonly libelleEdition = computed(() => {
    const complete = this.completude();
    return complete && complete.pourcentage < 100 ? 'Compléter la fiche' : 'Modifier la fiche';
  });
  protected readonly onglets = computed<OngletFiche[]>(() => {
    const p = this.prospect();
    return [
      { id: 'identite', libelle: 'Identité', icone: 'identite' },
      {
        id: 'dossiers',
        libelle: 'Dossiers et services',
        icone: 'dossiers',
        pastille: p ? p.dossiers.length + (p.missions?.length ?? 0) + (p.chantiers?.length ?? 0) : null,
      },
      { id: 'documents', libelle: 'Documents', icone: 'documents', pastille: p?._count.documents ?? null },
      { id: 'espace-client', libelle: 'Espace client', icone: 'espace' },
      { id: 'suivi', libelle: 'Suivi et historique', icone: 'suivi', pastille: this.overdueCount(), alerte: true },
    ];
  });

  protected allerA(id: string): void {
    this.onglet.set(id);
  }

  protected readonly name = computed(() => (this.prospect() ? prospectName(this.prospect()!) : ''));
  /** Fil du parcours : les sorties n'y figurent pas, elles l'interrompent. */
  protected readonly stages = computed(() => (this.options()?.pipelineStages ?? []).filter((stage) => !EXIT_STAGES.includes(stage)));
  protected readonly stageIndex = computed(() => this.stages().indexOf(this.prospect()?.statutPipeline ?? ''));
  protected readonly isLost = computed(() => EXIT_STAGES.includes(this.prospect()?.statutPipeline ?? ''));
  protected readonly isClosed = computed(() => CLOSED_STAGES.includes(this.prospect()?.statutPipeline ?? ''));

  protected readonly visites = computed(() => this.prospect()?.visites ?? []);
  protected readonly telHref = computed(() => telLink(this.prospect()?.telephone));
  protected readonly whatsappHref = computed(() => (this.prospect()?.whatsapp ? whatsappLink(this.prospect()?.telephone) : null));
  /** État de la relance : sert à colorer le bandeau de suivi. */
  protected readonly relance = computed(() => relanceState(this.prospect()?.prochaineRelanceLe));

  protected readonly pending = computed(() =>
    (this.prospect()?.activites ?? [])
      .filter((activite) => activite.statut === 'a_faire')
      .sort((a, b) => (a.dateEcheance ?? '9999').localeCompare(b.dateEcheance ?? '9999')),
  );
  protected readonly done = computed(() =>
    (this.prospect()?.activites ?? [])
      .filter((activite) => activite.statut !== 'a_faire')
      .sort((a, b) => (b.dateRealisation ?? b.dateEcheance ?? b.createdAt).localeCompare(a.dateRealisation ?? a.dateEcheance ?? a.createdAt)),
  );
  protected readonly overdueCount = computed(() => this.pending().filter((activite) => isOverdue(activite)).length);

  /** Ce qu'il faut faire pour faire avancer ce prospect. */
  protected readonly todo = computed(() => {
    const prospect = this.prospect();
    if (!prospect || this.isLost()) return [];
    const items: { label: string; hint: string }[] = [];
    if (!prospect.telephone && !prospect.email) items.push({ label: 'Renseigner un moyen de contact', hint: 'Impossible de le rappeler sans téléphone ni e-mail.' });
    if (!prospect.commercialResponsable) items.push({ label: 'Affecter un commercial', hint: 'Personne ne suit ce prospect pour l’instant.' });
    if (!prospect.prochaineRelanceLe && !this.isClosed()) items.push({ label: 'Programmer la prochaine relance', hint: 'Règle MTM : aucun prospect actif ne reste sans prochaine action.' });
    if (this.relance() === 'en_retard') items.push({ label: 'Relance en retard', hint: 'La date de relance est dépassée : appelez ou reprogrammez.' });
    if (this.visites().some((visite) => visite.statut === 'effectuee' && !visite.terrainPlait)) items.push({ label: 'Saisir le retour après visite', hint: 'Après chaque visite, notez ce que le client en a pensé.' });
    if (this.overdueCount() > 0) items.push({ label: `Traiter ${this.overdueCount()} action${this.overdueCount() > 1 ? 's' : ''} en retard`, hint: 'Marquez-les réalisées ou reportez-les.' });
    if (!prospect.budgetMax && !prospect.zoneRecherchee && !prospect.besoins) items.push({ label: 'Qualifier le besoin', hint: 'Zone, surface, budget et objectif de l’achat.' });
    return items;
  });

  /** Initiales pour l'avatar : « FS » pour Fatou Sarr. */

  /** Un prospect actif sans prochaine action : le cas que la règle MTM interdit. */
  protected readonly needsRelance = computed(() => {
    const prospect = this.prospect();
    return !!prospect && !this.isClosed() && !this.isLost() && !prospect.prochaineRelanceLe && !prospect.prochaineAction;
  });

  /**
   * Ce qui reste à compléter, hors relance : la relance a sa propre carte, la
   * répéter ici faisait trois alertes pour une seule chose.
   */
  protected readonly complements = computed(() =>
    this.todo().filter((item) => item.label !== 'Programmer la prochaine relance' && item.label !== 'Relance en retard'),
  );

  /** Le geste à mettre en avant : relancer quand il n'y a plus de suite prévue, sinon appeler. */
  protected readonly primary = computed<'relance' | 'appeler' | null>(() => {
    if (this.isClosed() || this.isLost()) return this.telHref() ? 'appeler' : null;
    if (this.canModify && (this.needsRelance() || this.relance() === 'en_retard')) return 'relance';
    return this.telHref() ? 'appeler' : this.canModify ? 'relance' : null;
  });

  /** Dans la barre du parcours, seules l'étape courante et la suivante portent un nom. */
  protected stepState(index: number): 'done' | 'current' | 'next' | 'later' {
    const courant = this.stageIndex();
    if (index < courant) return 'done';
    if (index === courant) return 'current';
    return index === courant + 1 ? 'next' : 'later';
  }


  /** Le menu « Plus » : contacter, suivre, fiche, puis suppression. Chaque action reste soumise aux mêmes droits qu'avant. */
  protected readonly actionsPlus = computed<GroupeMenu[]>(() => {
    const p = this.prospect();
    const modifier = this.canModify;
    return [
      {
        titre: 'Contacter',
        actions: [
          !!this.telHref() &&
            modifier &&
            this.primary() === 'relance' &&
            !this.clientServices() && { libelle: 'Appeler', aide: p?.telephone, icone: LucidePhone, href: this.telHref() },
          !!this.whatsappHref() && {
            libelle: 'WhatsApp',
            aide: 'Ouvrir la conversation',
            icone: LucideMessageCircle,
            href: this.whatsappHref(),
            externe: true,
          },
        ],
      },
      {
        titre: 'Suivi',
        actions: [
          modifier && {
            libelle: 'Ajouter une note',
            aide: 'Garder une trace de l’échange',
            icone: LucideStickyNote,
            action: () => this.planActivity('note'),
          },
          modifier &&
            this.primary() !== 'relance' &&
            !this.isClosed() &&
            !this.clientServices() && {
              libelle: 'Programmer une relance',
              aide: 'Prochaine action et date',
              icone: LucideCalendarClock,
              action: () => this.planRelance(),
            },
          modifier &&
            !this.clientServices() && {
              libelle: 'Changer d’étape',
              aide: 'Faire avancer ou clore le prospect',
              icone: LucideArrowRightLeft,
              action: () => this.changeStage(),
            },
        ],
      },
      {
        titre: 'Fiche',
        actions: [
          modifier && {
            libelle: 'Modifier la fiche',
            aide: 'Coordonnées, projet, identité',
            icone: LucidePencil,
            action: () => this.edit(),
          },
          modifier &&
            this.isSupervisor && {
              libelle: 'Affecter un commercial',
              aide: 'Qui suit ce prospect',
              icone: LucideUserPlus,
              action: () => this.assignCommercial(),
            },
          this.canCreateClient &&
            !p?.clientUser && {
              libelle: 'Ouvrir l’espace client',
              aide: p?.email
                ? 'Invitation envoyée à ' + p.email
                : p?.telephone
                  ? 'Invitation par WhatsApp ou SMS au ' + p.telephone
                  : 'Nécessite un e-mail ou un numéro de téléphone',
              icone: LucideKeyRound,
              desactivee: !p?.email && !p?.telephone,
              action: () => this.openCreateClientAccount(),
            },
          {
            libelle: 'Historique des modifications',
            aide: 'Qui a changé quoi, et quand',
            icone: LucideHistory,
            action: () => this.openHistory(),
          },
        ],
      },
      {
        actions: [
          this.canDelete && {
            libelle: 'Supprimer le prospect',
            aide: 'Irréversible, tracé dans l’audit',
            icone: LucideTrash2,
            danger: true,
            action: () => this.removeProspect(),
          },
        ],
      },
    ];
  });

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id');
    if (!id) {
      this.goBack();
      return;
    }
    this.api.getOptions().subscribe({ next: (options) => this.options.set(options) });
    if (this.isSupervisor) this.api.getCommercials().subscribe({ next: (list) => this.commercials.set(list), error: () => this.commercials.set([]) });
    this.load(id);
  }

  // --- Navigation ---------------------------------------------------------

  protected goBack(): void {
    void this.router.navigate(['/crm/prospects']);
  }

  protected edit(): void {
    const prospect = this.prospect();
    if (prospect) void this.router.navigate(['/crm/prospects', prospect.id, 'modifier']);
  }

  protected openDossier(id: string): void {
    void this.router.navigate(['/ventes', id]);
  }

  // --- Libellés -------------------------------------------------------------

  protected stageLabel(stage: string | null | undefined): string {
    return label(PIPELINE, stage);
  }

  protected stageHelp(stage: string | null | undefined): string {
    return help(PIPELINE, stage);
  }

  protected stagePill(stage: string | null | undefined): string {
    return pillClass(PIPELINE, stage);
  }

  protected typeLabel(type: string): string {
    return label(ACTIVITY_TYPES, type);
  }

  protected typePill(type: string): string {
    return pillClass(ACTIVITY_TYPES, type);
  }

  protected statusLabel(statut: string): string {
    return label(ACTIVITY_STATUS, statut);
  }

  protected statusPill(statut: string): string {
    return pillClass(ACTIVITY_STATUS, statut);
  }

  protected priorityLabel(priorite: string): string {
    return label(PRIORITIES, priorite);
  }

  protected priorityPill(priorite: string): string {
    return pillClass(PRIORITIES, priorite);
  }

  /** « Dakar, Sénégal » — ce qui est renseigné, sans virgule orpheline. */
  protected residence(prospect: ProspectDetailModel): string {
    return [prospect.villeResidence, prospect.paysResidence].filter(Boolean).join(', ') || '—';
  }

  protected pieceLabel(type: string): string {
    return (
      ({ cni_cedeao: 'Carte d’identité CEDEAO', passeport: 'Passeport', permis: 'Permis de conduire' } as Record<string, string>)[
        type
      ] ?? 'Pièce d’identité'
    );
  }

  protected interestLabel(niveau: string | null | undefined): string {
    return label(INTEREST_LEVELS, niveau);
  }

  protected interestPill(niveau: string | null | undefined): string {
    return pillClass(INTEREST_LEVELS, niveau);
  }

  protected sourceLabel(source: string | null | undefined): string {
    return label(SOURCES, source);
  }

  protected channelLabel(moyen: string | null | undefined): string {
    return label(CONTACT_CHANNELS, moyen);
  }

  protected goalLabel(objectif: string | null | undefined): string {
    return label(PURCHASE_GOALS, objectif);
  }

  // --- Mandat de recherche de terrain ---

  protected rechercheStatusLabel(statut: string | null | undefined): string {
    return label(RECHERCHE_STATUS, statut);
  }

  protected rechercheStatusPill(statut: string | null | undefined): string {
    return pillClass(RECHERCHE_STATUS, statut);
  }

  protected delaiLabel(delai: string | null | undefined): string {
    return label(RECHERCHE_DELAIS, delai);
  }

  protected disponibiliteLabel(choix: string | null | undefined): string {
    return label(RECHERCHE_DISPONIBILITES, choix);
  }

  protected financementLabel(choix: string | null | undefined): string {
    return label(RECHERCHE_FINANCEMENTS, choix);
  }

  protected exigenceLabel(choix: string | null | undefined): string {
    return label(RECHERCHE_EXIGENCES, choix);
  }

  protected accesLabel(choix: string | null | undefined): string {
    return label(RECHERCHE_ACCES, choix);
  }

  protected visiteLabel(statut: string): string {
    return label(VISITE_STATUS, statut);
  }

  protected visitePill(statut: string): string {
    return pillClass(VISITE_STATUS, statut);
  }

  protected feedbackLabel(avis: string | null): string {
    return label(VISITE_FEEDBACK, avis);
  }

  protected feedbackPill(avis: string | null): string {
    return pillClass(VISITE_FEEDBACK, avis);
  }

  protected priceLabel(avis: string | null): string {
    return label(PRICE_FEEDBACK, avis);
  }

  protected objectionLabel(objection: string | null): string {
    return label(OBJECTIONS, objection);
  }

  protected cancelLabel(motif: string | null): string {
    return label(VISITE_CANCEL_REASONS, motif);
  }

  protected relanceLabel(): string {
    const prospect = this.prospect();
    if (!prospect?.prochaineRelanceLe) return 'Aucune relance programmée';
    return dueLabel(prospect.prochaineRelanceLe);
  }

  protected due(activite: ActiviteCrmItem): string {
    return dueLabel(activite.dateEcheance);
  }

  protected overdue(activite: ActiviteCrmItem): boolean {
    return isOverdue(activite);
  }

  // --- Actions --------------------------------------------------------------

  protected changeStage(): void {
    const prospect = this.prospect();
    const options = this.options();
    if (!prospect || !options) return;
    StatusChoiceDialog.open(this.dialog, {
      title: 'Changer d’étape',
      intro:
        'L’étape indique où en est la relation commerciale. Une sortie (refusé, projet abandonné, injoignable) demande un motif, conservé dans l’historique.',
      subject: `Prospect ${this.name()}`,
      current: prospect.statutPipeline,
      choices: statusChoices(PIPELINE, options.pipelineStages),
      justification: false,
    }).subscribe((result) => {
      if (!result) return;
      if (EXIT_STAGES.includes(result.value)) {
        TextPromptDialog.ask(this.dialog, {
          title: `Pourquoi « ${this.stageLabel(result.value)} » ?`,
          description: 'Un prospect qui sort du parcours demande un motif. Il est conservé dans l’historique.',
          label: 'Motif',
          placeholder: 'Ex. Budget insuffisant, a acheté ailleurs, ne répond plus',
          confirmLabel: 'Enregistrer',
        }).subscribe((motif) => {
          if (motif) this.run(this.api.transitionPipeline(prospect.id, result.value, motif), `Prospect : ${this.stageLabel(result.value)}`);
        });
        return;
      }
      // Règle MTM : un prospect qui reste actif doit avoir une suite prévue.
      if (prospect.prochaineRelanceLe || result.value === 'vente') {
        this.run(this.api.transitionPipeline(prospect.id, result.value, undefined, undefined), `Étape : ${this.stageLabel(result.value)}`);
        return;
      }
      NextActionDialog.ask(this.dialog, { subject: this.name(), action: prospect.prochaineAction }).subscribe((suivi) => {
        if (suivi) this.run(this.api.transitionPipeline(prospect.id, result.value, undefined, suivi), `Étape : ${this.stageLabel(result.value)}`);
      });
    });
  }

  /** Reprogrammer la relance sans changer d'étape. */
  protected planRelance(): void {
    const prospect = this.prospect();
    if (!prospect) return;
    NextActionDialog.ask(this.dialog, { subject: this.name(), action: prospect.prochaineAction }).subscribe((suivi) => {
      if (suivi) this.run(this.api.update(prospect.id, suivi), 'Relance programmée');
    });
  }

  protected proposeTerrain(): void {
    const prospect = this.prospect();
    if (!prospect) return;
    VisiteDialog.open(this.dialog, { prospectName: this.name(), commercials: this.commercials() }).subscribe((payload) => {
      if (payload) this.run(this.api.addVisite(prospect.id, payload), 'Bien proposé au client');
    });
  }

  protected editVisite(visite: VisiteProspectItem): void {
    const prospect = this.prospect();
    if (!prospect) return;
    VisiteDialog.open(this.dialog, { prospectName: this.name(), visite, commercials: this.commercials() }).subscribe((payload) => {
      if (payload) this.run(this.api.updateVisite(prospect.id, visite.id, payload), 'Visite mise à jour');
    });
  }

  /** Fiche du terrain proposé : photos, documents et caractéristiques à montrer au client. */
  protected openTerrain(terrainId: string): void {
    void this.router.navigate(['/terrains', terrainId]);
  }

  protected removeVisite(visite: VisiteProspectItem): void {
    const prospect = this.prospect();
    if (!prospect) return;
    this.confirmer.ask(`Retirer la proposition « ${visite.terrain.referenceInterne} · ${visite.terrain.nom} » ?`).subscribe((confirme) => {
      if (!confirme) return;
      this.run(this.api.removeVisite(prospect.id, visite.id), 'Proposition retirée');
    });
  }

  protected assignCommercial(): void {
    const prospect = this.prospect();
    if (!prospect || !this.commercials().length) return;
    StatusChoiceDialog.open(this.dialog, {
      title: 'Affecter un commercial',
      intro: 'Le commercial responsable voit ce prospect dans sa liste et reçoit ses rappels.',
      subject: `Prospect ${this.name()}`,
      current: prospect.commercialResponsable?.id ?? '',
      choices: this.commercials().map((commercial) => ({ value: commercial.id, label: `${commercial.firstName} ${commercial.lastName}`, help: '', tone: 'primary' as const })),
      confirmLabel: 'Affecter',
    }).subscribe((result) => {
      if (result) this.run(this.api.assignCommercial(prospect.id, result.value), 'Commercial affecté');
    });
  }

  protected planActivity(type?: string): void {
    const prospect = this.prospect();
    if (!prospect) return;
    ActiviteDialog.open(this.dialog, { prospectName: this.name(), type }).subscribe((payload) => {
      if (payload) this.run(this.api.addActivite(prospect.id, payload), 'Action planifiée');
    });
  }

  protected editActivity(activite: ActiviteCrmItem): void {
    const prospect = this.prospect();
    if (!prospect) return;
    ActiviteDialog.open(this.dialog, { prospectName: this.name(), activite }).subscribe((payload) => {
      if (payload) this.run(this.api.updateActivite(prospect.id, activite.id, payload), 'Action mise à jour');
    });
  }

  protected completeActivity(activite: ActiviteCrmItem): void {
    const prospect = this.prospect();
    if (!prospect) return;
    this.run(this.api.updateActivite(prospect.id, activite.id, { statut: 'realise' }), 'Action marquée réalisée');
  }

  protected removeActivity(activite: ActiviteCrmItem): void {
    const prospect = this.prospect();
    if (!prospect) return;
    this.confirmer.ask(`Supprimer l’action « ${activite.titre} » ?`).subscribe((confirme) => {
      if (!confirme) return;
      this.run(this.api.removeActivite(prospect.id, activite.id), 'Action supprimée');
    });
  }

  /**
   * Ouvre le formulaire de mission avec ce client déjà sélectionné : le
   * collaborateur n'a plus qu'à décrire ce qu'il faut vérifier.
   */
  protected demanderVerification(): void {
    const prospect = this.prospect();
    if (!prospect) return;
    void this.router.navigate(['/demarches/missions/nouvelle'], {
      queryParams: { prospectId: prospect.id },
    });
  }

  protected openCreateSalesDossier(): void {
    const prospect = this.prospect();
    if (!prospect || !this.canCreateSale) return;
    this.dialog
      .open(SalesDossierDialog, { width: '560px', maxWidth: 'calc(100vw - 32px)', data: { prospectId: prospect.id, prospectName: this.name(), budgetMax: prospect.budgetMax } })
      .afterClosed()
      .subscribe((created: { id: string } | undefined) => {
        if (!created) return;
        // « Ouvrir le dossier » : on arrive directement sur le dossier créé,
        // où se font la réservation et les paiements.
        this.notify.success('Dossier de vente ouvert : réservez le bien puis enregistrez les paiements ici');
        void this.router.navigate(['/ventes', created.id]);
      });
  }

  protected openCreateClientAccount(): void {
    const prospect = this.prospect();
    if ((!prospect?.email && !prospect?.telephone) || !this.canCreateClient) return;
    ClientAccountDialog.open(this.dialog, {
      email: prospect.email,
      telephone: prospect.telephone,
      name: this.name(),
      scopeDescription: 'suivre ses dossiers, paiements et documents',
      create: (password) => this.ventesApi.createClientAccount(prospect.id, password),
    }).subscribe((cree) => {
      // L'accès vient d'être ouvert : la fiche montre aussitôt « Espace client actif ».
      if (cree) this.load(prospect.id);
    });
  }

  /** Sans e-mail ni téléphone, pas d'accès possible : on amène l'utilisateur droit aux champs à compléter. */
  protected ajouterEmail(): void {
    this.edit();
  }

  /** Le client de services veut aussi acheter : il entre dans le pipeline de vente. */
  protected devientAcheteur(): void {
    const prospect = this.prospect();
    if (prospect) this.run(this.api.update(prospect.id, { parcours: 'acheteur' }), 'Le client suit maintenant le pipeline de vente');
  }

  /** « Vérification foncière » : la nature de la mission en clair, comme dans la liste des missions. */
  protected natureMission(type: string): string {
    return libelleMission(TYPES_VERIFICATION, type);
  }

  protected etapeMission(statut: string): string {
    return libelleMission(MISSION_ETAPES, statut);
  }

  protected classeEtapeMission(statut: string): string {
    return classeMission(MISSION_ETAPES, statut);
  }

  protected statutChantier(statut: string): string {
    return libelleChantier(STATUTS_CHANTIER, statut);
  }

  protected classeChantier(statut: string): string {
    return classeStatutChantier(STATUTS_CHANTIER, statut);
  }

  protected ouvrirMission(id: string): void {
    void this.router.navigate(['/demarches/missions', id]);
  }

  protected ouvrirChantier(id: string): void {
    void this.router.navigate(['/construction/chantiers', id]);
  }

  protected uploadDocument(event: Event): void {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    const prospect = this.prospect();
    input.value = '';
    if (!files.length || !prospect) return;
    this.busy.set(true);
    let remaining = files.length;
    const done = () => {
      remaining -= 1;
      if (remaining > 0) return;
      this.notify.success(files.length > 1 ? `${files.length} documents ajoutés` : 'Document ajouté');
      this.load(prospect.id);
    };
    for (const file of files) {
      this.api.addDocument(prospect.id, file, 'justificatif', file.name.replace(/\.[^.]+$/, '')).subscribe({
        next: done,
        error: (error: unknown) => {
          this.notify.error(error, `Impossible d’ajouter ${file.name}`);
          done();
        },
      });
    }
  }

  protected removeDocument(documentId: string): void {
    const prospect = this.prospect();
    if (!prospect) return;
    this.confirmer.ask('Supprimer ce document ?').subscribe((confirme) => {
      if (!confirme) return;
      this.run(this.api.removeDocument(prospect.id, documentId), 'Document supprimé');
    });
  }

  protected removeProspect(): void {
    const prospect = this.prospect();
    if (!prospect) return;
    this.confirmer.ask(`Supprimer définitivement ${this.name()} ? Cette action est tracée.`).subscribe((confirme) => {
      if (!confirme) return;
      this.busy.set(true);
      this.api.remove(prospect.id).subscribe({
        next: () => {
          this.notify.success('Prospect supprimé');
          this.goBack();
        },
        error: (error: unknown) => {
          this.busy.set(false);
          this.notify.error(error, 'Impossible de supprimer ce prospect');
        },
      });
    });
  }

  protected openHistory(): void {
    const prospect = this.prospect();
    if (!prospect) return;
    HistoryDialog.open(this.dialog, {
      subject: `Prospect ${this.name()}`,
      load: () => this.api.getHistory(prospect.id),
      actionLabels: ACTION_LABELS,
      fieldLabels: FIELD_LABELS,
      moneyFields: ['budgetMin', 'budgetMax'],
    });
  }

  // --- Interne --------------------------------------------------------------

  private run(request$: { subscribe: (observer: { next: () => void; error: (error: unknown) => void }) => unknown }, successMessage: string): void {
    const prospect = this.prospect();
    if (!prospect) return;
    this.busy.set(true);
    request$.subscribe({
      next: () => {
        this.notify.success(successMessage);
        this.load(prospect.id);
      },
      error: (error: unknown) => {
        this.busy.set(false);
        this.notify.error(error, 'L’opération a échoué');
      },
    });
  }

  private load(id: string): void {
    this.api.findOne(id).subscribe({
      next: (prospect) => {
        this.prospect.set(prospect);
        this.centrerEtapeCourante();
        this.loading.set(false);
        this.busy.set(false);
      },
      error: (error: unknown) => {
        this.loading.set(false);
        this.busy.set(false);
        this.notify.error(error, 'Prospect introuvable');
        this.goBack();
      },
    });
  }

  /**
   * Sur téléphone, la frise des étapes défile : on place l'étape en cours au
   * milieu pour que le commercial voie tout de suite où en est le prospect.
   */
  private centrerEtapeCourante(): void {
    setTimeout(() => {
      const etape = document.querySelector<HTMLElement>('.pipeline__step.is-current');
      const frise = etape?.parentElement;
      if (etape && frise) frise.scrollTo({ left: etape.offsetLeft - (frise.clientWidth - etape.clientWidth) / 2 });
      // Le temps que la fiche soit affichée : elle n'existe pas encore au retour de l'API.
    }, 150);
  }
}
