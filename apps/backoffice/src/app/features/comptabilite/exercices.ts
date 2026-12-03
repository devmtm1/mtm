import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import {
  LucideCalendarCheck,
  LucideCalendarRange,
  LucideLock,
  LucideLockOpen,
  LucidePlus,
  LucideRotateCcw,
} from '@lucide/angular';
import {
  ComptabiliteApiService,
  type ExerciceComptable,
  type ExerciceResume,
  type PeriodeComptable,
} from '../../core/services/api/comptabilite-api.service';
import { SessionService } from '../../core/services/session.service';
import { ConfirmService } from '../../shared/dialogs/confirm-dialog';
import { JustificationDialog } from '../../shared/dialogs/justification-dialog';
import { NotificationService } from '../../shared/services/notification.service';

/** « 2026-03 » → « 2026-03-31 » : le dernier jour du mois choisi. */
export function dernierJour(mois: string): string {
  const [annee, m] = mois.split('-').map(Number);
  const jour = new Date(Date.UTC(annee, m, 0)).getUTCDate();
  return `${mois}-${String(jour).padStart(2, '0')}`;
}

/** « 2026-01-01 » → « 1er janvier 2026 » ; « 2026-12-31 » → « 31 décembre 2026 ». */
export function dateLongue(iso: string): string {
  const date = new Date(`${iso}T00:00:00Z`);
  const texte = date.toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
  return date.getUTCDate() === 1 ? texte.replace(/^1 /, '1er ') : texte;
}

/**
 * Exercices comptables et mois (SYSCOHADA) : un exercice va en principe du 1er janvier au 31 décembre et se découpe en
 * douze mois. Une écriture ne peut être passée que dans un mois ouvert ; un mois se clôture une fois terminé, dans l'ordre ;
 * seule la Direction rouvre le dernier mois clôturé, avec un motif.
 */
@Component({
  selector: 'app-exercices-comptables',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    LucideCalendarCheck,
    LucideCalendarRange,
    LucideLock,
    LucideLockOpen,
    LucidePlus,
    LucideRotateCcw,
  ],
  templateUrl: './exercices.html',
  styleUrl: './exercices.scss',
})
export class ExercicesComptablesPage implements OnInit {
  private readonly api = inject(ComptabiliteApiService);
  private readonly dialog = inject(MatDialog);
  private readonly notify = inject(NotificationService);
  private readonly confirmer = inject(ConfirmService);
  private readonly session = inject(SessionService);
  private readonly fb = inject(FormBuilder);

  protected readonly peutParametrer = this.session.hasPermission('comptabilite:administrer');
  protected readonly peutCloturer = this.session.hasPermission('comptabilite:valider');
  protected readonly peutRouvrir = this.session.hasPermission('comptabilite:rouvrir');

  protected readonly loading = signal(true);
  protected readonly exercices = signal<ExerciceResume[]>([]);
  protected readonly courant = signal<ExerciceComptable | null>(null);
  protected readonly occupe = signal<string | null>(null);
  protected readonly creation = signal(false);
  protected readonly enregistrement = signal(false);

  protected readonly form = this.fb.nonNullable.group({
    premierMois: ['', Validators.required],
    dernierMois: ['', Validators.required],
  });

  protected readonly moisClotures = computed(
    () => this.courant()?.periodes.filter((p) => p.statut === 'cloturee').length ?? 0,
  );
  /** Le prochain mois à clôturer : le seul bouton plein de l'écran. */
  protected readonly prochainACloturer = computed(
    () => this.courant()?.periodes.find((p) => p.peutEtreCloturee)?.id ?? null,
  );

  /** Le mois qui contient aujourd'hui, s'il est dans l'exercice affiché. */
  protected readonly moisEnCours = computed(() => {
    const aujourdhui = new Date().toISOString().slice(0, 10);
    return (
      this.courant()?.periodes.find(
        (p) => p.debut.slice(0, 10) <= aujourdhui && aujourdhui <= p.fin.slice(0, 10),
      )?.id ?? null
    );
  });
  protected readonly moisOuverts = computed(
    () => this.courant()?.periodes.filter((p) => p.statut !== 'cloturee').length ?? 0,
  );
  protected readonly avancement = computed(() => {
    const total = this.courant()?.periodes.length ?? 0;
    return total ? Math.round((this.moisClotures() / total) * 100) : 0;
  });
  /** Le nom du prochain mois à clôturer, pour l'en-tête. */
  protected readonly libelleProchain = computed(
    () => this.courant()?.periodes.find((p) => p.id === this.prochainACloturer())?.libelle ?? null,
  );

  protected readonly dateLongue = dateLongue;

