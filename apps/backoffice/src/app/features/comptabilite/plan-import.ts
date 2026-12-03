import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { LucideArrowLeft, LucideFileSpreadsheet } from '@lucide/angular';
import {
  ComptabiliteApiService,
  type RapportImportPlan,
} from '../../core/services/api/comptabilite-api.service';
import { NotificationService } from '../../shared/services/notification.service';

/** Au-delà, l'aperçu se limite aux premières lignes : le total reste affiché. */
const LIGNES_APERCU = 200;

/**
 * Import du plan comptable du cabinet (export Sage, tableau Excel ou CSV). Deux temps : l'aperçu montre ce qui serait créé,
 * ce qui existe déjà et les intitulés qui diffèrent, sans rien écrire ; puis l'import applique. Rejouer le même fichier ne
 * crée rien de plus, et un intitulé existant n'est remplacé que sur demande.
 */
@Component({
  selector: 'app-plan-import',
  standalone: true,
  imports: [RouterLink, MatButtonModule, LucideArrowLeft, LucideFileSpreadsheet],
  templateUrl: './plan-import.html',
  styleUrl: './comptabilite.scss',
})
export class PlanImportPage {
  private readonly api = inject(ComptabiliteApiService);
  private readonly notify = inject(NotificationService);

  protected readonly lignesApercu = LIGNES_APERCU;
  protected readonly fichier = signal<File | null>(null);
  protected readonly apercu = signal<RapportImportPlan | null>(null);
  protected readonly resultat = signal<RapportImportPlan | null>(null);
  protected readonly remplacer = signal(false);
  protected readonly occupe = signal(false);
  protected readonly completion = signal(false);

  /** Un fichier glissé au-dessus de la zone de dépôt. */
  protected readonly survol = signal(false);

  protected choisir(evenement: Event): void {
    const champ = evenement.target as HTMLInputElement;
    this.prendre(champ.files?.[0] ?? null);
  }

  /** Vide le champ à l'ouverture du choix : le même fichier, corrigé puis choisi de nouveau, relance l'aperçu. */
  protected vider(evenement: Event): void {
    (evenement.target as HTMLInputElement).value = '';
  }

  protected survoler(evenement: DragEvent, actif: boolean): void {
    evenement.preventDefault();
    if (!this.occupe()) this.survol.set(actif);
  }

  protected deposer(evenement: DragEvent): void {
    evenement.preventDefault();
    this.survol.set(false);
    if (this.occupe()) return;
    this.prendre(evenement.dataTransfer?.files?.[0] ?? null);
  }

  private prendre(fichier: File | null): void {
    this.fichier.set(fichier);
    this.apercu.set(null);
    this.resultat.set(null);
    if (fichier) this.envoyer(false);
  }

  protected importer(): void {
    this.envoyer(true);
  }

  protected completer(): void {
    this.completion.set(true);
    this.api.completerPlan().subscribe({
      next: ({ ajoutes }) => {
        this.completion.set(false);
        this.notify.success(
          ajoutes > 0
            ? `${ajoutes} comptes du plan SYSCOHADA ajoutés`
            : 'Le plan contient déjà tous les comptes SYSCOHADA',
        );
      },
      error: (error: unknown) => {
        this.completion.set(false);
        this.notify.error(error, 'Chargement impossible');
      },
    });
  }

  private envoyer(appliquer: boolean): void {
    const fichier = this.fichier();
    if (!fichier) return;
    this.occupe.set(true);
    this.api.importerPlan(fichier, { appliquer, remplacerIntitules: this.remplacer() }).subscribe({
      next: (rapport) => {
        this.occupe.set(false);
        if (appliquer) {
          this.resultat.set(rapport);
          this.apercu.set(null);
          this.notify.success(
            `${rapport.crees} compte${rapport.crees > 1 ? 's' : ''} créé${rapport.crees > 1 ? 's' : ''}`,
          );
        } else {
          this.apercu.set(rapport);
        }
      },
      error: (error: unknown) => {
        this.occupe.set(false);
        this.notify.error(error, appliquer ? 'Import impossible' : 'Lecture du fichier impossible');
      },
    });
  }
}
