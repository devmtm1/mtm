import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatTooltipModule } from '@angular/material/tooltip';
import {
  LucideDownload,
  LucideExternalLink,
  LucideEye,
  LucideEyeOff,
  LucideImage,
  LucideImageOff,
  LucideInbox,
  LucideLandPlot,
  LucideMapPin,
  LucideMousePointerClick,
  LucidePencil,
  LucidePlus,
  LucideTrash2,
  LucideUsers,
} from '@lucide/angular';
import { forkJoin } from 'rxjs';
import { environment } from '../../../../environments/environment';
import {
  CooperativeApiService,
  LIBELLES_DOCUMENT,
  STATUTS_DEMANDE,
  STATUTS_REALISATION,
  STATUTS_TERRAIN,
  libelle,
  type CibleCoop,
  type DemandeCoop,
  type RealisationCoopAdmin,
  type StatutDemandeCoop,
  type StatutTerrainCoop,
  type SyntheseCoop,
  type TerrainCoopAdmin,
} from '../../../core/services/api/cooperative-api.service';
import { SessionService } from '../../../core/services/session.service';
import { ConfirmService } from '../../../shared/dialogs/confirm-dialog';
import { NotificationService } from '../../../shared/services/notification.service';
import { downloadBlob } from '../../../shared/utils/download';
import { DemandeDialog } from './demande-dialog';
import { PhotosDialog } from './photos-dialog';
import { RealisationEditorDialog } from './realisation-editor-dialog';
import { TerrainEditorDialog } from './terrain-editor-dialog';

export type OngletCoop = 'terrains' | 'realisations' | 'demandes';
const ONGLETS: OngletCoop[] = ['terrains', 'realisations', 'demandes'];

/**
 * Gestion de la page « Coopérative d'habitat » du site (cahier des charges, § 5) : terrains proposés aux coopératives
 * (prix, superficies, document foncier, disponibilité, photos), réalisations avec des coopératives, et demandes de
 * partenariat reçues, exportables pour un tableur. Les textes de la page se modifient dans Contenus du site.
 */
