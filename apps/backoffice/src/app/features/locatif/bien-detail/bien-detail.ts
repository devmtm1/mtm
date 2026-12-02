import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatMenuModule } from '@angular/material/menu';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatTooltipModule } from '@angular/material/tooltip';
import {
  LucideTrash2,
  LucideCircleX,
  LucideArrowRightLeft,
  LucideLock,
  LucideCalendarClock,
  LucideClipboardList,
  LucideClipboardCheck,
  LucideFileX,
  LucideWallet,
  LucideArrowLeft,
  LucideBanknote,
  LucideBellRing,
  LucideCheck,
  LucideChevronDown,
  LucideFileText,
  LucidePlus,
  LucideBuilding2,
  LucideChartPie,
  LucideCoins,
  LucideMapPin,
  LucideReceipt,
  LucideShieldCheck,
  LucideTriangleAlert,
  LucideUpload,
  LucideX,
} from '@lucide/angular';
import { MenuActions, type GroupeMenu } from '../../../shared/components/menu-actions/menu-actions';
import { forkJoin, of } from 'rxjs';
import type { Observable } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';
import { LocatifApiService } from '../../../core/services/api/locatif-api.service';
import { SejoursApiService } from '../../../core/services/api/sejours-api.service';
import type { SejourListItem } from '../../../core/models/sejour.model';
import type {
  BailDetail,
  BienDetail,
  CautionBail,
  DocumentLocatif,
  EcheanceLoyer,
  IncidentLocatif,
  Locataire,
  LocatifOptions,
  LocatifPersonne,
  PaiementLoyer,
  RelanceLoyer,
  SoldeBail,
} from '../../../core/models/locatif.model';
import { SessionService } from '../../../core/services/session.service';
import { NotificationService } from '../../../shared/services/notification.service';
import { JustificationDialog } from '../../../shared/dialogs/justification-dialog';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';
import {
  BAIL_STATUTS,
  BAIL_STATUTS_TERMINES,
  BIEN_STATUTS,
  CAUTION_STATUTS,
  ECHEANCE_STATUTS,
  MODELES_RELANCE,
  MODES_PAIEMENT,
  NATURES_SIGNALEMENT,
  SITUATIONS_PAIEMENT,
  STATUTS_INCIDENT,
  STATUTS_PAIEMENT,
  STATUTS_RELANCE,
  TYPES_BIEN,
  TYPES_DOCUMENT,
  TYPES_MOUVEMENT_CAUTION,
  TYPES_PAIEMENT,
  estARelancer,
  label,
  nomPropre,
  pillClass,
  simpleLabel,
  typeSignalementLabel,
} from '../locatif-status';
import { BienAnnonceCard } from '../bien-annonce/bien-annonce';
import { SejourDialog } from '../sejours/sejour-dialog';
import { EtatDesLieuxDialog } from '../sejours/sejour-dialogs';
import { DemandeResiliationDialog } from '../resiliations/resiliation-dialogs';
import {
  STATUTS_REGLEMENT,
  STATUTS_SEJOUR,
  formatJour,
  nomVoyageur,
  periodeSejour,
} from '../sejours/sejour-status';
import { BailDialog } from './bail-dialog';
import { CautionDialog } from './caution-dialog';
import { ChangementLocataireDialog } from './changement-locataire-dialog';
import { PaiementDialog } from './paiement-dialog';
import { PreavisDialog } from './preavis-dialog';
import { RefusDocumentDialog } from './refus-document-dialog';
import { SignalementDialog } from './signalement-dialog';
import { SortieDialog } from './sortie-dialog';
import { ConfirmService } from '../../../shared/dialogs/confirm-dialog';
import { ConsultationsBien } from '../../../shared/components/consultations-bien/consultations-bien';
import { Pagination } from '../../../shared/components/pagination/pagination';
import { pageDe } from '../../../core/utils/pagination';
import { FicheOnglets, type OngletFiche } from '../../../shared/components/fiche-client/fiche-onglets';
import { LirePieceDirective } from '../../../shared/directives/lire-piece.directive';

/**
 * Fiche d'un bien locatif : ses informations, le bail en cours (ou son
 * historique complet), les échéances, les versements et leur validation, la
 * caution et son historique, les signalements, les relances et les documents
 * (J2.1, section 15 du cahier des charges).
 */
