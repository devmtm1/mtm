import { Component, ElementRef, OnDestroy, OnInit, computed, effect, inject, signal, viewChild } from '@angular/core';
import { DatePipe } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatMenuModule } from '@angular/material/menu';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatTooltipModule } from '@angular/material/tooltip';
import {
  LucideArchive,
  LucideArchiveRestore,
  LucideArrowLeft,
  LucideCamera,
  LucideClock,
  LucideExternalLink,
  LucideEye,
  LucideEyeOff,
  LucideFileText,
  LucideGlobe,
  LucideMapPin,
  LucideMessageCircle,
  LucidePencil,
  LucidePhone,
  LucidePlus,
  LucideSend,
  LucideStar,
  LucideTrash2,
  LucideUpload,
  LucideScale,
  LucideBadgeCheck,
  LucideUserPlus,
  LucideHistory,
} from '@lucide/angular';
import { MenuActions, type GroupeMenu } from '../../../shared/components/menu-actions/menu-actions';
import * as L from 'leaflet';
import { installBaseLayers } from '../../../shared/maps/map-layers';
import { TerrainsApiService, type TerrainNote } from '../../../core/services/api/terrains-api.service';
import { JustificationDialog } from '../../../shared/dialogs/justification-dialog';
import { telLink, whatsappLink } from '../../crm/crm-status';
import { CrmApiService } from '../../../core/services/api/crm-api.service';
import type { CommercialSummary } from '../../../core/models/prospect.model';
import { StatusChoiceDialog } from '../../../shared/dialogs/status-choice-dialog';
import { SessionService } from '../../../core/services/session.service';
import type { TerrainDetail as TerrainDetailModel, TerrainOptions } from '../../../core/models/terrain.model';
import { environment } from '../../../../environments/environment';
import { NotificationService } from '../../../shared/services/notification.service';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';
import { LabelPipe } from '../../../shared/pipes/label.pipe';
import { TerrainHistoryDialog } from '../terrain-history-dialog';
import { TerrainStatusDialog, type TerrainStatusKind } from '../terrain-status-dialog';
import {
  COMMERCIAL_STATUS,
  LEGAL_STATUS,
  VERIFICATION_STATUS,
  etatBienLabel,
  isPublished,
  pillClass,
  statusHelp,
  typeBienLabel,
} from '../terrain-status';
import { ConfirmService } from '../../../shared/dialogs/confirm-dialog';
import { FilDiscussion } from '../../../shared/components/fil-discussion/fil-discussion';
import { FicheOnglets, type OngletFiche } from '../../../shared/components/fiche-client/fiche-onglets';
import { TachesDossier } from '../../../shared/components/taches-dossier/taches-dossier';
import { ConsultationsBien } from '../../../shared/components/consultations-bien/consultations-bien';
import { nombreFr } from '../../../core/utils/format';
import { LirePieceDirective } from '../../../shared/directives/lire-piece.directive';

/**
 * Fiche terrain (J1.1 / J1.3). Tout ce qu'un commercial doit savoir sur une
 * parcelle, et les actions possibles depuis un seul endroit : modifier,
 * changer un statut, mettre en avant, ajouter photos et documents.
 */
