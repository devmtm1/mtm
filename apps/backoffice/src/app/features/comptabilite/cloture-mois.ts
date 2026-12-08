import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  LucideCalendarCheck,
  LucideChevronRight,
  LucideCircleAlert,
  LucideCircleCheck,
  LucideCircleX,
  LucideLock,
  LucideRefreshCw,
  LucideRotateCcw,
} from '@lucide/angular';
import type { AvecModifications } from '../../core/guards/modifications-non-enregistrees.guard';
import {
  ComptabiliteApiService,
  type SituationClotureMois,
} from '../../core/services/api/comptabilite-api.service';
import { SessionService } from '../../core/services/session.service';
import { ConfirmService } from '../../shared/dialogs/confirm-dialog';
import { NotificationService } from '../../shared/services/notification.service';
import { avancementCloture } from './cloture-mois.regles';
import { decouperLien } from './etats.regles';

/**
 * La clôture du mois : la liste des contrôles à mettre au vert (rien au brouillard, opérations de l'ERP passées, caisses
 * clôturées, banques rapprochées, dotations et TVA passées, comptes des propriétaires justes), chacun avec la page où le
 * régler, puis la fermeture du mois. Un mois clôturé se rouvre ici, avec un motif.
 */
@Component({
  selector: 'app-cloture-mois',
  standalone: true,
  imports: [
    DatePipe,
    FormsModule,
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    LucideCalendarCheck,
    LucideChevronRight,
    LucideCircleAlert,
    LucideCircleCheck,
    LucideCircleX,
    LucideLock,
    LucideRefreshCw,
    LucideRotateCcw,
  ],
  templateUrl: './cloture-mois.html',
  styleUrls: ['./comptabilite.scss', './etats-comptables.scss', './cloture-mois.scss'],
})
export class ClotureMoisPage implements OnInit, AvecModifications {
  private readonly api = inject(ComptabiliteApiService);
  private readonly notify = inject(NotificationService);
  private readonly session = inject(SessionService);
  private readonly confirmer = inject(ConfirmService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  protected readonly peutCloturer = this.session.hasPermission('comptabilite:valider');
  protected readonly peutRouvrir = this.session.hasPermission('comptabilite:rouvrir');

  /** Un lien de l'API coupé en chemin et paramètres (« /comptabilite/tva?mois=2026-11 »). */
  protected readonly lien = decouperLien;

  protected readonly loading = signal(true);
  protected readonly lecture = signal(false);
  protected readonly occupe = signal(false);
  protected readonly situation = signal<SituationClotureMois | null>(null);
  protected readonly motif = signal('');

  protected readonly avancement = computed(() =>
    avancementCloture(this.situation()?.controles ?? []),
  );

  ngOnInit(): void {
    this.charger(this.route.snapshot.queryParamMap.get('periode'));
  }

  aDesModifications(): boolean {
    return !!this.motif().trim();
  }

  protected changerMois(periodeId: string): void {
    this.motif.set('');
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { periode: periodeId },
      replaceUrl: true,
    });
    this.charger(periodeId);
  }

  protected actualiser(): void {
    this.charger(this.situation()?.periode.id ?? null);
  }

  protected cloturer(): void {
    const s = this.situation();
    if (!s || !s.peutFermer) return;
    this.confirmer
      .ask({
        title: `Clôturer ${s.periode.libelle}`,
        message:
          'Tous les contrôles sont au vert. Plus aucune écriture ne pourra être passée ni modifiée dans ce mois ; ses soldes sont gardés pour les états. S’il faut corriger ensuite, la Direction pourra le rouvrir en donnant un motif.',
        confirmLabel: 'Clôturer le mois',
        danger: false,
      })
      .subscribe((ok) => {
        if (!ok) return;
        this.occupe.set(true);
        this.api.cloturerPeriode(s.periode.id).subscribe({
          next: () => {
            this.occupe.set(false);
            this.notify.success(`${s.periode.libelle} est clôturé`);
            this.charger(s.periode.id);
          },
          error: (error: unknown) => {
            this.occupe.set(false);
            this.notify.error(error, 'Clôture impossible');
            this.charger(s.periode.id);
          },
        });
      });
  }

  protected rouvrir(): void {
    const s = this.situation();
    const motif = this.motif().trim();
    if (!s || !motif) return;
    this.occupe.set(true);
    this.api.rouvrirPeriode(s.periode.id, motif).subscribe({
      next: () => {
        this.occupe.set(false);
        this.motif.set('');
        this.notify.success(`${s.periode.libelle} est rouvert`);
        this.charger(s.periode.id);
      },
      error: (error: unknown) => {
        this.occupe.set(false);
        this.notify.error(error, 'Réouverture impossible');
      },
    });
  }

  private charger(periodeId: string | null): void {
    this.lecture.set(true);
    this.api.clotureMois(periodeId).subscribe({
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