@Component({
  selector: 'app-bien-detail',
  imports: [
    LirePieceDirective,
    Pagination,
    MenuActions,
    FicheOnglets,
    RouterLink,
    BienAnnonceCard,
    ConsultationsBien,
    DatePipe,
    MoneyPipe,
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatMenuModule,
    MatSelectModule,
    MatTooltipModule,
    LucideArrowLeft,
    LucideBanknote,
    LucideBellRing,
    LucideCheck,
    LucideChevronDown,
    LucideFileText,
    LucidePlus,
    LucideBuilding2,
    LucideChartPie,
    LucideCoins,
    LucideMapPin,
    LucideReceipt,
    LucideShieldCheck,
    LucideTriangleAlert,
    LucideUpload,
    LucideX,
  ],
  templateUrl: './bien-detail.html',
  styleUrl: './bien-detail.scss',
})
export class BienDetailPage implements OnInit {
  private readonly confirmer = inject(ConfirmService);
  private readonly api = inject(LocatifApiService);
  private readonly sejoursApi = inject(SejoursApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);
  private readonly notify = inject(NotificationService);
  private readonly formBuilder = inject(FormBuilder);
  private readonly sessionService = inject(SessionService);

  protected readonly bien = signal<BienDetail | null>(null);
  protected readonly bauxHistorique = signal<BailDetail[]>([]);
  protected readonly bailActuel = signal<BailDetail | null>(null);
  /** Bien en courte durée : on y réserve des séjours au lieu d'y signer un bail. */
  protected readonly courte = computed(() => this.bien()?.modeLocation === 'courte_duree');
  /** La photo de couverture n'a pas pu être chargée : on ne laisse pas un cadre vide. */
  protected readonly photoIndisponible = signal(false);

  /** Photo de couverture : la première photo de l'annonce, s'il y en a une. */
  protected readonly couverture = computed(
    () => this.bien()?.medias?.find((media) => media.type === 'photo')?.secureUrl ?? null,
  );

  /** Part des loyers appelés qui est encaissée, de 0 à 100 ; sert à l'anneau de la carte « Encaissé ». */
  protected readonly tauxEncaisse = computed(() => {
    const solde = this.solde();
    if (!solde || solde.loyersDus <= 0) return null;
    return Math.max(0, Math.min(100, Math.round((solde.loyersEncaisses / solde.loyersDus) * 100)));
  });

  /** La première échéance à encaisser (la plus ancienne non soldée) porte le bouton principal ; les suivantes restent discrètes. */
  protected readonly echeanceAEncaisser = computed(
    () =>
      this.echeancesAffichees().find(
        (echeance) => echeance.statut !== 'payee' && echeance.statut !== 'annulee',
      )?.id ?? null,
  );

  /** Onglet choisi ; vide tant que la personne n'en a pas choisi, l'onglet par défaut dépend alors du bien. */
  protected readonly onglet = signal('');
  protected readonly ongletsDisponibles = computed<OngletFiche[]>(() => {
    const incidents = (this.bailActuel()?.incidents ?? []).length;
    if (this.courte()) {
      return [
        { id: 'sejours', libelle: 'Séjours', icone: 'baux' },
        { id: 'annonce', libelle: 'Annonce et photos', icone: 'photos' },
        { id: 'infos', libelle: 'Informations', icone: 'identite' },
      ];
    }
    return [
      { id: 'loyers', libelle: 'Loyers', icone: 'agenda' },
      ...(this.bailActuel()
        ? [
            { id: 'bail', libelle: 'Bail et pièces', icone: 'baux' as const },
            { id: 'incidents', libelle: 'Incidents', icone: 'alerte' as const, pastille: incidents || null },
          ]
        : []),
      { id: 'annonce', libelle: 'Annonce et photos', icone: 'photos' },
      { id: 'infos', libelle: 'Informations et historique', icone: 'horloge' },
    ];
  });
  protected readonly onglets = this.ongletsDisponibles;
  protected readonly ongletActif = computed(() => {
    const demande = this.onglet();
    return this.ongletsDisponibles().some((onglet) => onglet.id === demande)
      ? demande
      : this.courte()
        ? 'sejours'
        : 'loyers';
  });
  protected readonly sejours = signal<SejourListItem[]>([]);
  protected readonly statutsSejour = STATUTS_SEJOUR;
  protected readonly reglementsSejour = STATUTS_REGLEMENT;
  protected readonly jourSejour = formatJour;
  protected readonly periodeSejour = periodeSejour;
  protected readonly voyageurSejour = nomVoyageur;
  protected readonly locataires = signal<Locataire[]>([]);
  protected readonly collaborateurs = signal<LocatifPersonne[]>([]);
  protected readonly options = signal<Partial<LocatifOptions>>({});
  protected readonly documents = signal<DocumentLocatif[]>([]);
  protected readonly paiements = signal<PaiementLoyer[]>([]);
  protected readonly caution = signal<CautionBail | null>(null);
  protected readonly solde = signal<SoldeBail | null>(null);
  protected readonly relances = signal<RelanceLoyer[]>([]);
  protected readonly loading = signal(true);
  protected readonly saving = signal(false);

