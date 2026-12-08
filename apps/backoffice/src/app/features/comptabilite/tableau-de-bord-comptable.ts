import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { LucideChevronRight, LucideCircleCheck, LucideCircleX, LucideGauge } from '@lucide/angular';
import { NgxEchartsDirective } from 'ngx-echarts';
import { ExerciceCourantService } from '../../core/services/exercice-courant.service';
import {
  ComptabiliteApiService,
  type ExerciceResume,
  type TableauDeBordComptable,
} from '../../core/services/api/comptabilite-api.service';
import { activitesChart, evolutionComptaChart } from '../../shared/charts/mtm-charts';
import { NotificationService } from '../../shared/services/notification.service';
import { montantEtat } from './etats.regles';

type Vue = 'accueil' | 'verifier' | 'tiers' | 'mois' | 'annee';

const VUES: { cle: Vue; libelle: string }[] = [
  { cle: 'accueil', libelle: 'Accueil' },
  { cle: 'verifier', libelle: 'À vérifier' },
  { cle: 'tiers', libelle: 'Propriétaires et clients' },
  { cle: 'mois', libelle: 'Fin de mois' },
  { cle: 'annee', libelle: 'Bilan de l’année' },
];

/**
 * Le tableau de bord de la comptabilité, en version simplifiée pour la Direction : ce que MTM a gagné, ce qui attend
 * une vérification, ce que l'on doit aux propriétaires et ce que les clients nous doivent, la fin du mois, et le bilan
 * de l'année. Tout vient des écritures validées par la comptable.
 */
@Component({
  selector: 'app-tableau-de-bord-comptable',
  standalone: true,
  imports: [
    DatePipe,
    NgTemplateOutlet,
    RouterLink,
    MatFormFieldModule,
    MatSelectModule,
    NgxEchartsDirective,
    LucideChevronRight,
    LucideCircleCheck,
    LucideCircleX,
    LucideGauge,
  ],
  templateUrl: './tableau-de-bord-comptable.html',
  styleUrls: [
    './comptabilite.scss',
    './etats-comptables.scss',
    './analytique.scss',
    './tableau-de-bord-comptable.scss',
  ],
})
export class TableauDeBordComptablePage implements OnInit {
  private readonly api = inject(ComptabiliteApiService);
  private readonly notify = inject(NotificationService);
  private readonly route = inject(ActivatedRoute);
  private readonly exerciceCourant = inject(ExerciceCourantService);
  private readonly router = inject(Router);

  protected readonly vues = VUES;
  /** Un montant en francs, toujours écrit (0 compris). */
  protected readonly f = (v: number) => `${montantEtat(v, false)} F`;

  protected readonly vue = signal<Vue>('accueil');
  protected readonly loading = signal(true);
  protected readonly lecture = signal(false);
  protected readonly exercices = signal<ExerciceResume[]>([]);
  protected readonly exerciceId = signal<string | null>(null);
  protected readonly donnees = signal<TableauDeBordComptable | null>(null);

  protected readonly graphique = computed(() => {
    const serie = this.donnees()?.accueil.mensuel ?? [];
    const au = this.donnees()?.periode.au ?? '';
    return serie.some((m) => m.produits !== 0 || m.charges !== 0)
      ? evolutionComptaChart(
          serie.map((m) => ({ periode: m.periode, produits: m.produits, charges: m.charges })),
          au.slice(0, 7),
        )
      : null;
  });

  /** Ce que rapporte chaque activité, en barres classées. */
  protected readonly graphiqueActivites = computed(() => {
    const activites = this.donnees()?.accueil.parActivite ?? [];
    return activites.length > 0 ? activitesChart(activites.map((a) => ({ intitule: a.intitule, resultat: a.resultat }))) : null;
  });
  protected readonly hauteurActivites = computed(() => 24 + (this.donnees()?.accueil.parActivite.length ?? 0) * 40);

  /** Part du chiffre d'affaires qui reste en résultat, en % (rien sans chiffre d'affaires). */
  protected readonly marge = computed(() => {
    const a = this.donnees()?.accueil;
    return a && a.chiffreAffaires > 0 ? Math.round((a.resultat / a.chiffreAffaires) * 100) : null;
  });

  /** Le nombre de points qui attendent la comptable, pour la pastille de l'onglet. */
  protected readonly aVerifier = computed(() => {
    const v = this.donnees()?.aVerifier;
    if (!v) return 0;
    return (
      (v.brouillard.nombre > 0 ? 1 : 0) +
      (v.evenementsEnErreur > 0 ? 1 : 0) +
      (v.comptesSansRubrique > 0 ? 1 : 0) +
      (v.etatsJustes ? 0 : 1)
    );
  });

  ngOnInit(): void {
    const q = this.route.snapshot.queryParamMap;
    const vue = q.get('vue');
    if (VUES.some((v) => v.cle === vue)) this.vue.set(vue as Vue);
    this.api.exercices().subscribe({
      next: (exercices) => {
        this.exercices.set(exercices);
        if (exercices.length === 0) {
          this.loading.set(false);
          return;
        }
        const demande = exercices.find((e) => e.id === (q.get('exercice') ?? this.exerciceCourant.id()));
        this.exerciceId.set(demande?.id ?? null);
        this.charger();
      },
      error: (error: unknown) => {
        this.loading.set(false);
        this.notify.error(error, 'Chargement impossible');
      },
    });
  }

  protected choisirVue(vue: Vue): void {
    this.vue.set(vue);
    this.memoriser();
  }


  private memoriser(): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { exercice: this.exerciceId(), vue: this.vue() },
      replaceUrl: true,
    });
  }

  private charger(): void {
    this.memoriser();
    this.lecture.set(true);
    this.api.tableauDeBord(this.exerciceId()).subscribe({
      next: (d) => {
        this.donnees.set(d);
        this.exerciceId.set(d.periode.exercice.id);
        this.memoriser();
        this.loading.set(false);
        this.lecture.set(false);
      },
      error: (error: unknown) => {
        this.loading.set(false);
        this.lecture.set(false);
        this.notify.error(error, 'Chargement impossible');
      },
    });
  }
}
