import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import {
  LucideClock,
  LucideEye,
  LucideMapPin,
  LucidePlus,
  LucideSearch,
  LucideTriangleAlert,
  LucideX,
} from '@lucide/angular';
import { debounceTime } from 'rxjs/operators';
import {
  VisitesTerrainApiService,
  type ConclusionVisite,
  type MotifVisite,
  type OptionsVisites,
  type TableauVisites,
  type VisiteResume,
} from '../../core/services/api/visites-terrain-api.service';
import { SessionService } from '../../core/services/session.service';
import { Pagination, TAILLE_PAGE_DEFAUT } from '../../shared/components/pagination/pagination';

interface Indicateur {
  cle: string;
  libelle: string;
  detail: string;
  valeur: (tableau: TableauVisites) => number;
  conclusion: ConclusionVisite | '';
  icone: 'total' | 'traiter' | 'surveiller' | 'recentes';
  ton: 'primary' | 'attention' | 'warning' | 'success';
}

const INDICATEURS: Indicateur[] = [
  { cle: 'total', libelle: 'Visites', detail: 'Toutes celles que vous voyez', valeur: (t) => t.total, conclusion: '', icone: 'total', ton: 'primary' },
  { cle: 'traiter', libelle: 'À traiter', detail: 'Un point demande une action', valeur: (t) => t.aTraiter, conclusion: 'a_traiter', icone: 'traiter', ton: 'attention' },
  { cle: 'surveiller', libelle: 'À surveiller', detail: 'À revoir lors d’une prochaine visite', valeur: (t) => t.aSurveiller, conclusion: 'a_surveiller', icone: 'surveiller', ton: 'warning' },
  { cle: 'recentes', libelle: 'Ce mois-ci', detail: 'Visites des 30 derniers jours', valeur: (t) => t.recentes, conclusion: '', icone: 'recentes', ton: 'success' },
];

/** Les visites de terrain : le tableau de bord, la liste filtrable, et l'entrée vers chaque compte rendu. */
@Component({
  selector: 'app-visites',
  standalone: true,
  imports: [
    DatePipe,
    ReactiveFormsModule,
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    Pagination,
    LucideClock,
    LucideEye,
    LucideMapPin,
    LucidePlus,
    LucideSearch,
    LucideTriangleAlert,
    LucideX,
  ],
  templateUrl: './visites.html',
  styleUrl: './visites.scss',
})
export class VisitesPage implements OnInit {
  private readonly api = inject(VisitesTerrainApiService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly formBuilder = inject(FormBuilder);
  private readonly session = inject(SessionService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly indicateurs = INDICATEURS;
  protected readonly canCreer = this.session.hasPermission('visites:creer');
  protected readonly options = signal<OptionsVisites | null>(null);
  protected readonly tableau = signal<TableauVisites | null>(null);
  protected readonly visites = signal<VisiteResume[]>([]);
  protected readonly total = signal(0);
  protected readonly page = signal(1);
  protected readonly pageSize = signal(TAILLE_PAGE_DEFAUT);
  protected readonly chargement = signal(true);
  protected readonly erreur = signal(false);
  /** Filtre venu de la fiche d'un terrain (« toutes les visites de ce bien »). */
  protected readonly terrainId = signal<string | null>(null);

  protected readonly filters = this.formBuilder.nonNullable.group({
    q: '',
    conclusion: '' as ConclusionVisite | '',
    motif: '' as MotifVisite | '',
  });
  private readonly saisies = signal(0);
  protected readonly filtreActif = computed(() => {
    this.saisies();
    return this.terrainId() !== null || Object.values(this.filters.getRawValue()).some((v) => v !== '');
  });
  private chargementInitialFait = false;

  ngOnInit(): void {
    this.terrainId.set(this.route.snapshot.queryParamMap.get('terrainId'));
    this.api.options().subscribe({ next: (o) => this.options.set(o), error: () => this.options.set(null) });
    this.api.tableau().subscribe({ next: (t) => this.tableau.set(t), error: () => this.tableau.set(null) });
    this.charger();

    this.filters.controls.q.valueChanges.pipe(debounceTime(350), takeUntilDestroyed(this.destroyRef)).subscribe(() => this.recharger());
    this.filters.controls.conclusion.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.recharger());
    this.filters.controls.motif.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.recharger());
    this.filters.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.saisies.update((n) => n + 1));
  }

  private recharger(): void {
    this.page.set(1);
    this.charger();
  }

  protected charger(): void {
    if (!this.chargementInitialFait) this.chargement.set(true);
    const valeurs = this.filters.getRawValue();
    this.api
      .lister({
        q: valeurs.q || undefined,
        conclusion: valeurs.conclusion,
        motif: valeurs.motif,
        terrainId: this.terrainId() ?? undefined,
        page: this.page(),
        pageSize: this.pageSize(),
      })
      .subscribe({
        next: (reponse) => {
          this.visites.set(reponse.items);
          this.total.set(reponse.total);
          this.erreur.set(false);
          this.finChargement();
        },
        error: () => {
          this.visites.set([]);
          this.total.set(0);
          this.erreur.set(true);
          this.finChargement();
        },
      });
  }

  private finChargement(): void {
    this.chargement.set(false);
    this.chargementInitialFait = true;
  }

  protected appliquerIndicateur(indicateur: Indicateur): void {
    this.terrainId.set(null);
    this.filters.reset({ q: '', conclusion: indicateur.conclusion, motif: '' }, { emitEvent: false });
    this.saisies.update((n) => n + 1);
    this.recharger();
  }

  protected effacerFiltres(): void {
    this.terrainId.set(null);
    this.filters.reset({ q: '', conclusion: '', motif: '' }, { emitEvent: false });
    this.saisies.update((n) => n + 1);
    this.recharger();
  }

  protected changerTaille(taille: number): void {
    this.pageSize.set(taille);
    this.recharger();
  }

  protected changerPage(page: number): void {
    this.page.set(page);
    this.charger();
  }

  protected ouvrir(id: string): void {
    void this.router.navigate(['/visites', id]);
  }

  protected ton(conclusion: ConclusionVisite): string {
    return conclusion === 'a_traiter' ? 'status-pill--danger' : conclusion === 'a_surveiller' ? 'status-pill--warning' : 'status-pill--success';
  }
}
