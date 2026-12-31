import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { LucideMail, LucideMessageCircle, LucidePhone } from '@lucide/angular';
import type { Observable } from 'rxjs';
import {
  CooperativeApiService,
  LIBELLES_DOCUMENT,
  STATUTS_DEMANDE,
  type DemandeCoop,
  type StatutDemandeCoop,
} from '../../../core/services/api/cooperative-api.service';
import { SessionService } from '../../../core/services/session.service';
import { NotificationService } from '../../../shared/services/notification.service';

/** Une demande de partenariat en entier, avec son suivi (statut et note interne, jamais vus par le demandeur). */
@Component({
  selector: 'app-coop-demande-dialog',
  standalone: true,
  imports: [DatePipe, DecimalPipe, FormsModule, MatButtonModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatSelectModule, LucideMail, LucideMessageCircle, LucidePhone],
  template: `
    <h2 mat-dialog-title>{{ d.nomCooperative }}</h2>
    <mat-dialog-content class="dialog-content">
      <p class="hint">Reçue le {{ d.createdAt | date: 'd MMMM yyyy à HH:mm' }} · consentement donné le {{ d.consentementLe | date: 'd MMMM yyyy' }}</p>
      <div class="logo-row">
        <a mat-stroked-button [href]="'tel:' + d.telephone"><svg class="btn-icon" lucidePhone aria-hidden="true"></svg>{{ d.telephone }}</a>
        <a mat-stroked-button [href]="whatsapp" target="_blank" rel="noopener"><svg class="btn-icon" lucideMessageCircle aria-hidden="true"></svg>WhatsApp</a>
        <a mat-stroked-button [href]="'mailto:' + d.email"><svg class="btn-icon" lucideMail aria-hidden="true"></svg>{{ d.email }}</a>
      </div>
      <dl class="demande">
        <dt>Représentant</dt>
        <dd>{{ d.nomRepresentant }} — {{ d.fonction }}</dd>
        @if (d.offer) {
          <dt>Terrain demandé</dt>
          <dd>{{ d.offer.nom }}</dd>
        }
        @if (d.region) {
          <dt>Région souhaitée</dt>
          <dd>{{ d.region }}</dd>
        }
        @if (d.nombreMembres) {
          <dt>Membres</dt>
          <dd>{{ d.nombreMembres | number: '1.0-0' : 'fr' }}</dd>
        }
        @if (d.nombreParcelles) {
          <dt>Parcelles recherchées</dt>
          <dd>{{ d.nombreParcelles | number: '1.0-0' : 'fr' }}</dd>
        }
        @if (d.superficieSouhaitee) {
          <dt>Superficie par parcelle</dt>
          <dd>{{ d.superficieSouhaitee }}</dd>
        }
        @if (d.budgetParMembre !== null) {
          <dt>Budget par membre</dt>
          <dd>{{ +d.budgetParMembre | number: '1.0-0' : 'fr' }} FCFA</dd>
        }
        @if (d.typeTitre) {
          <dt>Titre souhaité</dt>
          <dd>{{ documents[d.typeTitre] }}</dd>
        }
        @if (d.delai) {
          <dt>Délai</dt>
          <dd>{{ d.delai }}</dd>
        }
        @if (d.informations) {
          <dt>Informations</dt>
          <dd>{{ d.informations }}</dd>
        }
      </dl>

      @if (peutModifier) {
        <mat-form-field appearance="outline" class="full-width">
          <mat-label>Statut du suivi</mat-label>
          <mat-select [(ngModel)]="statut">
            @for (s of statuts; track s.value) {
              <mat-option [value]="s.value">{{ s.label }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
        <mat-form-field appearance="outline" class="full-width">
          <mat-label>Note interne</mat-label>
          <textarea matInput rows="3" maxlength="3000" [(ngModel)]="note" placeholder="Rappelé le…, sites proposés, prochaine étape…"></textarea>
          <mat-hint>Visible seulement de l’équipe MTM.</mat-hint>
        </mat-form-field>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-stroked-button type="button" mat-dialog-close>{{ peutModifier ? 'Annuler' : 'Fermer' }}</button>
      @if (peutModifier) {
        <button mat-flat-button color="primary" type="button" [disabled]="saving()" (click)="enregistrer()">
          {{ saving() ? 'Enregistrement…' : 'Enregistrer' }}
        </button>
      }
    </mat-dialog-actions>
  `,
  styleUrl: './coop-dialog.scss',
})
export class DemandeDialog {
  private readonly api = inject(CooperativeApiService);
  private readonly dialogRef = inject(MatDialogRef<DemandeDialog>);
  private readonly notify = inject(NotificationService);
  protected readonly d = inject<DemandeCoop>(MAT_DIALOG_DATA);
  protected readonly peutModifier = inject(SessionService).hasPermission('contact:modifier');

  protected readonly statuts = STATUTS_DEMANDE;
  protected readonly documents = LIBELLES_DOCUMENT;
  protected readonly saving = signal(false);
  protected statut: StatutDemandeCoop = this.d.statut === 'nouvelle' ? 'en_cours' : this.d.statut;
  protected note = this.d.noteInterne ?? '';
  protected readonly whatsapp = `https://wa.me/${this.d.telephone.replace(/[^\d]/g, '')}`;

  protected enregistrer(): void {
    this.saving.set(true);
    this.api.modifierDemande(this.d.id, { statut: this.statut, noteInterne: this.note }).subscribe({
      next: () => {
        this.saving.set(false);
        this.notify.success('Suivi enregistré');
        this.dialogRef.close(true);
      },
      error: (error: unknown) => {
        this.saving.set(false);
        this.notify.error(error, 'Impossible d’enregistrer le suivi');
      },
    });
  }

  static open(dialog: MatDialog, demande: DemandeCoop): Observable<boolean | undefined> {
    return dialog.open(DemandeDialog, { width: '640px', maxWidth: 'calc(100vw - 32px)', data: demande }).afterClosed();
  }
}