  protected readonly canModify = computed(() => this.sessionService.hasPermission('locatif:modifier'));
  protected readonly canValidate = computed(() => this.sessionService.hasPermission('locatif:valider'));
  protected readonly canPublish = computed(() => this.sessionService.hasPermission('locatif:publier'));
  protected readonly canDelete = computed(() => this.sessionService.hasPermission('locatif:supprimer'));
  protected readonly canPay = computed(() => this.sessionService.hasPermission('locatif:payer'));

  protected readonly bauxTermines = computed(() =>
    this.bauxHistorique().filter((b) => BAIL_STATUTS_TERMINES.includes(b.statut)),
  );

  /** Versements en attente du contrôle : ce que le comptable doit trancher. */
  protected readonly paiementsAValider = computed(() =>
    this.paiements().filter((paiement) => paiement.statut === 'en_attente'),
  );

  // --- Ce qu'on montre d'emblée, et ce qu'on déplie ---------------------
  // Un bail de deux ans compte vingt-quatre échéances et autant de
  // versements : tout afficher noie ce qui appelle une action.

  protected readonly echeancesToutes = signal(false);
  protected readonly pageEcheances = signal(1);
  protected readonly tailleEcheances = 12;

  protected readonly paiementsTous = signal(false);
  protected readonly piecesToutes = signal(false);
  protected readonly cautionDepliee = signal(false);

  /** Par défaut : ce qui reste dû, plus les trois derniers mois pour le contexte. */
  protected readonly echeancesAffichees = computed(() => {
    const echeances = this.bailActuel()?.echeances ?? [];
    if (this.echeancesToutes()) return echeances;
    const seuil = new Date();
    seuil.setMonth(seuil.getMonth() - 3);
    return echeances.filter(
      (echeance) =>
        (echeance.statut !== 'payee' && echeance.statut !== 'annulee') ||
        new Date(echeance.periode) >= seuil,
    );
  });

  /** Les échéances de la page affichée : un bail de plusieurs années en compte des dizaines, on ne les déroule pas toutes d'un coup. */
  protected readonly echeancesPage = computed(() =>
    pageDe(this.echeancesAffichees(), this.pageEcheances(), this.tailleEcheances),
  );

  protected basculerHistorique(): void {
    this.echeancesToutes.update((valeur) => !valeur);
    this.pageEcheances.set(1);
  }

  /** « 25 mois de retard » : de quoi mesurer d'un regard l'ancienneté d'un impayé, que la seule pastille ne dit pas. */
  protected retardDe(echeance: { statut: string; dateEcheance: string }): string | null {
    if (!['impayee', 'en_retard', 'partielle'].includes(echeance.statut)) return null;
    const jours = Math.floor((Date.now() - new Date(echeance.dateEcheance).getTime()) / 86_400_000);
    if (jours <= 0) return null;
    if (jours < 60) return `${jours} j de retard`;
    return `${Math.floor(jours / 30.4)} mois de retard`;
  }

  protected readonly echeancesMasquees = computed(
    () => (this.bailActuel()?.echeances.length ?? 0) - this.echeancesAffichees().length,
  );

  /** Les versements à valider restent visibles quoi qu'il arrive. */
  protected readonly paiementsAffiches = computed(() => {
    const paiements = this.paiements();
    if (this.paiementsTous()) return paiements;
    const enAttente = paiements.filter((paiement) => paiement.statut === 'en_attente');
    const autres = paiements
      .filter((paiement) => paiement.statut !== 'en_attente')
      .slice(0, Math.max(0, 5 - enAttente.length));
    return [...enAttente, ...autres];
  });

  protected readonly paiementsMasques = computed(
    () => this.paiements().length - this.paiementsAffiches().length,
  );

  protected readonly piecesAffichees = computed(() =>
    this.piecesToutes() ? this.documents() : this.documents().slice(0, 3),
  );

  protected readonly piecesMasquees = computed(
    () => this.documents().length - this.piecesAffichees().length,
  );

  protected readonly relancesAEnvoyer = computed(() =>
    this.relances().filter((relance) => relance.statut === 'a_envoyer'),
  );

  protected readonly incidents = computed(() =>
    (this.bailActuel()?.incidents ?? []).filter((item) => item.nature !== 'demande'),
  );

  protected readonly demandes = computed(() =>
    (this.bailActuel()?.incidents ?? []).filter((item) => item.nature === 'demande'),
  );