  ngOnInit(): void {
    this.charger();
  }

  protected choisir(exercice: ExerciceResume): void {
    if (exercice.id === this.courant()?.id) return;
    this.api.exercice(exercice.id).subscribe({
      next: (detail) => this.courant.set(detail),
      error: (error: unknown) => this.notify.error(error, 'Impossible d’ouvrir cet exercice'),
    });
  }

  protected ouvrirCreation(): void {
    this.api.proposition().subscribe({
      next: (p) => {
        this.form.setValue({ premierMois: p.debut.slice(0, 7), dernierMois: p.fin.slice(0, 7) });
        this.creation.set(true);
      },
      error: (error: unknown) =>
        this.notify.error(error, 'Impossible de préparer le nouvel exercice'),
    });
  }

  protected creer(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { premierMois, dernierMois } = this.form.getRawValue();
    this.enregistrement.set(true);
    this.api.creerExercice(`${premierMois}-01`, dernierJour(dernierMois)).subscribe({
      next: (exercice) => {
        this.enregistrement.set(false);
        this.creation.set(false);
        this.form.markAsPristine();
        this.notify.success(`${exercice.libelle} créé : ${exercice.periodes.length} mois ouverts`);
        this.courant.set(exercice);
        this.charger(exercice.id);
      },
      error: (error: unknown) => {
        this.enregistrement.set(false);
        this.notify.error(error, 'Création impossible');
      },
    });
  }

  protected cloturer(periode: PeriodeComptable): void {
    this.confirmer
      .ask({
        title: `Clôturer ${periode.libelle}`,
        message:
          'Plus aucune écriture ne pourra être passée ni modifiée dans ce mois. S’il faut corriger ensuite, la Direction pourra le rouvrir en donnant un motif.',
        confirmLabel: 'Clôturer le mois',
        danger: false,
      })
      .subscribe((ok) => {
        if (!ok) return;
        this.occupe.set(periode.id);
        this.api.cloturerPeriode(periode.id).subscribe({
          next: (exercice) => this.apresAction(exercice, `${periode.libelle} est clôturé`),
          error: (error: unknown) => {
            this.occupe.set(null);
            this.notify.error(error, 'Clôture impossible');
          },
        });
      });
  }

  protected rouvrir(periode: PeriodeComptable): void {
    JustificationDialog.ask(this.dialog, {
      title: `Rouvrir ${periode.libelle}`,
      description:
        'Le mois acceptera de nouveau des écritures. Le motif est consigné dans l’historique des actions et reste affiché sur le mois.',
      confirmLabel: 'Rouvrir le mois',
    }).subscribe((motif) => {
      if (!motif) return;
      this.occupe.set(periode.id);
      this.api.rouvrirPeriode(periode.id, motif).subscribe({
        next: (exercice) => this.apresAction(exercice, `${periode.libelle} est rouvert`),
        error: (error: unknown) => {
          this.occupe.set(null);
          this.notify.error(error, 'Réouverture impossible');
        },
      });
    });
  }

  protected date(valeur: string | null): string {
    return valeur ? new Date(valeur).toLocaleDateString('fr-FR') : '';
  }

  private apresAction(exercice: ExerciceComptable, message: string): void {
    this.occupe.set(null);
    this.courant.set(exercice);
    this.notify.success(message);
    this.charger(exercice.id);
  }

  /** Recharge la liste ; garde l'exercice affiché, sinon ouvre celui du jour (ou le plus récent). */
  private charger(garder?: string): void {
    if (!this.chargementInitialFait) this.loading.set(true);
    this.api.exercices().subscribe({
      next: (liste) => {
        this.exercices.set(liste);
        const aujourdhui = new Date().toISOString().slice(0, 10);
        const cible =
          liste.find((e) => e.id === (garder ?? this.courant()?.id)) ??
          liste.find((e) => e.debut <= aujourdhui && aujourdhui <= e.fin) ??
          liste[0];
        if (cible && cible.id !== this.courant()?.id) {
          this.api.exercice(cible.id).subscribe({
            next: (detail) => {
              this.courant.set(detail);
              this.finChargement();
            },
            error: (error: unknown) => {
              this.finChargement();
              this.notify.error(error, 'Impossible d’ouvrir l’exercice');
            },
          });
        } else {
          this.finChargement();
        }
      },
      error: (error: unknown) => {
        this.finChargement();
        this.notify.error(error, 'Impossible de charger les exercices');
      },
    });
  }

  /** Le squelette ne s'affiche qu'au premier chargement : ensuite l'écran se met à jour en place. */
  private chargementInitialFait = false;

  private finChargement(): void {
    this.loading.set(false);
    this.chargementInitialFait = true;
  }
}
