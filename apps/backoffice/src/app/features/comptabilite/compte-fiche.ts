import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { switchMap } from 'rxjs/operators';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import {
  LucideArrowLeft,
  LucideChevronRight,
  LucideMoon,
  LucidePlus,
  LucideSun,
  LucideTrash2,
} from '@lucide/angular';
import type { AvecModifications } from '../../core/guards/modifications-non-enregistrees.guard';
import {
  ComptabiliteApiService,
  NATURES_COMPTE,
  REPORTS_A_NOUVEAU,
  type CompteDetail,
  type NatureCompte,
  type ReportANouveau,
} from '../../core/services/api/comptabilite-api.service';
import { SessionService } from '../../core/services/session.service';
import { ConfirmService } from '../../shared/dialogs/confirm-dialog';
import { NotificationService } from '../../shared/services/notification.service';

export const LIBELLES_ORIGINE: Record<CompteDetail['origine'], string> = {
  syscohada: 'Plan SYSCOHADA de référence',
  import: 'Plan du cabinet (import)',
  saisie: 'Créé dans l’ERP',
};

/**
 * Fiche d'un compte du plan : son intitulé et ses réglages (nature, collectif, lettrable, report à nouveau, analytique), sa
 * place dans le plan et ses sous-comptes. Un compte qui ne sert plus se met en sommeil ; il ne se supprime que s'il n'a
 * jamais reçu d'écriture.
 */
@Component({
  selector: 'app-compte-fiche',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    LucideArrowLeft,
    LucideChevronRight,
    LucideMoon,
    LucidePlus,
    LucideSun,
    LucideTrash2,
  ],
  templateUrl: './compte-fiche.html',
  styleUrl: './comptabilite.scss',
})
export class CompteFichePage implements OnInit, AvecModifications {
  private readonly api = inject(ComptabiliteApiService);
  private readonly notify = inject(NotificationService);
  private readonly confirmer = inject(ConfirmService);
  private readonly session = inject(SessionService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly fb = inject(FormBuilder);

  protected readonly peutParametrer = this.session.hasPermission('comptabilite:administrer');
  protected readonly natures = NATURES_COMPTE;
  protected readonly reports = REPORTS_A_NOUVEAU;
  protected readonly origines = LIBELLES_ORIGINE;

  protected readonly loading = signal(true);
  protected readonly compte = signal<CompteDetail | null>(null);
  protected readonly occupe = signal(false);

  protected readonly form = this.fb.nonNullable.group({
    intitule: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(200)]],
    nature: ['aucune' as NatureCompte],
    reportANouveau: ['solde' as ReportANouveau],
    collectif: [false],
    lettrable: [false],
    analytiqueObligatoire: [false],
    /** Vide : la rubrique du référentiel. */
    rubrique: ['', [Validators.pattern(/^\s*[A-Za-z]{2}(\/[A-Za-z]{2})?\s*$/)]],
  });

  ngOnInit(): void {
    if (!this.peutParametrer) this.form.disable();
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const numero = params.get('numero') ?? '';
      this.loading.set(true);
      this.api.compte(numero).subscribe({
        next: (compte) => this.afficher(compte),
        error: (error: unknown) => {
          this.loading.set(false);
          this.notify.error(error, 'Compte introuvable');
          void this.router.navigate(['/comptabilite/plan']);
        },
      });
    });
  }

  aDesModifications(): boolean {
    return this.form.dirty;
  }

  protected aideReport(): string {
    return (
      this.reports.find((r) => r.valeur === this.form.controls.reportANouveau.value)?.aide ?? ''
    );
  }

  protected enregistrer(): void {
    const compte = this.compte();
    if (!compte || this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.occupe.set(true);
    const valeurs = this.form.getRawValue();
    this.api
      .modifierCompte(compte.numero, { ...valeurs, rubrique: valeurs.rubrique.trim().toUpperCase() })
      .subscribe({
      next: (modifie) => {
        this.notify.success(`Compte ${modifie.numero} enregistré`);
        this.afficher(modifie);
      },
      error: (error: unknown) => {
        this.occupe.set(false);
        this.notify.error(error, 'Enregistrement impossible');
      },
    });
  }

  protected basculerSommeil(): void {
    const compte = this.compte();
    if (!compte) return;
    const enSommeil = compte.statut === 'sommeil';
    const branche = compte.type === 'total';
    this.confirmer
      .ask({
        title: enSommeil
          ? `Réactiver le compte ${compte.numero}`
          : `Mettre le compte ${compte.numero} en sommeil`,
        message: enSommeil
          ? branche
            ? 'Le compte et tous ses sous-comptes seront de nouveau proposés à la saisie, ainsi que les comptes au-dessus de lui.'
            : 'Le compte sera de nouveau proposé à la saisie, ainsi que les comptes au-dessus de lui.'
          : branche
            ? 'Le compte et tous ses sous-comptes restent dans le plan avec leur historique, mais ils ne sont plus proposés à la saisie et disparaissent de la liste (sauf si vous affichez les comptes en sommeil).'
            : 'Le compte reste dans le plan avec son historique, mais il n’est plus proposé à la saisie et disparaît de la liste (sauf si vous affichez les comptes en sommeil).',
        confirmLabel: enSommeil ? 'Réactiver' : 'Mettre en sommeil',
        danger: false,
      })
      .subscribe((ok) => {
        if (!ok) return;
        this.occupe.set(true);
        this.api
          .changerStatutBranche(compte.numero, enSommeil ? 'actif' : 'sommeil')
          .pipe(switchMap(() => this.api.compte(compte.numero)))
          .subscribe({
            next: (modifie) => {
              this.notify.success(
                enSommeil
                  ? `Compte ${compte.numero} réactivé`
                  : `Compte ${compte.numero} mis en sommeil`,
              );
              this.afficher(modifie);
            },
            error: (error: unknown) => {
              this.occupe.set(false);
              this.notify.error(error, 'Changement impossible');
            },
          });
      });
  }

  protected supprimer(): void {
    const compte = this.compte();
    if (!compte) return;
    this.confirmer
      .ask({
        title: `Supprimer le compte ${compte.numero}`,
        message:
          'Le compte n’a jamais reçu d’écriture : il disparaît du plan. La suppression est inscrite dans l’historique.',
        confirmLabel: 'Supprimer',
        danger: true,
      })
      .subscribe((ok) => {
        if (!ok) return;
        this.occupe.set(true);
        this.api.supprimerCompte(compte.numero).subscribe({
          next: () => {
            this.notify.success(`Compte ${compte.numero} supprimé`);
            this.form.markAsPristine();
            void this.router.navigate(['/comptabilite/plan'], {
              queryParams: { classe: compte.classe },
            });
          },
          error: (error: unknown) => {
            this.occupe.set(false);
            this.notify.error(error, 'Suppression impossible');
          },
        });
      });
  }

  private afficher(compte: CompteDetail): void {
    this.compte.set(compte);
    this.form.reset({
      intitule: compte.intitule,
      nature: compte.nature,
      reportANouveau: compte.reportANouveau,
      collectif: compte.collectif,
      lettrable: compte.lettrable,
      analytiqueObligatoire: compte.analytiqueObligatoire,
      rubrique: compte.rubrique ?? '',
    });
    this.form.markAsPristine();
    this.occupe.set(false);
    this.loading.set(false);
  }
}