  protected readonly form = this.formBuilder.nonNullable.group({
    type: [''],
    adresse: [''],
    commune: [''],
    region: [''],
    superficie: [null as number | null],
    tauxGestion: [null as number | null],
    notes: [''],
    responsableId: [''],
  });


  /** Le menu « Plus » : gestion du bail, suivi du locataire, fin de location, propriétaire, puis suppression du bien. */
  protected readonly actionsPlus = computed<GroupeMenu[]>(() => {
    const bail = this.bailActuel();
    const actif = bail?.statut === 'actif';
    return [
      ...(bail
        ? [
            {
              titre: 'Gestion du bail',
              actions: [
                { libelle: 'Mouvement de caution', aide: 'Versement, retenue justifiée, restitution', icone: LucideWallet, action: () => this.enregistrerMouvementCaution() },
                { libelle: 'Incident ou demande', aide: 'Constat de visite, demande reçue du locataire', icone: LucideTriangleAlert, action: () => this.creerSignalement() },
                actif && { libelle: 'Demande de résiliation', aide: 'Reçue par téléphone, WhatsApp ou courrier', icone: LucideFileX, action: () => this.enregistrerResiliation() },
              ],
            },
            {
              titre: 'Suivi locataire',
              actions: [
                { libelle: 'État des lieux d’entrée', aide: 'Pièce par pièce, compteurs et clés', icone: LucideClipboardCheck, action: () => this.etatDesLieuxBail('entree') },
                { libelle: 'État des lieux de sortie', aide: 'Comparé à l’entrée pour justifier une retenue', icone: LucideClipboardList, action: () => this.etatDesLieuxBail('sortie') },
                actif && { libelle: 'Préavis de départ', aide: 'Le locataire annonce son départ', icone: LucideCalendarClock, action: () => this.donnerPreavis() },
              ],
            },
            {
              titre: 'Fin de location',
              actions: [
                { libelle: 'Clôture (sortie)', aide: 'État des lieux, régularisation calculée, caution', icone: LucideLock, action: () => this.cloturerBail() },
                { libelle: 'Changer de locataire', aide: 'Clôt ce bail et ouvre le suivant', icone: LucideArrowRightLeft, action: () => this.changerLocataire() },
                actif && { libelle: 'Résilier sans préavis', aide: 'Départ constaté, motif obligatoire', icone: LucideCircleX, danger: true, action: () => this.resilierSansPreavis() },
              ],
            },
            {
              titre: 'Propriétaire',
              actions: [
                this.canPublish() && { libelle: 'Relevé de gestion', aide: 'Publié dans l’espace du propriétaire', icone: LucideFileText, action: () => this.genererReleve() },
              ],
            },
          ]
        : []),
      {
        actions: [
          this.canDelete() && { libelle: 'Supprimer le bien', aide: 'Impossible dès qu’un bail existe', icone: LucideTrash2, danger: true, action: () => this.supprimerBien() },
        ],
      },
    ];
  });

  ngOnInit(): void {
    this.api.getOptions().subscribe({ next: (o) => this.options.set(o), error: () => this.options.set({}) });
    this.api.getCollaborateurs().subscribe({
      next: (liste) => this.collaborateurs.set(liste),
      error: () => this.collaborateurs.set([]),
    });
    this.api.findLocataires().subscribe({
      next: (liste) => this.locataires.set(liste),
      error: () => this.locataires.set([]),
    });
    this.charger();
  }

  protected retour(): void {
    void this.router.navigate(['/locatif/biens']);
  }

  // --- Libellés ---

