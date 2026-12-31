import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import type { Observable } from 'rxjs';
import {
  CooperativeApiService,
  STATUTS_REALISATION,
  type RealisationCoopAdmin,
  type RealisationCoopPayload,
} from '../../../core/services/api/cooperative-api.service';
import { SessionService } from '../../../core/services/session.service';
import { NotificationService } from '../../../shared/services/notification.service';

export interface RealisationEditorData {
  existant: RealisationCoopAdmin | null;
  ordreSuivant: number;
}

const entierOuNul = (valeur: unknown): number | null => {
  if (valeur === null || valeur === undefined || String(valeur).trim() === '') return null;
  const nombre = Number(valeur);
  return Number.isFinite(nombre) ? Math.round(nombre) : null;
};

/** Une coopérative réellement accompagnée par MTM : aucun nom ni chiffre fictif ne doit être publié. */
@Component({
  selector: 'app-realisation-coop-editor-dialog',
  standalone: true,
  imports: [ReactiveFormsModule, MatButtonModule, MatCheckboxModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatSelectModule],
  template: `
    <h2 mat-dialog-title>{{ editing ? 'Modifier la réalisation' : 'Nouvelle réalisation avec une coopérative' }}</h2>
    <mat-dialog-content class="dialog-content" [formGroup]="form">
      <p class="dialog-intro">
        Seulement des coopératives et organisations avec lesquelles MTM a réellement travaillé, avec leur accord pour
        apparaître sur le site. Le logo et les photos s’ajoutent ensuite depuis la carte.
      </p>

      <mat-form-field appearance="outline" class="full-width">
        <mat-label>Nom de la coopérative ou de l’organisation</mat-label>
        <input matInput formControlName="nom" />
        @if (form.controls.nom.touched && form.controls.nom.invalid) {
          <mat-error>Le nom est obligatoire.</mat-error>
        }
      </mat-form-field>

      <div class="two-columns">
        <mat-form-field appearance="outline">
          <mat-label>Localisation du projet</mat-label>
          <input matInput formControlName="localisation" placeholder="Diender, Kounoune…" />
        </mat-form-field>
        <mat-form-field appearance="outline">
          <mat-label>Année de collaboration</mat-label>
          <input matInput type="number" min="1950" max="2100" formControlName="annee" />
        </mat-form-field>
      </div>

      <div class="two-columns">
        <mat-form-field appearance="outline">
          <mat-label>Nombre de parcelles</mat-label>
          <input matInput type="number" min="1" formControlName="nombreParcelles" />
        </mat-form-field>
        <mat-form-field appearance="outline">
          <mat-label>Superficie des parcelles</mat-label>
          <input matInput formControlName="surfaceParcelle" placeholder="Ex. 300 m²" />
        </mat-form-field>
      </div>

      <mat-form-field appearance="outline" class="full-width">
        <mat-label>Statut du projet</mat-label>
        <mat-select formControlName="statut">
          @for (statut of statuts; track statut.value) {
            <mat-option [value]="statut.value">{{ statut.label }}</mat-option>
          }
        </mat-select>
      </mat-form-field>

      <mat-form-field appearance="outline" class="full-width">
        <mat-label>Mission réalisée</mat-label>
        <textarea matInput rows="5" formControlName="description" placeholder="Recherche du site, vérifications, remise des parcelles…"></textarea>
      </mat-form-field>

      <mat-form-field appearance="outline" class="order-field">
        <mat-label>Ordre d’affichage</mat-label>
        <input matInput type="number" min="0" formControlName="ordre" />
      </mat-form-field>

      @if (canPublish && !editing) {
        <mat-checkbox formControlName="isActive">Publier tout de suite sur le site</mat-checkbox>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-stroked-button type="button" mat-dialog-close>Annuler</button>
      <button mat-flat-button color="primary" type="button" [disabled]="saving()" (click)="submit()">
        {{ saving() ? 'Enregistrement…' : editing ? 'Enregistrer' : 'Créer' }}
      </button>
    </mat-dialog-actions>
  `,
  styleUrl: './coop-dialog.scss',
})
export class RealisationEditorDialog {
  private readonly api = inject(CooperativeApiService);
  private readonly dialogRef = inject(MatDialogRef<RealisationEditorDialog>);
  private readonly notify = inject(NotificationService);
  private readonly session = inject(SessionService);
  protected readonly data = inject<RealisationEditorData>(MAT_DIALOG_DATA);

  protected readonly statuts = STATUTS_REALISATION;
  protected readonly editing = !!this.data.existant;
  protected readonly canPublish = this.session.hasPermission('content:publier');
  protected readonly saving = signal(false);

  private readonly e = this.data.existant;
  protected readonly form = inject(FormBuilder).nonNullable.group({
    nom: [this.e?.nom ?? '', [Validators.required, Validators.maxLength(200)]],
    localisation: [this.e?.localisation ?? ''],
    annee: [this.e?.annee?.toString() ?? ''],
    nombreParcelles: [this.e?.nombreParcelles?.toString() ?? ''],
    surfaceParcelle: [this.e?.surfaceParcelle ?? '', Validators.maxLength(100)],
    statut: [this.e?.statut ?? 'livre'],
    description: [this.e?.description ?? '', Validators.maxLength(5000)],
    ordre: [this.e?.ordre ?? this.data.ordreSuivant, Validators.min(0)],
    isActive: [false],
  });

  protected submit(): void {
    if (this.form.invalid || this.saving()) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    const payload: RealisationCoopPayload = {
      nom: v.nom.trim(),
      localisation: v.localisation.trim() || null,
      annee: entierOuNul(v.annee),
      nombreParcelles: entierOuNul(v.nombreParcelles),
      surfaceParcelle: v.surfaceParcelle.trim() || null,
      statut: v.statut,
      description: v.description.trim() || null,
      ordre: Number(v.ordre) || 0,
    };
    this.saving.set(true);
    const requete$: Observable<RealisationCoopAdmin> = this.e
      ? this.api.modifierRealisation(this.e.id, payload)
      : this.api.creerRealisation({ ...payload, isActive: this.canPublish && v.isActive });
    requete$.subscribe({
      next: () => {
        this.saving.set(false);
        this.notify.success(this.e ? 'Réalisation mise à jour' : 'Réalisation créée — ajoutez logo et photos puis publiez-la');
        this.dialogRef.close(true);
      },
      error: (error: unknown) => {
        this.saving.set(false);
        this.notify.error(error, 'Impossible d’enregistrer cette réalisation');
      },
    });
  }

  static open(dialog: MatDialog, data: RealisationEditorData): Observable<boolean | undefined> {
    return dialog.open(RealisationEditorDialog, { width: '640px', maxWidth: 'calc(100vw - 32px)', data }).afterClosed();
  }
}