@Component({
  selector: 'app-terrain-detail',
  imports: [
    LirePieceDirective,
    MenuActions,
    FicheOnglets,
    ConsultationsBien,
    FilDiscussion,
    TachesDossier,
    MoneyPipe,
    LabelPipe,
    DatePipe,
    MatButtonModule,
    MatDialogModule,
    MatMenuModule,
    MatSlideToggleModule,
    MatTooltipModule,
    LucideArchive,
    LucideArchiveRestore,
    LucideArrowLeft,
    LucideCamera,
    LucideClock,
    LucideExternalLink,
    LucideEye,
    LucideEyeOff,
    LucideFileText,
    LucideGlobe,
    LucideMapPin,
    LucideMessageCircle,
    LucidePencil,
    LucidePhone,
    LucidePlus,
    LucideSend,
    LucideStar,
    LucideTrash2,
    LucideUpload,
  ],
  templateUrl: './terrain-detail.html',
  styleUrl: './terrain-detail.scss',
})
export class TerrainDetail implements OnInit, OnDestroy {
  private readonly confirmer = inject(ConfirmService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly api = inject(TerrainsApiService);
  private readonly crmApi = inject(CrmApiService);
  private readonly session = inject(SessionService);
  private readonly notify = inject(NotificationService);
  private readonly dialog = inject(MatDialog);

  protected readonly terrain = signal<TerrainDetailModel | null>(null);
  protected readonly onglet = signal('bien');
  protected readonly onglets = computed<OngletFiche[]>(() => [
    { id: 'bien', libelle: 'Le bien', icone: 'biens' },
    { id: 'commercial', libelle: 'Commercialisation et juridique', icone: 'conditions' },
    { id: 'documents', libelle: 'Documents', icone: 'documents', pastille: this.terrain()?.documents.length ?? null },
    { id: 'suivi', libelle: 'Notes et échanges', icone: 'suivi' },
  ]);
  protected readonly loading = signal(true);
  protected readonly busy = signal(false);
  protected readonly options = signal<TerrainOptions | null>(null);
  protected readonly activeMedia = signal<string | null>(null);
  protected readonly notes = signal<TerrainNote[]>([]);
  protected readonly noteDraft = signal('');
  /** Un bien archivé se consulte mais ne se modifie plus avant restauration. */
  protected readonly archived = computed(() => !!this.terrain()?.archiveLe);
  /** Contact à appeler pour ce bien : le mandataire du bien, à défaut le propriétaire. */
  protected readonly contactNom = computed(() => {
    const t = this.terrain();
    if (!t) return '';
    if (t.contactVendeurNom) return t.contactVendeurNom;
    return t.proprietaire ? `${t.proprietaire.firstName} ${t.proprietaire.lastName}`.trim() : '';
  });
  protected readonly contactTelephone = computed(() => {
    const t = this.terrain();
    return t?.contactVendeurTelephone || t?.proprietaire?.phone || '';
  });
  protected readonly telHref = computed(() => telLink(this.contactTelephone()));
  protected readonly whatsappHref = computed(() => whatsappLink(this.contactTelephone()));

  protected readonly canModify = this.session.hasPermission('terrains:modifier');
  /** Affecter le terrain à un commercial : encadrement uniquement. */
  protected readonly canAssign = this.session.hasPermission('terrains:modifier') && this.session.hasSupervisionScope('terrains') && this.session.hasPermission('crm:consulter');
  protected readonly canValidate = this.session.hasPermission('terrains:valider');
  protected readonly canPublish = this.session.hasPermission('terrains:publier') || this.session.hasRole('administrateur') || this.session.hasRole('direction');
  protected readonly canViewFinancials =
    this.session.hasPermission('terrains:consulter_financier') || this.session.hasRole('administrateur') || this.session.hasRole('direction');

  protected readonly published = computed(() => isPublished(this.terrain()?.statutCommercial));
  protected readonly vendu = computed(() => this.terrain()?.statutCommercial === 'Vendu');
  protected readonly publicUrl = computed(() => {
    const terrain = this.terrain();
    return terrain && this.published() ? `${environment.publicWebUrl}/terrains/${terrain.id}` : null;
  });
  protected readonly images = computed(() => (this.terrain()?.medias ?? []).filter((media) => media.resourceType === 'image' && media.secureUrl));
  protected readonly otherMedias = computed(() => (this.terrain()?.medias ?? []).filter((media) => media.resourceType !== 'image'));
  protected readonly mainImage = computed(() => this.activeMedia() ?? this.images()[0]?.secureUrl ?? null);
  protected readonly hasGps = computed(() => {
    const terrain = this.terrain();
    return !!terrain && Number.isFinite(Number(terrain.latitude)) && Number.isFinite(Number(terrain.longitude)) && terrain.latitude !== null;
  });
  protected readonly mapUrl = computed(() => {
    const terrain = this.terrain();
    if (!terrain || !this.hasGps()) return null;
    return `https://www.openstreetmap.org/?mlat=${terrain.latitude}&mlon=${terrain.longitude}#map=16/${terrain.latitude}/${terrain.longitude}`;
  });

  /** Ce qui manque pour une fiche « complète » — affiché comme liste de choses à faire. */
  protected readonly todo = computed(() => {
    const terrain = this.terrain();
    if (!terrain) return [];
    const items: { label: string; hint: string }[] = [];
    if (!this.images().some((media) => media.isPublic)) items.push({ label: 'Ajouter une photo publique', hint: 'Sans photo, la fiche du site est peu attractive.' });
    if (!this.hasGps()) items.push({ label: 'Renseigner les coordonnées GPS', hint: 'Nécessaires pour la carte sur le site public.' });
    if (terrain.prixPublic === null) items.push({ label: 'Fixer le prix public', hint: 'Affiché aux visiteurs du site.' });
    if (!terrain.description) items.push({ label: 'Rédiger la description publique', hint: 'Texte de présentation sur le site.' });
    if (terrain.niveauVerification !== 'Vérifié') items.push({ label: 'Terminer la vérification', hint: statusHelp(VERIFICATION_STATUS, terrain.niveauVerification) });
    return items;
  });

  /**
   * Le geste à mettre en avant : compléter la fiche tant qu'il manque des
   * éléments pour la publier, sinon appeler le vendeur.
   */
  protected readonly primary = computed<'modifier' | 'appeler' | null>(() => {
    if (this.archived()) return null;
    if (this.canModify && this.todo().length > 0) return 'modifier';
    return this.telHref() ? 'appeler' : null;
  });

  protected readonly commercialStatus = COMMERCIAL_STATUS;
  protected readonly legalStatus = LEGAL_STATUS;
  protected readonly verificationStatus = VERIFICATION_STATUS;

  private readonly mapContainer = viewChild<ElementRef<HTMLDivElement>>('mapContainer');
  private map: L.Map | null = null;

  /** La carte vit dans l'onglet « Le bien » : quand on y revient, son conteneur est neuf, la carte est donc redessinée. */
  private readonly redessinerCarte = effect(() => {
    if (this.onglet() !== 'bien' || !this.terrain()) return;
    setTimeout(() => {
      this.map?.remove();
      this.map = null;
      this.renderMap();
    }, 0);
  });


  /** Le menu « Plus » : la fiche, son suivi, puis le portefeuille. Les actions de modification disparaissent sur un bien archivé. */
  protected readonly actionsPlus = computed<GroupeMenu[]>(() => {
    const modifiable = this.canModify && !this.archived();
    return [
      {
        titre: 'Fiche du bien',
        actions: [
          modifiable &&
            this.primary() !== 'modifier' && {
              libelle: 'Modifier la fiche',
              aide: 'Identité, prix, caractéristiques',
              icone: LucidePencil,
              action: () => this.edit(),
            },
          modifiable &&
            this.canValidate && {
              libelle: 'Statut juridique',
              aide: 'Titre foncier, bail, délibération…',
              icone: LucideScale,
              action: () => this.changeStatus('juridique'),
            },
          modifiable &&
            this.canValidate && {
              libelle: 'Niveau de vérification',
              aide: 'Contrôle des documents par MTM',
              icone: LucideBadgeCheck,
              action: () => this.changeStatus('verification'),
            },
          modifiable &&
            this.canAssign && {
              libelle: `${this.terrain()?.commercialResponsable ? 'Réaffecter' : 'Affecter'} un commercial`,
              aide: 'Qui suit ce bien',
              icone: LucideUserPlus,
              action: () => this.assignCommercial(),
            },
        ],
      },
      {
        titre: 'Suivi',
        actions: [
          {
            libelle: 'Historique des modifications',
            aide: 'Qui a changé quoi, et quand',
            icone: LucideHistory,
            action: () => this.openHistory(),
          },
        ],
      },
      {
        titre: 'Portefeuille',
        actions: [
          modifiable && {
            libelle: 'Archiver',
            aide: 'Retire du portefeuille actif, sans rien supprimer',
            icone: LucideArchive,
            desactivee: this.busy(),
            action: () => this.archive(),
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
    // Les notes ne dépendent que de l'identifiant : on les demande en même temps que la fiche.
    this.loadNotes(id);
    this.api.findOne(id).subscribe({
      next: (terrain) => {
        this.terrain.set(terrain);
        this.loading.set(false);
        setTimeout(() => this.renderMap(), 0);
      },
      error: (error: unknown) => {
        this.loading.set(false);
        this.notify.error(error, 'Bien introuvable');
        this.goBack();
      },
    });
  }

  ngOnDestroy(): void {
    this.map?.remove();
    this.map = null;
  }

  protected goBack(): void {
    void this.router.navigate(['/terrains']);
  }

  protected edit(): void {
    const terrain = this.terrain();
    if (terrain) void this.router.navigate(['/terrains', terrain.id, 'modifier']);
  }

  protected pill(map: Record<string, { tone: string }>, value: string | null | undefined): string {
    return pillClass(map as never, value);
  }

  protected help(map: Record<string, { help: string }>, value: string | null | undefined): string {
    return statusHelp(map as never, value);
  }

  protected readonly typeBienLabel = typeBienLabel;
  protected readonly etatBienLabel = etatBienLabel;

  /** Le bien est-il construit ? La liste des types bâtis vient de l'API. */
  protected estBati(terrain: { typeBien: string }): boolean {
    const types = this.options()?.typesBati ?? [];
    return types.length
      ? types.includes(terrain.typeBien)
      : terrain.typeBien !== 'terrain';
  }

  protected formatNumber(value: number | string | null): string {
    return value === null ? '—' : nombreFr(Number(value));
  }

  /** Les dimensions sont stockées en JSON libre ({ description } depuis le formulaire). */
  protected dimensionsText(terrain: TerrainDetailModel): string {
    const value = terrain.dimensions;
    if (!value) return '—';
    if (typeof value === 'string') return value;
    if (typeof value === 'object' && 'description' in value) return String((value as { description: unknown }).description);
    return JSON.stringify(value);
  }

  protected yesNo(value: boolean | null): string {
    return value === null ? 'Non renseigné' : value ? 'Oui' : 'Non';
  }

  protected changeStatus(kind: TerrainStatusKind): void {
    const terrain = this.terrain();
    const options = this.options();
    if (!terrain || !options) return;
    const current = kind === 'commercial' ? terrain.statutCommercial : kind === 'juridique' ? terrain.statutJuridique : terrain.niveauVerification;
    const list = kind === 'commercial' ? options.statutCommercial : kind === 'juridique' ? options.statutJuridique : options.niveauVerification;
    TerrainStatusDialog.open(this.dialog, { kind, current, options: list, terrainNom: terrain.nom }).subscribe((result) => {
      if (!result) return;
      const request$ =
        kind === 'commercial'
          ? this.api.updateCommercialStatus(terrain.id, result.value, result.justification)
          : kind === 'juridique'
            ? this.api.updateJuridicalStatus(terrain.id, result.value, result.justification)
            : this.api.updateVerificationStatus(terrain.id, result.value, result.justification);
      this.run(request$, 'Statut mis à jour');
    });
  }

  /** Choisit le commercial qui suit ce terrain (seul lui et l'encadrement le verront). */
  protected assignCommercial(): void {
    const terrain = this.terrain();
    if (!terrain || !this.canAssign) return;
    this.crmApi.getCommercials().subscribe({
      next: (commercials: CommercialSummary[]) => {
        StatusChoiceDialog.open(this.dialog, {
          title: 'Affecter à un commercial',
          intro: 'Le commercial affecté voit ce terrain dans sa liste et peut l’utiliser dans ses dossiers de vente. L’encadrement continue de tout voir.',
          subject: terrain.nom,
          current: terrain.commercialResponsable?.id ?? '',
          choices: commercials.map((commercial) => ({ value: commercial.id, label: `${commercial.firstName} ${commercial.lastName}`, help: '', tone: 'primary' as const })),
          confirmLabel: 'Affecter',
        }).subscribe((result) => {
          if (!result || result.value === terrain.commercialResponsable?.id) return;
          this.run(this.api.update(terrain.id, { commercialResponsableId: result.value }), 'Terrain affecté');
        });
      },
      error: (error: unknown) => this.notify.error(error, 'Impossible de charger la liste des commerciaux'),
    });
  }

  protected toggleReferenceVendue(afficher: boolean): void {
    const terrain = this.terrain();
    if (!terrain) return;
    this.run(
      this.api.setReferenceVendue(terrain.id, afficher),
      afficher ? 'Bien affiché sur le site comme référence vendue' : 'Bien retiré des références vendues du site',
    );
  }

  protected toggleFeatured(misEnAvant: boolean): void {
    const terrain = this.terrain();
    if (!terrain) return;
    this.run(this.api.setFeatured(terrain.id, misEnAvant), misEnAvant ? 'Terrain mis en avant sur la page d’accueil' : 'Terrain retiré de la page d’accueil');
  }

  /** Retire le bien du portefeuille actif et du site, sans rien supprimer. */
  protected archive(): void {
    const terrain = this.terrain();
    if (!terrain) return;
    JustificationDialog.ask(this.dialog, {
      title: 'Archiver ce bien',
      description:
        'Le bien quitte la liste courante, le site public et les mises en avant. Fiche, photos, documents et historique sont conservés, et vous pourrez le restaurer à tout moment. Indiquez pourquoi il est archivé.',
      confirmLabel: 'Archiver',
    }).subscribe((motif) => {
      if (!motif) return;
      this.run(this.api.archive(terrain.id, motif), 'Bien archivé');
    });
  }

  protected restore(): void {
    const terrain = this.terrain();
    if (!terrain) return;
    this.run(this.api.restore(terrain.id), 'Bien restauré dans le portefeuille');
  }

  protected onNoteInput(event: Event): void {
    this.noteDraft.set((event.target as HTMLTextAreaElement).value);
  }

  protected addNote(): void {
    const terrain = this.terrain();
    const texte = this.noteDraft().trim();
    if (!terrain || !texte) return;
    this.api.addNote(terrain.id, texte).subscribe({
      next: () => {
        this.noteDraft.set('');
        this.loadNotes();
      },
      error: (error: unknown) => this.notify.error(error, 'Impossible d’enregistrer la note'),
    });
  }

  private loadNotes(id: string | undefined = this.terrain()?.id): void {
    if (!id) return;
    this.api.listNotes(id).subscribe({
      next: (notes) => this.notes.set(notes),
      error: () => this.notes.set([]),
    });
  }

  protected openHistory(): void {
    const terrain = this.terrain();
    if (!terrain) return;
    TerrainHistoryDialog.open(this.dialog, this.api, terrain);
  }

  protected showMedia(url: string): void {
    this.activeMedia.set(url);
  }

  protected uploadAsset(event: Event, kind: 'media' | 'documents', isPublic: boolean): void {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    const terrain = this.terrain();
    input.value = '';
    if (!files.length || !terrain) return;
    this.busy.set(true);
    let remaining = files.length;
    let failed = 0;
    const done = () => {
      remaining -= 1;
      if (remaining > 0) return;
      this.busy.set(false);
      if (failed === 0) this.notify.success(files.length > 1 ? `${files.length} fichiers ajoutés` : 'Fichier ajouté');
      this.reload();
    };
    for (const file of files) {
      const type = kind === 'media' ? (file.type.startsWith('video/') ? 'video' : 'photo') : 'document';
      this.api.upload(terrain.id, kind, file, type, file.name, isPublic).subscribe({
        next: done,
        error: (error: unknown) => {
          failed += 1;
          this.notify.error(error, `Impossible d’ajouter ${file.name}`);
          done();
        },
      });
    }
  }

  protected removeMedia(mediaId: string): void {
    const terrain = this.terrain();
    if (!terrain) return;
    this.confirmer.ask('Supprimer cette photo ? Elle disparaîtra aussi du site public.').subscribe((confirme) => {
      if (!confirme) return;
      if (this.activeMedia()) this.activeMedia.set(null);
      this.run(this.api.removeMedia(terrain.id, mediaId), 'Photo supprimée');
    });
  }

  protected removeDocument(documentId: string): void {
    const terrain = this.terrain();
    if (!terrain) return;
    this.confirmer.ask('Supprimer ce document ?').subscribe((confirme) => {
      if (!confirme) return;
      this.run(this.api.removeDocument(terrain.id, documentId), 'Document supprimé');
    });
  }

  private run(request$: { subscribe: (observer: { next: () => void; error: (error: unknown) => void }) => unknown }, successMessage: string): void {
    this.busy.set(true);
    request$.subscribe({
      next: () => {
        this.notify.success(successMessage);
        this.reload();
      },
      error: (error: unknown) => {
        this.busy.set(false);
        this.notify.error(error, 'L’opération a échoué');
      },
    });
  }

  private reload(): void {
    const terrain = this.terrain();
    if (!terrain) return;
    this.api.findOne(terrain.id).subscribe({
      next: (fresh) => {
        const ancien = this.terrain();
        this.terrain.set(fresh);
        this.busy.set(false);
        // La carte n'est redessinée que si la position a changé : un changement de statut ne la fait plus clignoter.
        const memePosition = !!ancien && this.map !== null && String(ancien.latitude) === String(fresh.latitude) && String(ancien.longitude) === String(fresh.longitude);
        if (!memePosition) {
          this.map?.remove();
          this.map = null;
          setTimeout(() => this.renderMap(), 0);
        }
      },
      error: () => this.busy.set(false),
    });
  }

  private renderMap(): void {
    const terrain = this.terrain();
    const container = this.mapContainer()?.nativeElement;
    if (!terrain || !container || this.map || !this.hasGps()) return;
    const lat = Number(terrain.latitude);
    const lng = Number(terrain.longitude);
    const map = L.map(container, { scrollWheelZoom: false }).setView([lat, lng], 15);
    // Plan et vue satellite (section 7 du cahier des charges) : le satellite
    // sert à vérifier l'environnement réel d'une parcelle — bâti alentour,
    // accès, végétation — ce qu'un plan ne montre pas.
    installBaseLayers(map);
    const icon = L.divIcon({ className: 'mtm-map-pin', html: '<span class="mtm-map-pin-dot"></span>', iconSize: [22, 22], iconAnchor: [11, 11] });
    // Nœud de texte : bindPopup(chaîne) insère du HTML, et le nom est saisi par le personnel.
    const popup = document.createElement('strong');
    popup.textContent = terrain.nom;
    L.marker([lat, lng], { icon }).addTo(map).bindPopup(popup);
    this.map = map;
    setTimeout(() => map.invalidateSize(), 150);
  }
}