  protected typeLabel(v: string): string {
    return simpleLabel(TYPES_BIEN, v);
  }
  /** « · Dakar, Dakar » ou rien : évite un séparateur orphelin dans l'en-tête. */
  protected localisation(bien: BienDetail): string {
    const lieu = [bien.commune, bien.region].filter((part) => !!part).join(', ');
    return lieu ? ` · ${lieu}` : '';
  }
  protected bienStatutLabel(v: string): string {
    return label(BIEN_STATUTS, v);
  }
  protected bienStatutPill(v: string): string {
    return pillClass(BIEN_STATUTS, v);
  }
  protected bailStatutLabel(v: string): string {
    return label(BAIL_STATUTS, v);
  }
  protected bailStatutPill(v: string): string {
    return pillClass(BAIL_STATUTS, v);
  }
  protected situationLabel(v: string): string {
    return label(SITUATIONS_PAIEMENT, v);
  }
  protected situationPill(v: string): string {
    return pillClass(SITUATIONS_PAIEMENT, v);
  }
  protected situationHelp(v: string): string {
    return SITUATIONS_PAIEMENT[v]?.help ?? '';
  }
  protected echeanceLabel(v: string): string {
    return label(ECHEANCE_STATUTS, v);
  }
  protected echeancePill(v: string): string {
    return pillClass(ECHEANCE_STATUTS, v);
  }
  protected cautionLabel(v: string): string {
    return label(CAUTION_STATUTS, v);
  }
  protected cautionPill(v: string): string {
    return pillClass(CAUTION_STATUTS, v);
  }
  protected mouvementLabel(v: string): string {
    return simpleLabel(TYPES_MOUVEMENT_CAUTION, v);
  }
  protected paiementTypeLabel(v: string): string {
    return simpleLabel(TYPES_PAIEMENT, v);
  }
  protected paiementStatutLabel(v: string): string {
    return label(STATUTS_PAIEMENT, v);
  }
  protected paiementStatutPill(v: string): string {
    return pillClass(STATUTS_PAIEMENT, v);
  }
  protected modeLabel(v: string): string {
    return simpleLabel(MODES_PAIEMENT, v);
  }
  protected natureLabel(v: string): string {
    return simpleLabel(NATURES_SIGNALEMENT, v);
  }
  protected signalementTypeLabel(incident: IncidentLocatif): string {
    return typeSignalementLabel(incident.nature, incident.type);
  }
  protected incidentStatutLabel(v: string): string {
    return label(STATUTS_INCIDENT, v);
  }
  protected incidentStatutPill(v: string): string {
    return pillClass(STATUTS_INCIDENT, v);
  }
  protected relanceModeleLabel(v: string): string {
    return simpleLabel(MODELES_RELANCE, v);
  }
  protected relanceStatutLabel(v: string): string {
    return label(STATUTS_RELANCE, v);
  }
  protected relanceStatutPill(v: string): string {
    return pillClass(STATUTS_RELANCE, v);
  }
  protected documentLabel(v: string): string {
    return simpleLabel(TYPES_DOCUMENT, v);
  }
  protected personne(v: { firstName: string | null; lastName: string | null } | null): string {
    return nomPropre(v);
  }
  protected relance(v: string): boolean {
    return estARelancer(v);
  }

  // --- Bien ---

  protected enregistrerBien(): void {
    const bien = this.bien();
    if (!bien) return;
    const valeur = this.form.getRawValue();
    const texte = (item: string) => (item.trim() ? item.trim() : undefined);
    this.executer(
      this.api.updateBien(bien.id, {
        type: valeur.type || undefined,
        adresse: texte(valeur.adresse),
        commune: texte(valeur.commune),
        region: texte(valeur.region),
        superficie: valeur.superficie ?? undefined,
        tauxGestion: valeur.tauxGestion,
        notes: texte(valeur.notes),
        responsableId: valeur.responsableId || undefined,
      }),
      'Bien mis à jour',
    );
  }

  protected supprimerBien(): void {
    const bien = this.bien();
    if (!bien) return;
    this.confirmer.ask(`Supprimer définitivement le bien ${bien.referenceInterne} ?`).subscribe((confirme) => {
      if (!confirme) return;
      this.api.removeBien(bien.id).subscribe({
        next: () => {
          this.notify.success('Bien supprimé');
          this.retour();
        },
        error: (error: unknown) => this.notify.error(error, 'Suppression impossible'),
      });
    });
  }

  /** Relevé de gestion publié au propriétaire (backlog J2.1). */
  protected genererReleve(): void {
    const bien = this.bien();
    if (!bien) return;
    this.executer(
      this.api.genererReleve(bien.id),
      'Relevé de gestion publié dans l’espace propriétaire',
    );
  }

  // --- Bail ---

  protected creerBail(): void {
    const bien = this.bien();
    if (!bien) return;
    BailDialog.open(this.dialog, {
      locataires: this.locataires(),
      bien: { loyerMensuel: bien.loyerMensuel, charges: bien.charges, moisCaution: bien.moisCaution },
    }).subscribe((resultat) => {
      if (!resultat) return;
      const { payload, pieces } = resultat;
      const depots: [string, File | undefined][] = [
        ['contrat', pieces.contrat],
        ['etat_lieux_entree', pieces.etatLieuxEntree],
      ];
      const aDeposer = depots.filter((depot): depot is [string, File] => depot[1] !== undefined);
      // Le bail d'abord (il donne son identifiant aux pièces) ; un dépôt qui
      // échoue ne défait pas le bail, il est signalé et se refait depuis la fiche.
      const creation = this.api.createBail(bien.id, payload).pipe(
        switchMap((bail) =>
          aDeposer.length === 0
            ? of(bail)
            : forkJoin(
                aDeposer.map(([type, fichier]) =>
                  this.api.addDocument(bail.id, type, fichier).pipe(
                    catchError((error: unknown) => {
                      this.notify.error(error, `Envoi de « ${fichier.name} » impossible : ajoutez-le depuis le bail`);
                      return of(null);
                    }),
                  ),
                ),
              ).pipe(map(() => bail)),
        ),
      );
      this.executer(creation, 'Bail créé');
    });
  }

