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
  STATUTS_TERRAIN,
  type TerrainCoopAdmin,
  type TerrainCoopPayload,
} from '../../../core/services/api/cooperative-api.service';
import { SessionService } from '../../../core/services/session.service';
import { NotificationService } from '../../../shared/services/notification.service';

export interface TerrainEditorData {
  existant: TerrainCoopAdmin | null;
  ordreSuivant: number;
}

const entier = (valeur: unknown): number | null => {
  if (valeur === null || valeur === undefined || String(valeur).trim() === '') return null;
  const nombre = Number(String(valeur).replace(/\s/g, ''));
  return Number.isFinite(nombre) ? Math.round(nombre) : null;
};

/**
 * Création et mise à jour d'un terrain du catalogue coopératives. Prix et disponibilités ne sont jamais figés dans le
 * code du site : ils se changent ici. Seuls Titre Foncier et Bail sont proposés (politique commerciale de MTM).
 */
@Component({
  selector: 'app-terrain-coop-editor-dialog',
  standalone: true,
  imports: [ReactiveFormsModule, MatButtonModule, MatCheckboxModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatSelectModule],
  template: `
    <h2 mat-dialog-title>{{ editing ? 'Modifier le terrain' : 'Nouveau terrain pour les coopératives' }}</h2>
    <mat-dialog-content class="dialog-content" [formGroup]="form">
      <p class="dialog-intro">Une carte du catalogue « Nos terrains disponibles pour les coopératives ». Les photos s’ajoutent ensuite depuis la carte.</p>

      <mat-form-field appearance="outline" class="full-width">
        <mat-label>Nom du site</mat-label>
        <input matInput formControlName="nom" placeholder="Ex. Ndayane – Petite Côte" />
        @if (form.controls.nom.touched && form.controls.nom.invalid) {
          <mat-error>Le nom du site est obligatoire.</mat-error>
        }
      </mat-form-field>

      <div class="two-columns">
        <mat-form-field appearance="outline">
          <mat-label>Région</mat-label>
          <input matInput formControlName="region" placeholder="Thiès, Dakar…" />
          @if (form.controls.region.touched && form.controls.region.invalid) {
            <mat-error>La région est obligatoire (elle sert au filtre du site).</mat-error>
          }
        </mat-form-field>
        <mat-form-field appearance="outline">
          <mat-label>Localisation précise</mat-label>
          <input matInput formControlName="localisation" placeholder="Commune, repère…" />
        </mat-form-field>
      </div>

      <div class="two-columns">
        <mat-form-field appearance="outline">
          <mat-label>Document foncier</mat-label>
          <mat-select formControlName="typeDocument">
            <mat-option value="titre_foncier">Titre Foncier</mat-option>
            <mat-option value="bail">Bail</mat-option>
          </mat-select>
          <mat-hint>Seuls Titre Foncier et Bail figurent au catalogue.</mat-hint>
        </mat-form-field>
        <mat-form-field appearance="outline">
          <mat-label>Disponibilité</mat-label>
          <mat-select formControlName="statut">
            @for (statut of statuts; track statut.value) {
              <mat-option [value]="statut.value">{{ statut.label }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
      </div>

      <div class="two-columns">
        <mat-form-field appearance="outline">
          <mat-label>Superficie par parcelle (m²)</mat-label>
          <input matInput type="number" min="1" formControlName="superficieParcelle" />
          @if (form.controls.superficieParcelle.touched && form.controls.superficieParcelle.invalid) {
            <mat-error>Indiquez la superficie d’une parcelle.</mat-error>
          }
        </mat-form-field>
        <mat-form-field appearance="outline">
          <mat-label>Superficie totale disponible (m²)</mat-label>
          <input matInput type="number" min="1" formControlName="superficieTotale" />
          <mat-hint>Facultatif, si connue.</mat-hint>
        </mat-form-field>
      </div>

      <div class="two-columns">
        <mat-form-field appearance="outline">
          <mat-label>Prix indicatif par parcelle (FCFA)</mat-label>
          <input matInput type="number" min="0" step="100000" formControlName="prixIndicatif" />
          <mat-hint>Vide : le site affiche « Prix sur demande ».</mat-hint>
        </mat-form-field>
        <mat-form-field appearance="outline">
          <mat-label>Parcelles disponibles</mat-label>
          <input matInput type="number" min="0" formControlName="nombreParcelles" />
        </mat-form-field>
      </div>

      <mat-form-field appearance="outline" class="full-width">
        <mat-label>Modalités de paiement</mat-label>
        <textarea matInput rows="2" formControlName="modalitesPaiement"></textarea>
        <mat-hint>À remplir seulement une fois validées par la Direction : elles s’affichent telles quelles.</mat-hint>
      </mat-form-field>

      <mat-form-field appearance="outline" class="full-width">
        <mat-label>Description du site</mat-label>
        <textarea matInput rows="4" formControlName="description" placeholder="Accès, viabilisation, environnement…"></textarea>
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
export class TerrainEditorDialog {
  private readonly api = inject(CooperativeApiService);
  private readonly dialogRef = inject(MatDialogRef<TerrainEditorDialog>);
  private readonly notify = inject(NotificationService);
  private readonly session = inject(SessionService);
  protected readonly data = inject<TerrainEditorData>(MAT_DIALOG_DATA);

  protected readonly statuts = STATUTS_TERRAIN;
  protected readonly editing = !!this.data.existant;
  protected readonly canPublish = this.session.hasPermission('content:publier');
  protected readonly saving = signal(false);

  private readonly e = this.data.existant;
  protected readonly form = inject(FormBuilder).nonNullable.group({
    nom: [this.e?.nom ?? '', [Validators.required, Validators.maxLength(200)]],
    region: [this.e?.region ?? '', [Validators.required, Validators.minLength(2)]],
    localisation: [this.e?.localisation ?? ''],
    typeDocument: [this.e?.typeDocument ?? 'titre_foncier', Validators.required],
    statut: [this.e?.statut ?? 'disponible', Validators.required],
    superficieParcelle: [this.e?.superficieParcelle?.toString() ?? '', [Validators.required, Validators.min(1)]],
    superficieTotale: [this.e?.superficieTotale?.toString() ?? ''],
    prixIndicatif: [this.e?.prixIndicatif?.toString() ?? ''],
    nombreParcelles: [this.e?.nombreParcelles?.toString() ?? ''],
    modalitesPaiement: [this.e?.modalitesPaiement ?? '', Validators.maxLength(2000)],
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
    const payload: TerrainCoopPayload = {
      nom: v.nom.trim(),
      region: v.region.trim(),
      localisation: v.localisation.trim() || null,
      typeDocument: v.typeDocument,
      statut: v.statut,
      superficieParcelle: entier(v.superficieParcelle) ?? 0,
      superficieTotale: entier(v.superficieTotale),
      prixIndicatif: entier(v.prixIndicatif),
      nombreParcelles: entier(v.nombreParcelles),
      modalitesPaiement: v.modalitesPaiement.trim() || null,
      description: v.description.trim() || null,
      ordre: Number(v.ordre) || 0,
    };
    this.saving.set(true);
    const requete$: Observable<TerrainCoopAdmin> = this.e
      ? this.api.modifierTerrain(this.e.id, payload)
      : this.api.creerTerrain({ ...payload, isActive: this.canPublish && v.isActive });
    requete$.subscribe({
      next: () => {
        this.saving.set(false);
        this.notify.success(this.e ? 'Terrain mis à jour' : 'Terrain créé — ajoutez ses photos puis publiez-le');
        this.dialogRef.close(true);
      },
      error: (error: unknown) => {
        this.saving.set(false);
        this.notify.error(error, 'Impossible d’enregistrer ce terrain');
      },
    });
  }

  static open(dialog: MatDialog, data: TerrainEditorData): Observable<boolean | undefined> {
    return dialog.open(TerrainEditorDialog, { width: '680px', maxWidth: 'calc(100vw - 32px)', data }).afterClosed();
  }
}
