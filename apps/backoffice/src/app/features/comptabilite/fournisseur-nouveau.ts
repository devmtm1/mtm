import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { LucideArrowLeft } from '@lucide/angular';
import type { AvecModifications } from '../../core/guards/modifications-non-enregistrees.guard';
import {
  ComptabiliteApiService,
  MODES_REGLEMENT,
  type ModeReglement,
} from '../../core/services/api/comptabilite-api.service';
import { NotificationService } from '../../shared/services/notification.service';

/**
 * Nouveau fournisseur, sur sa propre page : son compte tiers (FRS00012) est ouvert à l'enregistrement, et sa fiche
 * s'ouvre ensuite.
 */
@Component({
  selector: 'app-fournisseur-nouveau',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    LucideArrowLeft,
  ],
  template: `
    <div class="compta-page">
      <header class="page-header">
        <div>
          <a
            class="back-link"
            routerLink="/comptabilite/tiers"
            [queryParams]="{ type: 'fournisseur' }"
            ><svg lucideArrowLeft aria-hidden="true"></svg>Retour au plan tiers</a
          >
          <p class="eyebrow">Comptabilité</p>
          <h1 class="page-header__title">Nouveau fournisseur</h1>
          <p class="page-header__subtitle">
            Son compte tiers, avec un code FRS qui ne changera plus, est ouvert à l’enregistrement.
          </p>
        </div>
      </header>

      <form
        class="page-card formulaire-compte nouveau-fournisseur"
        [formGroup]="form"
        (ngSubmit)="creer()"
      >
        <h2>Le fournisseur</h2>
        <div class="formulaire-compte__grille">
          <mat-form-field
            appearance="outline"
            subscriptSizing="dynamic"
            class="formulaire-compte__large"
          >
            <mat-label>Nom ou raison sociale</mat-label>
            <input matInput formControlName="nom" maxlength="160" />
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>NINEA</mat-label>
            <input matInput formControlName="ninea" maxlength="30" />
            <mat-hint>Numéro d’identification fiscale, s’il est connu</mat-hint>
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>RCCM</mat-label>
            <input matInput formControlName="rccm" maxlength="40" />
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>Téléphone</mat-label>
            <input matInput formControlName="telephone" maxlength="40" />
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>E-mail</mat-label>
            <input matInput type="email" formControlName="email" maxlength="160" />
          </mat-form-field>
          <mat-form-field
            appearance="outline"
            subscriptSizing="dynamic"
            class="formulaire-compte__large"
          >
            <mat-label>Adresse</mat-label>
            <input matInput formControlName="adresse" maxlength="300" />
          </mat-form-field>
        </div>

        <h2>Règlement</h2>
        <div class="formulaire-compte__grille">
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>Délai de règlement</mat-label>
            <input
              matInput
              type="number"
              min="0"
              max="365"
              step="1"
              formControlName="delaiReglementJours"
            />
            <span matTextSuffix>jours</span>
            <mat-hint>Vide : à réception</mat-hint>
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>Mode de règlement habituel</mat-label>
            <mat-select formControlName="modeReglement">
              <mat-option [value]="null">Non précisé</mat-option>
              @for (m of modes; track m.valeur) {
                <mat-option [value]="m.valeur">{{ m.libelle }}</mat-option>
              }
            </mat-select>
          </mat-form-field>
        </div>

        <div class="formulaire-compte__actions">
          <a
            mat-stroked-button
            routerLink="/comptabilite/tiers"
            [queryParams]="{ type: 'fournisseur' }"
            >Annuler</a
          >
          <button mat-flat-button color="primary" type="submit" [disabled]="enregistrement()">
            Créer le fournisseur
          </button>
        </div>
      </form>
    </div>
  `,
  styleUrl: './comptabilite.scss',
  styles: `
    .nouveau-fournisseur {
      max-width: 760px;
    }
  `,
})
export class FournisseurNouveauPage implements AvecModifications {
  private readonly api = inject(ComptabiliteApiService);
  private readonly notify = inject(NotificationService);
  private readonly router = inject(Router);
  private readonly fb = inject(FormBuilder);

  protected readonly modes = MODES_REGLEMENT;
  protected readonly enregistrement = signal(false);
  protected readonly form = this.fb.group({
    nom: this.fb.nonNullable.control('', [Validators.required, Validators.minLength(2)]),
    ninea: this.fb.nonNullable.control(''),
    rccm: this.fb.nonNullable.control(''),
    telephone: this.fb.nonNullable.control(''),
    email: this.fb.nonNullable.control('', Validators.email),
    adresse: this.fb.nonNullable.control(''),
    delaiReglementJours: this.fb.control<number | null>(null, [
      Validators.min(0),
      Validators.max(365),
    ]),
    modeReglement: this.fb.control<ModeReglement | null>(null),
  });

  aDesModifications(): boolean {
    return this.form.dirty;
  }

  protected creer(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    this.enregistrement.set(true);
    this.api
      .creerFournisseur({
        nom: v.nom.trim(),
        ninea: v.ninea || null,
        rccm: v.rccm || null,
        telephone: v.telephone || null,
        email: v.email || null,
        adresse: v.adresse || null,
        delaiReglementJours: v.delaiReglementJours ?? null,
        modeReglement: v.modeReglement ?? null,
      })
      .subscribe({
        next: (tiers) => {
          this.form.markAsPristine();
          this.notify.success(`Fournisseur ${tiers.code} créé`);
          void this.router.navigate(['/comptabilite/tiers', tiers.code]);
        },
        error: (error: unknown) => {
          this.enregistrement.set(false);
          this.notify.error(error, 'Création impossible');
        },
      });
  }
}
