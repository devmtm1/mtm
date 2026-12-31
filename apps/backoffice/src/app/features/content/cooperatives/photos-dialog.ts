import { Component, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatTooltipModule } from '@angular/material/tooltip';
import { LucideImage, LucideStar, LucideTrash2, LucideUpload } from '@lucide/angular';
import type { Observable } from 'rxjs';
import {
  CooperativeApiService,
  type CibleCoop,
  type PhotoCoop,
  type RealisationCoopAdmin,
  type TerrainCoopAdmin,
} from '../../../core/services/api/cooperative-api.service';
import { ConfirmService } from '../../../shared/dialogs/confirm-dialog';
import { NotificationService } from '../../../shared/services/notification.service';

export interface PhotosDialogData {
  cible: CibleCoop;
  id: string;
  nom: string;
  photos: PhotoCoop[];
  /** Réalisation : le logo de l'organisation se gère dans la même fenêtre. */
  logoUrl?: string | null;
}

const MAX_PHOTOS = 10;

/**
 * Galerie d'une fiche (terrain ou réalisation) : ajout de plusieurs photos d'un coup, légende (texte alternatif lu
 * par les moteurs de recherche et les lecteurs d'écran), choix de la couverture, suppression ; et le logo pour une
 * réalisation. Chaque action part tout de suite : rien à enregistrer en fermant.
 */
@Component({
  selector: 'app-coop-photos-dialog',
  standalone: true,
  imports: [MatButtonModule, MatDialogModule, MatTooltipModule, LucideImage, LucideStar, LucideTrash2, LucideUpload],
  template: `
    <h2 mat-dialog-title>Photos — {{ data.nom }}</h2>
    <mat-dialog-content class="dialog-content">
      @if (data.cible === 'realisations') {
        <div class="logo-row">
          @if (logoUrl()) {
            <img [src]="logoUrl()" alt="Logo actuel" />
          }
          <label class="upload-zone">
            <svg lucideUpload aria-hidden="true"></svg>{{ logoUrl() ? 'Remplacer le logo' : 'Ajouter le logo de l’organisation' }}
            <input type="file" accept="image/jpeg,image/png,image/webp" (change)="envoyerLogo($event)" />
          </label>
          @if (logoUrl()) {
            <button mat-button type="button" (click)="retirerLogo()">Retirer</button>
          }
        </div>
      }

      <p class="hint">
        {{ photos().length }} / {{ max }} photos. La première (étoile) sert de couverture sur la carte et la fiche PDF.
        Une légende décrit la photo (« Remise des parcelles », « Travaux de viabilisation »…).
      </p>
      @if (photos().length < max) {
        <label class="upload-zone" [class.is-busy]="envoi()">
          <svg lucideUpload aria-hidden="true"></svg>{{ envoi() ? 'Envoi en cours…' : 'Ajouter des photos' }}
          <input type="file" accept="image/jpeg,image/png,image/webp" multiple [disabled]="envoi()" (change)="ajouter($event)" />
        </label>
      }

      @if (photos().length === 0) {
        <p class="hint"><svg lucideImage aria-hidden="true" style="width: 14px; height: 14px"></svg> Aucune photo : le site affiche « Photos à venir ».</p>
      } @else {
        <ul class="photos">
          @for (photo of photos(); track photo.id; let premiere = $first) {
            <li class="photo" [class.is-couverture]="premiere" [class.is-busy]="busyId() === photo.id">
              <img [src]="photo.url" [alt]="photo.legende || 'Photo ' + data.nom" loading="lazy" />
              <input
                type="text"
                maxlength="200"
                placeholder="Légende (facultatif)"
                [value]="photo.legende ?? ''"
                (change)="legender(photo, $any($event.target).value)"
                aria-label="Légende de la photo"
              />
              <div class="photo__actions">
                @if (premiere) {
                  <span class="photo__badge">Couverture</span>
                } @else {
                  <button mat-icon-button type="button" matTooltip="Mettre en couverture" aria-label="Mettre en couverture" (click)="couverture(photo)">
                    <svg lucideStar aria-hidden="true"></svg>
                  </button>
                }
                <span class="photo__spacer"></span>
                <button mat-icon-button type="button" matTooltip="Supprimer" aria-label="Supprimer la photo" (click)="supprimer(photo)">
                  <svg lucideTrash2 aria-hidden="true"></svg>
                </button>
              </div>
            </li>
          }
        </ul>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-flat-button color="primary" type="button" [mat-dialog-close]="modifie">Fermer</button>
    </mat-dialog-actions>
  `,
  styleUrl: './coop-dialog.scss',
})
export class PhotosDialog {
  private readonly api = inject(CooperativeApiService);
  private readonly notify = inject(NotificationService);
  private readonly confirmer = inject(ConfirmService);
  protected readonly data = inject<PhotosDialogData>(MAT_DIALOG_DATA);