@Component({
  selector: 'app-cooperatives',
  standalone: true,
  imports: [
    DatePipe,
    DecimalPipe,
    MatButtonModule,
    MatTooltipModule,
    LucideDownload,
    LucideExternalLink,
    LucideEye,
    LucideEyeOff,
    LucideImage,
    LucideImageOff,
    LucideInbox,
    LucideLandPlot,
    LucideMapPin,
    LucideMousePointerClick,
    LucidePencil,
    LucidePlus,
    LucideTrash2,
    LucideUsers,
  ],
  templateUrl: './cooperatives.html',
  styleUrl: './cooperatives.scss',
})
export class Cooperatives implements OnInit {
  private readonly api = inject(CooperativeApiService);
  private readonly dialog = inject(MatDialog);
  private readonly notify = inject(NotificationService);
  private readonly confirmer = inject(ConfirmService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly session = inject(SessionService);

  protected readonly canCreate = this.session.hasPermission('content:creer');
  protected readonly canModify = this.session.hasPermission('content:modifier');
  protected readonly canPublish = this.session.hasPermission('content:publier');
  protected readonly canDelete = this.session.hasPermission('content:supprimer');
  protected readonly canSeeDemandes = this.session.hasPermission('contact:consulter');

  protected readonly documents = LIBELLES_DOCUMENT;
  protected readonly statutsTerrain = STATUTS_TERRAIN;
  protected readonly statutsDemande = STATUTS_DEMANDE;
  protected readonly siteUrl = environment.publicWebUrl;

  protected readonly onglet = signal<OngletCoop>('terrains');
  protected readonly loading = signal(true);
  protected readonly busyId = signal<string | null>(null);
  protected readonly terrains = signal<TerrainCoopAdmin[]>([]);
  protected readonly realisations = signal<RealisationCoopAdmin[]>([]);
  protected readonly demandes = signal<DemandeCoop[]>([]);
  protected readonly synthese = signal<SyntheseCoop | null>(null);
  protected readonly filtreStatut = signal<StatutDemandeCoop | null>(null);
  protected readonly filtreTerrain = signal<string | null>(null);

  protected readonly demandesFiltrees = computed(() => {
    const statut = this.filtreStatut();
    const terrain = this.filtreTerrain();
    return this.demandes().filter((d) => (!statut || d.statut === statut) && (!terrain || d.offerId === terrain));
  });
  protected readonly terrainsPublies = computed(() => this.terrains().filter((t) => t.isActive).length);
  protected readonly realisationsPubliees = computed(() => this.realisations().filter((r) => r.isActive).length);
  protected readonly nomTerrainFiltre = computed(() => this.terrains().find((t) => t.id === this.filtreTerrain())?.nom ?? null);

  ngOnInit(): void {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const demande = params.get('onglet') as OngletCoop | null;
      this.onglet.set(demande && ONGLETS.includes(demande) && (demande !== 'demandes' || this.canSeeDemandes) ? demande : 'terrains');
    });
    this.load();
  }

  protected ouvrirOnglet(onglet: OngletCoop): void {
    void this.router.navigate(['/content/cooperatives', onglet]);
  }

  protected libelleStatutTerrain = (statut: StatutTerrainCoop) => libelle(STATUTS_TERRAIN, statut);
  protected libelleStatutRealisation = (statut: RealisationCoopAdmin['statut']) => libelle(STATUTS_REALISATION, statut);
  protected libelleStatutDemande = (statut: StatutDemandeCoop) => libelle(STATUTS_DEMANDE, statut);

  protected lienSite(cible: 'terrains' | 'realisations', slug: string): string | null {
    return this.siteUrl ? `${this.siteUrl.replace(/\/$/, '')}/cooperative-habitat/${cible}/${slug}` : null;
  }

  // --- Terrains et réalisations ---------------------------------------------

  protected editerTerrain(terrain?: TerrainCoopAdmin): void {
    const ordreSuivant = this.terrains().reduce((max, t) => Math.max(max, t.ordre + 1), 1);
    TerrainEditorDialog.open(this.dialog, { existant: terrain ?? null, ordreSuivant }).subscribe((ok) => ok && this.load());
  }

  protected editerRealisation(realisation?: RealisationCoopAdmin): void {
    const ordreSuivant = this.realisations().reduce((max, r) => Math.max(max, r.ordre + 1), 1);
    RealisationEditorDialog.open(this.dialog, { existant: realisation ?? null, ordreSuivant }).subscribe((ok) => ok && this.load());
  }

  protected photos(cible: CibleCoop, fiche: TerrainCoopAdmin | RealisationCoopAdmin): void {
    PhotosDialog.open(this.dialog, {
      cible,
      id: fiche.id,
      nom: fiche.nom,
      photos: fiche.photos,
      logoUrl: 'logoUrl' in fiche ? fiche.logoUrl : undefined,
    }).subscribe((modifie) => modifie && this.load());
  }

  protected changerStatut(terrain: TerrainCoopAdmin, statut: string): void {
    if (statut === terrain.statut) return;
    this.busyId.set(terrain.id);
    this.api.statutTerrain(terrain.id, statut as StatutTerrainCoop).subscribe({
      next: () => {
        this.notify.success(`« ${terrain.nom} » : ${this.libelleStatutTerrain(statut as StatutTerrainCoop).toLowerCase()}`);
        this.load();
      },
      error: (error: unknown) => {
        this.busyId.set(null);
        this.notify.error(error, 'Impossible de changer la disponibilité');
      },
    });
  }

  protected basculerPublication(cible: CibleCoop, fiche: { id: string; nom: string; isActive: boolean; photos: unknown[] }): void {
    if (!this.canPublish) return;
    const publier = !fiche.isActive;
    const suite = () => {
      this.busyId.set(fiche.id);
      this.api.publier(cible, fiche.id, publier).subscribe({
        next: () => {
          this.notify.success(publier ? 'Publié sur le site' : 'Retiré du site');
          this.load();
        },
        error: (error: unknown) => {
          this.busyId.set(null);
          this.notify.error(error, 'Impossible de changer la publication');
        },
      });
    };
    if (publier && cible === 'realisations') {
      this.confirmer
        .ask({
          title: 'Publier cette réalisation ?',
          message: `« ${fiche.nom} » apparaîtra sur le site. Vérifiez que la coopérative a bien travaillé avec MTM, que les chiffres sont exacts et qu’elle accepte d’être citée.`,
          confirmLabel: 'Publier',
        })
        .subscribe((ok) => ok && suite());
      return;
    }
    suite();
  }

  protected supprimer(cible: CibleCoop, fiche: { id: string; nom: string }): void {
    if (!this.canDelete) return;
    const suite = cible === 'terrains' ? ' Les demandes déjà reçues pour ce terrain sont conservées.' : '';
    this.confirmer.ask(`Supprimer « ${fiche.nom} » ? Ses photos seront perdues.${suite}`).subscribe((ok) => {
      if (!ok) return;
      this.busyId.set(fiche.id);
      this.api.supprimer(cible, fiche.id).subscribe({
        next: () => {
          this.notify.success('Fiche supprimée');
          this.load();
        },
        error: (error: unknown) => {
          this.busyId.set(null);
          this.notify.error(error, 'Impossible de supprimer cette fiche');
        },
      });
    });
  }

  // --- Demandes ---------------------------------------------------------------

  protected voirDemandesDu(terrain: TerrainCoopAdmin): void {
    this.filtreTerrain.set(terrain.id);
    this.filtreStatut.set(null);
    this.ouvrirOnglet('demandes');
  }

  protected setFiltreStatut(statut: StatutDemandeCoop | null): void {
    this.filtreStatut.set(statut);
  }

  protected effacerFiltreTerrain(): void {
    this.filtreTerrain.set(null);
  }

  protected compteStatut(statut: StatutDemandeCoop): number {
    return this.demandes().filter((d) => d.statut === statut && (!this.filtreTerrain() || d.offerId === this.filtreTerrain())).length;
  }

  protected ouvrirDemande(demande: DemandeCoop): void {
    DemandeDialog.open(this.dialog, demande).subscribe((ok) => ok && this.load());
  }

  protected exporter(): void {
    const filtres = { statut: this.filtreStatut() ?? undefined, offerId: this.filtreTerrain() ?? undefined };
    this.api.exporterDemandes(filtres).subscribe({
      next: (blob) => downloadBlob(blob, `demandes-cooperatives-${new Date().toISOString().slice(0, 10)}.csv`),
      error: (error: unknown) => this.notify.error(error, 'Export impossible'),
    });
  }

  // --- Chargement ---------------------------------------------------------------

  private load(): void {
    if (!this.chargementInitialFait) this.loading.set(true);
    forkJoin({
      terrains: this.api.terrains(),
      realisations: this.api.realisations(),
      synthese: this.api.synthese(),
      demandes: this.canSeeDemandes ? this.api.demandes() : [[] as DemandeCoop[]],
    }).subscribe({
      next: ({ terrains, realisations, synthese, demandes }) => {
        this.terrains.set(terrains);
        this.realisations.set(realisations);
        this.synthese.set(synthese);
        this.demandes.set(demandes);
        this.finChargement();
      },
      error: (error: unknown) => {
        this.finChargement();
        this.notify.error(error, 'Erreur lors du chargement des coopératives');
      },
    });
  }

  /** Le squelette ne s'affiche qu'au premier chargement : ensuite l'écran se met à jour en place, sans clignoter ni remonter. */
  private chargementInitialFait = false;

  private finChargement(): void {
    this.loading.set(false);
    this.busyId.set(null);
    this.chargementInitialFait = true;
  }
}
