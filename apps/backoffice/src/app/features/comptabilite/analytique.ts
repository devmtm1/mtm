import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { LucideChartPie, LucideCircleAlert } from '@lucide/angular';
import { ExerciceCourantService } from '../../core/services/exercice-courant.service';
import {
  ComptabiliteApiService,
  type Analytique,
  type ExerciceResume,
} from '../../core/services/api/comptabilite-api.service';
import { NotificationService } from '../../shared/services/notification.service';
import { montantEtat } from './etats.regles';

type Vue = 'activites' | 'dossiers' | 'soldes';

const VUES: { cle: Vue; libelle: string }[] = [
  { cle: 'activites', libelle: 'Par activité' },
  { cle: 'dossiers', libelle: 'Par dossier' },
  { cle: 'soldes', libelle: 'Soldes de gestion' },
];

const MOIS = [
  'janv.',
  'févr.',
  'mars',
  'avr.',
  'mai',
  'juin',
  'juil.',
  'août',
  'sept.',
  'oct.',
  'nov.',
  'déc.',
];

/**
 * L'analytique : le résultat de chaque activité (location, vente, démarches, construction…), de chaque dossier
 * (chantier, programme, dossier de vente, mission), et les soldes de gestion mois par mois. Pièces validées seulement.
 */
@Component({
  selector: 'app-analytique',
  standalone: true,
  imports: [
    RouterLink,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    LucideChartPie,
    LucideCircleAlert,
  ],
  templateUrl: './analytique.html',
  styleUrls: [
    './comptabilite.scss',
    './etats-comptables.scss',
    './etats-financiers.scss',
    './analytique.scss',
  ],
})
export class AnalytiquePage implements OnInit {
  private readonly api = inject(ComptabiliteApiService);
  private readonly notify = inject(NotificationService);
  private readonly route = inject(ActivatedRoute);
  private readonly exerciceCourant = inject(ExerciceCourantService);
  private readonly router = inject(Router);

  protected readonly vues = VUES;
  protected readonly montant = (v: number) => montantEtat(v);
  protected readonly total = (v: number) => montantEtat(v, false);

  protected readonly vue = signal<Vue>('activites');
  protected readonly loading = signal(true);
  protected readonly lecture = signal(false);
  protected readonly exercices = signal<ExerciceResume[]>([]);
  protected readonly exerciceId = signal<string | null>(null);
  protected readonly du = signal('');
  protected readonly au = signal('');
  protected readonly donnees = signal<Analytique | null>(null);
  protected readonly erreur = signal<string | null>(null);

  protected readonly exercice = computed(
    () => this.exercices().find((e) => e.id === this.exerciceId()) ?? null,
  );
  /** La part de chaque activité dans les produits, pour la barre. */
  protected readonly plusGrosProduit = computed(() =>
    Math.max(1, ...(this.donnees()?.parSection.lignes.map((l) => l.produits) ?? [])),
  );

  ngOnInit(): void {
    const q = this.route.snapshot.queryParamMap;
    const vue = q.get('vue');
    if (VUES.some((v) => v.cle === vue)) this.vue.set(vue as Vue);
    this.du.set(q.get('du') ?? '');
    this.au.set(q.get('au') ?? '');
    this.api.exercices().subscribe({
      next: (exercices) => {
        this.exercices.set(exercices);
        if (exercices.length === 0) {
          this.loading.set(false);
          return;
        }
        const jour = new Date().toISOString().slice(0, 10);
        const choisi =
          exercices.find((e) => e.id === (q.get('exercice') ?? this.exerciceCourant.id())) ??
          exercices.find((e) => e.debut <= jour && jour <= e.fin) ??
          [...exercices].sort((a, b) => b.fin.localeCompare(a.fin))[0];
        this.exerciceId.set(choisi.id);
        this.charger();
      },
      error: (error: unknown) => {
        this.loading.set(false);
        this.notify.error(error, 'Chargement impossible');
      },
    });
  }

  protected libelleMois(m: string): string {
    const [a, mm] = m.split('-');
    return `${MOIS[Number(mm) - 1]} ${a.slice(2)}`;
  }

  protected choisirVue(vue: Vue): void {
    this.vue.set(vue);
    this.memoriser();
  }


  protected changerDu(v: string): void {
    this.du.set(v);
    this.charger();
  }

  protected changerAu(v: string): void {
    this.au.set(v);
    this.charger();
  }

  private memoriser(): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        exercice: this.exerciceId(),
        du: this.du() || null,
        au: this.au() || null,
        vue: this.vue(),
      },
      replaceUrl: true,
    });
  }

  private charger(): void {
    const id = this.exerciceId();
    if (!id) return;
    this.memoriser();
    this.lecture.set(true);
    this.api.analytique(id, this.du() || null, this.au() || null).subscribe({
      next: (d) => {
        this.donnees.set(d);
        this.erreur.set(null);
        this.loading.set(false);
        this.lecture.set(false);
      },
      error: (error: unknown) => {
        this.loading.set(false);
        this.lecture.set(false);
        const message = (error as { error?: { message?: string } }).error?.message;
        if (message) this.erreur.set(message);
        else this.notify.error(error, 'Chargement impossible');
      },
    });
  }
}