  protected readonly max = MAX_PHOTOS;
  protected readonly photos = signal<PhotoCoop[]>(this.data.photos);
  protected readonly logoUrl = signal<string | null>(this.data.logoUrl ?? null);
  protected readonly envoi = signal(false);
  protected readonly busyId = signal<string | null>(null);
  /** La liste derrière se recharge en fermant, seulement si quelque chose a changé. */
  protected modifie = false;

  protected ajouter(event: Event): void {
    const input = event.target as HTMLInputElement;
    const fichiers = Array.from(input.files ?? []);
    input.value = '';
    if (fichiers.length === 0) return;
    const place = MAX_PHOTOS - this.photos().length;
    if (fichiers.length > place) {
      this.notify.error(null, `Encore ${place} photo${place > 1 ? 's' : ''} au plus pour cette fiche.`);
      return;
    }
    this.envoi.set(true);
    this.api.ajouterPhotos(this.data.cible, this.data.id, fichiers).subscribe({
      next: ({ ajoutees }) => {
        this.envoi.set(false);
        this.notify.success(`${ajoutees} photo${ajoutees > 1 ? 's' : ''} ajoutée${ajoutees > 1 ? 's' : ''}`);
        this.recharger();
      },
      error: (error: unknown) => {
        this.envoi.set(false);
        this.notify.error(error, 'Impossible d’envoyer ces photos (JPG, PNG ou WebP, 10 Mo au plus)');
      },
    });
  }

  protected legender(photo: PhotoCoop, legende: string): void {
    this.api.legendePhoto(photo.id, legende.trim()).subscribe({
      next: () => {
        this.modifie = true;
        this.photos.update((liste) => liste.map((p) => (p.id === photo.id ? { ...p, legende: legende.trim() || null } : p)));
      },
      error: (error: unknown) => this.notify.error(error, 'Légende non enregistrée'),
    });
  }

  protected couverture(photo: PhotoCoop): void {
    this.busyId.set(photo.id);
    this.api.photoEnCouverture(photo.id).subscribe({
      next: () => {
        this.busyId.set(null);
        this.modifie = true;
        this.photos.update((liste) => [photo, ...liste.filter((p) => p.id !== photo.id)]);
      },
      error: (error: unknown) => {
        this.busyId.set(null);
        this.notify.error(error, 'Impossible de changer la couverture');
      },
    });
  }

  protected supprimer(photo: PhotoCoop): void {
    this.confirmer.ask('Supprimer cette photo ? Elle disparaît aussi du site.').subscribe((ok) => {
      if (!ok) return;
      this.busyId.set(photo.id);
      this.api.supprimerPhoto(photo.id).subscribe({
        next: () => {
          this.busyId.set(null);
          this.modifie = true;
          this.photos.update((liste) => liste.filter((p) => p.id !== photo.id));
        },
        error: (error: unknown) => {
          this.busyId.set(null);
          this.notify.error(error, 'Impossible de supprimer cette photo');
        },
      });
    });
  }

  protected envoyerLogo(event: Event): void {
    const input = event.target as HTMLInputElement;
    const fichier = input.files?.[0];
    input.value = '';
    if (!fichier) return;
    this.api.envoyerLogo(this.data.id, fichier).subscribe({
      next: () => {
        this.notify.success('Logo enregistré');
        this.recharger();
      },
      error: (error: unknown) => this.notify.error(error, 'Impossible d’envoyer ce logo'),
    });
  }

  protected retirerLogo(): void {
    this.api.retirerLogo(this.data.id).subscribe({
      next: () => {
        this.modifie = true;
        this.logoUrl.set(null);
      },
      error: (error: unknown) => this.notify.error(error, 'Impossible de retirer le logo'),
    });
  }

  /** Après un envoi, on relit la fiche pour obtenir les adresses des nouvelles photos. */
  private recharger(): void {
    this.modifie = true;
    const liste$: Observable<(TerrainCoopAdmin | RealisationCoopAdmin)[]> =
      this.data.cible === 'terrains' ? this.api.terrains() : this.api.realisations();
    liste$.subscribe((fiches) => {
      const fiche = fiches.find((f) => f.id === this.data.id);
      if (!fiche) return;
      this.photos.set(fiche.photos);
      if ('logoUrl' in fiche) this.logoUrl.set(fiche.logoUrl);
    });
  }

  static open(dialog: MatDialog, data: PhotosDialogData): Observable<boolean | undefined> {
    return dialog.open(PhotosDialog, { width: '760px', maxWidth: 'calc(100vw - 32px)', data }).afterClosed();
  }
}
