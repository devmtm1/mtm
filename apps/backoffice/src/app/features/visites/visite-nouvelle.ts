import { Component, OnInit, inject, signal, viewChild } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { LucideArrowLeft } from '@lucide/angular';
import { TerrainsApiService } from '../../core/services/api/terrains-api.service';
import { VisitesTerrainApiService, type OptionsVisites } from '../../core/services/api/visites-terrain-api.service';
import { NotificationService } from '../../shared/services/notification.service';
import { VisiteFichiers } from './visite-fichiers';
import { VisiteFormulaire } from './visite-formulaire';

/**
 * Enregistrer une visite de terrain, de retour du site : ce qui a été vu, puis les photos, la vidéo courte et le rapport.
 * L'enregistrement crée la visite, envoie les fichiers un par un, puis ouvre la fiche ; si des fichiers n'ont pas pu partir
 * (réseau coupé), la visite existe quand même et ils se renvoient depuis sa fiche.
 */
@Component({
  selector: 'app-visite-nouvelle',
  standalone: true,
  imports: [RouterLink, MatButtonModule, VisiteFormulaire, VisiteFichiers, LucideArrowLeft],
  template: `
    <section class="nouvelle-page">
      <header class="page-header">
        <div>
          <a class="back-link" routerLink="/visites"><svg lucideArrowLeft aria-hidden="true"></svg>Retour aux visites</a>
          <p class="eyebrow">Biens</p>
          <h1 class="page-header__title">Nouvelle visite de terrain</h1>
          <p class="page-header__subtitle">
            Enregistrez ce que vous avez vu sur place : le terrain, vos constats, puis vos photos, une vidéo courte et le rapport.
          </p>
        </div>
      </header>

      <app-visite-formulaire [options]="options()" [terrainPresele]="terrainPresele()" />

      <section class="bloc" aria-label="Photos, vidéo et rapport">
        <h2>Photos, vidéo et rapport</h2>
        <app-visite-fichiers [options]="options()" [desactive]="envoi()" />
      </section>

      <div class="actions">
        <a mat-button routerLink="/visites">Annuler</a>
        <button mat-flat-button color="primary" type="button" (click)="enregistrer()" [disabled]="!formulaire().valide || envoi()">
          {{ envoi() ? 'Enregistrement…' : 'Enregistrer la visite' }}
        </button>
      </div>
    </section>
  `,
  styles: `
    .nouvelle-page { display: grid; gap: 16px; max-width: 860px; }
    .back-link { margin-bottom: 8px; }
    .bloc { display: grid; gap: 12px; padding: 16px 18px; border: 1px solid var(--mtm-border); border-radius: var(--mtm-radius-lg); background: var(--mtm-card-bg); }
    .bloc h2 { margin: 0; font-size: var(--mtm-fs-lg); }
    .actions { position: sticky; bottom: 0; display: flex; justify-content: flex-end; gap: 8px; padding: 12px 0; background: linear-gradient(to top, var(--mtm-bg) 70%, transparent); }
  `,
})
export class VisiteNouvellePage implements OnInit {
  private readonly api = inject(VisitesTerrainApiService);
  private readonly terrainsApi = inject(TerrainsApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly notifications = inject(NotificationService);

  protected readonly options = signal<OptionsVisites | null>(null);
  protected readonly envoi = signal(false);
  protected readonly terrainPresele = signal<{ id: string; nom: string; referenceInterne: string; commune: string | null } | null>(null);
  protected readonly formulaire = viewChild.required(VisiteFormulaire);
  private readonly fichiers = viewChild.required(VisiteFichiers);

  ngOnInit(): void {
    this.api.options().subscribe({
      next: (options) => this.options.set(options),
      error: (error: unknown) => this.notifications.error(error, 'Les listes ne se chargent pas'),
    });
    // Depuis la fiche d'un terrain : « Enregistrer une visite » arrive avec le terrain déjà choisi.
    const terrainId = this.route.snapshot.queryParamMap.get('terrainId');
    if (terrainId) {
      this.terrainsApi.findOne(terrainId).subscribe({
        next: (t) => this.terrainPresele.set({ id: t.id, nom: t.nom, referenceInterne: t.referenceInterne, commune: t.commune ?? null }),
        error: () => this.terrainPresele.set(null),
      });
    }
  }

  protected enregistrer(): void {
    if (this.envoi() || !this.formulaire().valide) return;
    this.envoi.set(true);
    this.api.creer(this.formulaire().valeur()).subscribe({
      next: async (visite) => {
        const bilan = await this.fichiers().envoyer(visite.id);
        this.envoi.set(false);
        if (bilan.echecs > 0) {
          this.notifications.info(
            `Visite ${visite.reference} enregistrée, mais ${bilan.echecs} fichier${bilan.echecs > 1 ? 's' : ''} n’${bilan.echecs > 1 ? 'ont' : 'a'} pas pu partir : renvoyez-${bilan.echecs > 1 ? 'les' : 'le'} depuis la fiche.`,
          );
        } else {
          this.notifications.success(`Visite ${visite.reference} enregistrée`);
        }
        void this.router.navigate(['/visites', visite.id]);
      },
      error: (error: unknown) => {
        this.envoi.set(false);
        this.notifications.error(error, 'La visite n’a pas pu être enregistrée');
      },
    });
  }
}