  // --- Séjours (courte durée) ---

  protected nouveauSejour(): void {
    const bien = this.bien();
    if (!bien) return;
    SejourDialog.open(this.dialog, { bienLocatifId: bien.id }).subscribe((sejour) => {
      if (!sejour) return;
      this.notify.success(`Séjour ${sejour.referenceInterne} enregistré`);
      void this.router.navigate(['/locatif/sejours', sejour.id]);
    });
  }

  protected ouvrirSejour(id: string): void {
    void this.router.navigate(['/locatif/sejours', id]);
  }

  private chargerSejours(bienId: string): void {
    this.sejoursApi.findAll({ bienLocatifId: bienId, pageSize: 50 }).subscribe({
      next: (page) => this.sejours.set(page.items),
      error: () => this.sejours.set([]),
    });
  }

  // --- Résiliation et états des lieux du bail ---

  /** Demande reçue par téléphone, WhatsApp ou courrier : MTM la consigne pour la traiter. */
  protected enregistrerResiliation(): void {
    const bail = this.bailActuel();
    if (!bail) return;
    DemandeResiliationDialog.open(this.dialog, {
      bailId: bail.id,
      libelle: `${this.personne(bail.locataire)} — bail ${bail.referenceInterne}`,
    }).subscribe((demande) => {
      if (demande) this.notify.success('Demande enregistrée : elle est dans « Résiliations »');
    });
  }

  protected etatDesLieuxBail(type: 'entree' | 'sortie'): void {
    const bail = this.bailActuel();
    if (!bail) return;
    this.sejoursApi.getEtats('baux', bail.id).subscribe({
      next: (etats) => {
        EtatDesLieuxDialog.open(this.dialog, {
          cible: 'baux',
          id: bail.id,
          type,
          existant: type === 'entree' ? etats.entree : etats.sortie,
          entree: etats.entree,
        }).subscribe((resultat) => {
          if (resultat) this.notify.success(type === 'entree' ? 'État des lieux d’entrée enregistré' : 'État des lieux de sortie enregistré');
        });
      },
      error: (error: unknown) => this.notify.error(error, 'Impossible de charger l’état des lieux'),
    });
  }

  protected donnerPreavis(): void {
    const bail = this.bailActuel();
    if (!bail) return;
    PreavisDialog.open(this.dialog).subscribe((payload) => {
      if (!payload) return;
      this.executer(this.api.donnerPreavis(bail.id, payload), 'Préavis enregistré');
    });
  }

  /**
   * Clôture : on demande d'abord à l'API son calcul de régularisation, pour
   * que l'écran propose des montants au lieu de les laisser deviner.
   */
  protected cloturerBail(): void {
    const bail = this.bailActuel();
    if (!bail) return;
    this.api.getRegularisation(bail.id).subscribe({
      next: (regularisation) => this.ouvrirSortie(bail.id, regularisation),
      error: () => this.ouvrirSortie(bail.id, null),
    });
  }

  private ouvrirSortie(
    bailId: string,
    regularisation: Parameters<typeof SortieDialog.open>[1]['regularisation'],
  ): void {
    SortieDialog.open(this.dialog, { regularisation }).subscribe((payload) => {
      if (!payload) return;
      this.executer(
        this.api.cloturerBail(bailId, payload),
        'Bail clôturé, le bien est de nouveau disponible',
      );
    });
  }

  protected resilierSansPreavis(): void {
    const bail = this.bailActuel();
    if (!bail) return;
    JustificationDialog.ask(this.dialog, {
      title: 'Résilier sans préavis',
      description: 'Départ constaté sans préavis ni restitution normale : le motif reste sur le dossier.',
      confirmLabel: 'Résilier le bail',
    }).subscribe((motif) => {
      if (!motif) return;
      this.executer(this.api.resilierSansPreavis(bail.id, { motifCloture: motif }), 'Bail résilié');
    });
  }

