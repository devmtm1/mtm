import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  LucideBookLock,
  LucideChevronRight,
  LucideCircleAlert,
  LucideCircleCheck,
  LucideCircleX,
  LucideLock,
  LucidePlus,
  LucideRefreshCw,
} from '@lucide/angular';
import { ExerciceCourantService } from '../../core/services/exercice-courant.service';
import {
  ComptabiliteApiService,
  type SituationClotureExercice,
} from '../../core/services/api/comptabilite-api.service';
import { SessionService } from '../../core/services/session.service';
import { ConfirmService } from '../../shared/dialogs/confirm-dialog';
import { NotificationService } from '../../shared/services/notification.service';
import { resultatEnClair } from './cloture-exercice.regles';
import { avancementCloture } from './cloture-mois.regles';
import { decouperLien, montantEtat } from './etats.regles';

/**
 * La clôture de l'exercice : le résultat de l'année, les régularisations de fin d'année (charges à payer, produits
 * constatés d'avance…), les contrôles à mettre au vert, puis la clôture, qui écrit les à-nouveaux de l'exercice suivant
 * et extourne les régularisations au 1er janvier. Une fois l'exercice clôturé, le résultat s'affecte après l'assemblée.
 */
@Component({
  selector: 'app-cloture-exercice',
  standalone: true,
  imports: [
    DatePipe,
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatSelectModule,
    LucideBookLock,
    LucideChevronRight,
    LucideCircleAlert,
    LucideCircleCheck,
    LucideCircleX,
    LucideLock,
    LucidePlus,
    LucideRefreshCw,
  ],
  templateUrl: './cloture-exercice.html',
  styleUrls: [
    './comptabilite.scss',
    './etats-comptables.scss',
    './cloture-mois.scss',
    './cloture-exercice.scss',
  ],
})
export class ClotureExercicePage implements OnInit {
  private readonly api = inject(ComptabiliteApiService);
  private readonly notify = inject(NotificationService);
  private readonly session = inject(SessionService);
  private readonly confirmer = inject(ConfirmService);
  private readonly route = inject(ActivatedRoute);
  private readonly exerciceCourant = inject(ExerciceCourantService);
  private readonly router = inject(Router);

  protected readonly peutCloturer = this.session.hasPermission('comptabilite:administrer');
  protected readonly peutSaisir = this.session.hasPermission('comptabilite:creer');

  protected readonly lien = decouperLien;
  protected readonly montant = (v: number) => montantEtat(v, false);
  protected readonly enClair = resultatEnClair;

  protected readonly loading = signal(true);
  protected readonly lecture = signal(false);
  protected readonly occupe = signal(false);
  protected readonly situation = signal<SituationClotureExercice | null>(null);

  protected readonly avancement = computed(() =>
    avancementCloture(this.situation()?.controles ?? [], 'l’exercice'),
  );
  protected readonly aValider = computed(
    () => this.situation()?.regularisations.filter((r) => r.statut === 'brouillard').length ?? 0,
  );

  ngOnInit(): void {
    // L'exercice de l'adresse, sinon celui choisi dans l'en-tête de l'espace.
    this.charger(this.route.snapshot.queryParamMap.get('exercice') ?? this.exerciceCourant.id());
  }


  protected actualiser(): void {
    this.charger(this.situation()?.exercice.id ?? null);
  }

  protected cloturer(): void {
    const s = this.situation();
    if (!s || !s.peutCloturer || !s.suivant) return;
    this.confirmer
      .ask({
        title: `Clôturer l’exercice ${s.exercice.code}`,
        message: `${resultatEnClair(s.resultat.resultat)}. La clôture écrit les à-nouveaux dans l’exercice ${s.suivant.code}, au ${this.jour(s.suivant.debut)}, et y extourne les régularisations. Ensuite, plus aucune écriture ne pourra être passée dans ${s.exercice.code}, et la clôture ne se défait pas.`,
        confirmLabel: 'Clôturer l’exercice',
        danger: true,
      })
      .subscribe((ok) => {
        if (!ok) return;
        this.occupe.set(true);
        this.api.cloturerExercice(s.exercice.id).subscribe({
          next: (r) => {
            this.occupe.set(false);
            this.notify.success(r.message);
            this.charger(s.exercice.id);
          },
          error: (error: unknown) => {
            this.occupe.set(false);
            this.notify.error(error, 'Clôture impossible');
            this.charger(s.exercice.id);
          },
        });
      });
  }

  private jour(iso: string): string {
    const [a, m, j] = iso.split('-');
    return `${j}/${m}/${a}`;
  }

  private charger(exerciceId: string | null): void {
    this.lecture.set(true);
    this.api.clotureExercice(exerciceId).subscribe({
      next: (s) => {
        this.situation.set(s);
        this.loading.set(false);
        this.lecture.set(false);
      },
      error: (error: unknown) => {
        this.loading.set(false);
        this.lecture.set(false);
        this.notify.error(error, 'Impossible de préparer la clôture');
      },
    });
  }
}