  protected changerLocataire(): void {
    const bien = this.bien();
    if (!bien) return;
    ChangementLocataireDialog.open(this.dialog, {
      locataires: this.locataires(),
      bailActuel: this.bailActuel(),
    }).subscribe((payload) => {
      if (!payload) return;
      this.executer(this.api.changerLocataire(bien.id, payload), 'Locataire changé');
    });
  }

  // --- Paiements, validation et quittances ---

  protected enregistrerPaiement(echeance?: EcheanceLoyer): void {
    const bail = this.bailActuel();
    if (!bail) return;
    PaiementDialog.open(this.dialog, { options: this.options(), echeance }).subscribe((payload) => {
      if (!payload) return;
      this.executer(
        this.api.createPaiement(bail.id, payload),
        'Versement enregistré : il sera imputé à sa validation',
      );
    });
  }

  protected validerPaiement(paiement: PaiementLoyer): void {
    const bail = this.bailActuel();
    if (!bail) return;
    this.executer(
      this.api.validerPaiement(bail.id, paiement.id),
      'Encaissement validé et imputé',
    );
  }

  protected rejeterPaiement(paiement: PaiementLoyer): void {
    const bail = this.bailActuel();
    if (!bail) return;
    JustificationDialog.ask(this.dialog, {
      title: 'Rejeter l’encaissement',
      description:
        'Le motif reste au dossier. Un versement déjà validé est retiré des échéances.',
      confirmLabel: 'Rejeter',
    }).subscribe((motif) => {
      if (!motif) return;
      this.executer(
        this.api.rejeterPaiement(bail.id, paiement.id, { motif }),
        'Encaissement rejeté',
      );
    });
  }

  protected genererQuittance(echeance: EcheanceLoyer): void {
    const bail = this.bailActuel();
    if (!bail) return;
    this.executer(
      this.api.genererQuittance(bail.id, echeance.id),
      'Quittance générée et publiée dans l’espace locataire',
    );
  }

  // --- Caution ---

  protected enregistrerMouvementCaution(): void {
    const bail = this.bailActuel();
    if (!bail) return;
    CautionDialog.open(this.dialog, {
      options: this.options(),
      etat: this.caution()?.etat ?? null,
      peutPayer: this.canPay(),
    }).subscribe((payload) => {
      if (!payload) return;
      this.executer(
        this.api.enregistrerMouvementCaution(bail.id, payload),
        'Mouvement de caution enregistré',
      );
    });
  }

  // --- Incidents et demandes ---

  protected creerSignalement(): void {
    const bail = this.bailActuel();
    if (!bail) return;
    SignalementDialog.open(this.dialog, { options: this.options() }).subscribe((payload) => {
      if (!payload) return;
      this.executer(this.api.createIncident(bail.id, payload), 'Signalement enregistré');
    });
  }

  protected resoudreIncident(incidentId: string): void {
    const bail = this.bailActuel();
    if (!bail) return;
    this.executer(
      this.api.updateIncident(bail.id, incidentId, { statut: 'resolu' }),
      'Signalement marqué résolu',
    );
  }

  // --- Relances ---

  protected envoyerRelance(relance: RelanceLoyer): void {
    this.executer(
      this.api.envoyerRelance(relance.id, { canal: relance.canal }),
      'Relance envoyée',
    );
  }

  protected annulerRelance(relance: RelanceLoyer): void {
    this.executer(this.api.annulerRelance(relance.id), 'Relance abandonnée');
  }

  // --- Documents ---

  protected televerser(evenement: Event, type: string): void {
    const bail = this.bailActuel();
    const input = evenement.target as HTMLInputElement;
    const fichier = input.files?.[0];
    if (!bail || !fichier) return;
    this.executer(this.api.addDocument(bail.id, type, fichier), 'Pièce ajoutée');
    input.value = '';
  }

  /** Deux audiences distinctes : publier au locataire n'expose rien au propriétaire. */
  protected basculerVisibiliteLocataire(document: DocumentLocatif): void {
    const bail = this.bailActuel();
    if (!bail) return;
    this.executer(
      this.api.setDocumentVisibility(bail.id, document.id, {
        visibleLocataire: !document.visibleLocataire,
      }),
      document.visibleLocataire
        ? 'Pièce retirée de l’espace locataire'
        : 'Pièce visible par le locataire',
    );
  }

  protected basculerVisibiliteProprietaire(document: DocumentLocatif): void {
    const bail = this.bailActuel();
    if (!bail) return;
    this.executer(
      this.api.setDocumentVisibility(bail.id, document.id, {
        visibleProprietaire: !document.visibleProprietaire,
      }),
      document.visibleProprietaire
        ? 'Pièce retirée de l’espace propriétaire'
        : 'Pièce visible par le propriétaire',
    );
  }

  /** Attestations déposées par les locataires et pas encore contrôlées : le gestionnaire doit les traiter. */
  protected readonly piecesAControler = computed(() => this.documents().filter((piece) => piece.controleStatut === 'en_attente'));

  protected validerPiece(piece: DocumentLocatif): void {
    const bail = this.bailActuel();
    if (!bail) return;
    this.executer(this.api.controlerDocument(bail.id, piece.id, { decision: 'valide' }), 'Attestation validée : le locataire est prévenu');
  }

  protected refuserPiece(piece: DocumentLocatif): void {
    const bail = this.bailActuel();
    if (!bail) return;
    RefusDocumentDialog.open(this.dialog).subscribe((motif) => {
      if (!motif) return;
      this.executer(this.api.controlerDocument(bail.id, piece.id, { decision: 'rejete', motif }), 'Attestation refusée : le locataire est prévenu');
    });
  }

  protected supprimerDocument(document: DocumentLocatif): void {
    const bail = this.bailActuel();
    if (!bail) return;
    this.confirmer.ask('Supprimer cette pièce ?').subscribe((confirme) => {
      if (!confirme) return;
      this.executer(this.api.removeDocument(bail.id, document.id), 'Pièce supprimée');
    });
  }

  // --- Chargement ---

  private charger(): void {
    const id = this.route.snapshot.paramMap.get('id');
    if (!id) return;
    if (!this.chargementInitialFait) this.loading.set(true);
    // Les baux ne dépendent que de l'identifiant : on les demande en même temps que la fiche.
    this.chargerBaux(id);
    this.api.findBien(id).subscribe({
      next: (bien) => {
        this.bien.set(bien);
        this.form.patchValue({
          type: bien.type,
          adresse: bien.adresse,
          commune: bien.commune ?? '',
          region: bien.region ?? '',
          superficie: bien.superficie === null ? null : Number(bien.superficie),
          tauxGestion: bien.tauxGestion === null || bien.tauxGestion === undefined ? null : Number(bien.tauxGestion),
          notes: bien.notes ?? '',
          responsableId: bien.responsable?.id ?? '',
        });
        if (bien.modeLocation === 'courte_duree') this.chargerSejours(bien.id);
      },
      error: (error: unknown) => {
        this.finChargement();
        this.notify.error(error, 'Bien introuvable');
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

  /**
   * Recharge la fiche sans repasser par l'écran de chargement : après un
   * dépôt de photo ou une publication, la page ne doit pas se vider.
   */
  protected rafraichirBien(): void {
    const id = this.bien()?.id;
    if (!id) return;
    this.api.findBien(id).subscribe({
      next: (bien) => this.bien.set(bien),
      error: (error: unknown) => this.notify.error(error, 'Actualisation impossible'),
    });
  }

  private chargerBaux(bienId: string): void {
    this.api.findBaux(bienId).subscribe({
      next: (baux) => {
        this.bauxHistorique.set(baux);
        const actuel = baux.find((b) => !BAIL_STATUTS_TERMINES.includes(b.statut));
        if (actuel) this.chargerBailDetail(actuel.id);
        else {
          this.bailActuel.set(null);
          this.documents.set([]);
          this.paiements.set([]);
          this.caution.set(null);
          this.solde.set(null);
          this.relances.set([]);
          this.loading.set(false);
        }
      },
      error: (error: unknown) => {
        this.loading.set(false);
        this.notify.error(error, 'Erreur lors du chargement des baux');
      },
    });
  }

  private chargerBailDetail(bailId: string): void {
    this.api.findBail(bailId).subscribe({
      next: (bail) => {
        this.bailActuel.set(bail);
        this.loading.set(false);
      },
      error: (error: unknown) => {
        this.loading.set(false);
        this.notify.error(error, 'Erreur lors du chargement du bail');
      },
    });
    this.api.findDocuments(bailId).subscribe({
      next: (documents) => this.documents.set(documents),
      error: () => this.documents.set([]),
    });
    this.api.findPaiements(bailId).subscribe({
      next: (paiements) => this.paiements.set(paiements),
      error: () => this.paiements.set([]),
    });
    this.api.getCaution(bailId).subscribe({
      next: (caution) => this.caution.set(caution),
      error: () => this.caution.set(null),
    });
    this.api.getSolde(bailId).subscribe({
      next: (solde) => this.solde.set(solde),
      error: () => this.solde.set(null),
    });
    this.api.findRelancesDuBail(bailId).subscribe({
      next: (relances) => this.relances.set(relances),
      error: () => this.relances.set([]),
    });
  }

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
