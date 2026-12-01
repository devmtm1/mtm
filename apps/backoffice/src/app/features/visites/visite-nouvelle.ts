import { Component, OnInit, inject, signal, viewChild } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { LucideArrowLeft, LucideCircleCheck, LucideLightbulb, LucideMapPin, LucideSave, LucideX } from '@lucide/angular';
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
  imports: [
    RouterLink,
    MatButtonModule,
    VisiteFormulaire,
    VisiteFichiers,
    LucideArrowLeft,
    LucideCircleCheck,
    LucideLightbulb,
    LucideMapPin,
    LucideSave,
    LucideX,
  ],
  template: `
    <section class="nouvelle-page">
      <a class="back-link" routerLink="/visites"><svg lucideArrowLeft aria-hidden="true"></svg>Retour aux visites</a>

      <header class="banniere">
        <span class="banniere__icone" aria-hidden="true"><svg lucideMapPin></svg></span>
        <div class="banniere__texte">
          <p class="eyebrow">Biens</p>
          <h1>Nouvelle visite de terrain</h1>
          <p>Enregistrez ce que vous avez vu sur place : le terrain, vos constats, puis vos photos, une vidéo courte et le rapport.</p>
        </div>
        <!-- Une silhouette de ville et de terrain, aux couleurs de la charte : décorative, masquée sur mobile. -->
        <svg class="banniere__deco" viewBox="0 0 420 120" preserveAspectRatio="xMaxYMax slice" aria-hidden="true">
          <g fill="currentColor">
            <rect x="150" y="62" width="22" height="58" opacity=".10" />
            <rect x="176" y="40" width="26" height="80" opacity=".16" />
            <rect x="206" y="70" width="20" height="50" opacity=".10" />
            <rect x="230" y="28" width="30" height="92" opacity=".20" />
            <rect x="264" y="54" width="24" height="66" opacity=".14" />
            <rect x="292" y="76" width="22" height="44" opacity=".10" />
            <rect x="318" y="46" width="28" height="74" opacity=".18" />
            <rect x="350" y="66" width="22" height="54" opacity=".12" />
            <path d="M0 120 C70 96 130 104 190 108 C260 112 330 92 420 100 L420 120 Z" opacity=".22" />
          </g>
        </svg>
      </header>

      <div class="grille">
        <div class="colonne">
          <app-visite-formulaire [options]="options()" [terrainPresele]="terrainPresele()" />

          <section class="bloc" aria-labelledby="titre-fichiers">
            <header class="bloc__tete">
              <span class="num" aria-hidden="true">4</span>
              <h2 id="titre-fichiers">Photos, vidéo et rapport</h2>
            </header>
            <app-visite-fichiers [options]="options()" [desactive]="envoi()" />
          </section>
        </div>

        <aside class="conseils" aria-label="Conseils">
          <h2><svg lucideLightbulb aria-hidden="true"></svg>Conseils</h2>
          <ul>
            <li><svg lucideCircleCheck aria-hidden="true"></svg>Soyez précis sur le lieu et la date.</li>
            <li><svg lucideCircleCheck aria-hidden="true"></svg>Ajoutez des photos pour plus de détails.</li>
            <li><svg lucideCircleCheck aria-hidden="true"></svg>Mentionnez les points importants.</li>
            <li><svg lucideCircleCheck aria-hidden="true"></svg>Une vidéo courte suffit ; le rapport PDF se joint à la fin.</li>
          </ul>
        </aside>
      </div>

      <div class="actions">
        <a mat-stroked-button routerLink="/visites"><svg class="btn-icon" lucideX aria-hidden="true"></svg>Annuler</a>
        <button mat-flat-button color="primary" type="button" (click)="enregistrer()" [disabled]="!formulaire().valide || envoi()">
          <svg class="btn-icon" lucideSave aria-hidden="true"></svg>{{ envoi() ? 'Enregistrement…' : 'Enregistrer la visite' }}
        </button>
      </div>
    </section>
  `,
  styles: `
    .nouvelle-page { display: grid; gap: 16px; width: 100%; }
    .back-link { justify-self: start; }

    .banniere {
      position: relative;
      display: flex;
      align-items: center;
      gap: 18px;
      overflow: hidden;
      padding: 22px 24px;
      border: 1px solid var(--mtm-border);
      border-radius: var(--mtm-radius-lg);
      background: linear-gradient(100deg, var(--mtm-card-bg) 40%, var(--mtm-primary-subtle));
      box-shadow: var(--mtm-shadow-soft);
    }
    .banniere__icone {
      display: grid;
      place-items: center;
      flex: none;
      width: 60px;
      height: 60px;
      border-radius: var(--mtm-radius-pill);
      background: var(--mtm-primary-subtle);
      color: var(--mtm-primary);
    }
    .banniere__icone svg { width: 28px; height: 28px; }
    .banniere__texte { position: relative; z-index: 1; max-width: 560px; }
    .banniere__texte h1 { margin: 2px 0 6px; font-size: var(--mtm-fs-2xl, 1.6rem); }
    .banniere__texte p { margin: 0; color: var(--mtm-text-muted); }
    .banniere__texte .eyebrow { margin: 0; }
    .banniere__deco {
      position: absolute;
      right: 0;
      bottom: 0;
      width: min(52%, 460px);
      height: 100%;
      color: var(--mtm-primary);
      pointer-events: none;
    }

    .grille { display: grid; grid-template-columns: minmax(0, 1fr) 320px; gap: 24px; align-items: start; }
    .colonne { display: grid; gap: 18px; min-width: 0; }

    .bloc {
      display: grid;
      gap: 14px;
      padding: 18px 20px;
      border: 1px solid var(--mtm-border);
      border-left: 4px solid var(--mtm-primary);
      border-radius: var(--mtm-radius-lg);
      background: var(--mtm-card-bg);
      box-shadow: var(--mtm-shadow-soft);
    }
    .bloc__tete { display: flex; align-items: center; gap: 12px; }
    .bloc__tete h2 { margin: 0; font-size: var(--mtm-fs-lg); }
    .num {
      display: grid;
      place-items: center;
      flex: none;
      width: 30px;
      height: 30px;
      border-radius: var(--mtm-radius-pill);
      background: var(--mtm-primary);
      color: #fff;
      font-weight: 700;
      font-size: var(--mtm-fs-sm);
    }

    .conseils {
      position: sticky;
      top: 16px;
      display: grid;
      gap: 12px;
      padding: 18px 20px;
      border: 1px solid var(--mtm-border);
      border-radius: var(--mtm-radius-lg);
      background: var(--mtm-card-bg);
      box-shadow: var(--mtm-shadow-soft);
    }
    .conseils h2 { display: flex; align-items: center; gap: 10px; margin: 0; font-size: var(--mtm-fs-lg); }
    .conseils h2 svg { width: 22px; height: 22px; color: var(--mtm-primary); }
    .conseils ul { display: grid; gap: 10px; margin: 0; padding: 0; list-style: none; }
    .conseils li { display: flex; align-items: flex-start; gap: 10px; color: var(--mtm-text); }
    .conseils li svg { flex: none; width: 18px; height: 18px; margin-top: 2px; color: var(--mtm-success); }

    .actions {
      position: sticky;
      bottom: 0;
      z-index: 2;
      display: flex;
      justify-content: flex-end;
      gap: 10px;
      padding: 12px 0;
      background: linear-gradient(to top, var(--mtm-bg) 70%, transparent);
    }

    @media (max-width: 1100px) {
      .grille { grid-template-columns: minmax(0, 1fr); }
      .conseils { display: none; }
    }
    @media (max-width: 700px) {
      .banniere { padding: 16px; }
      .banniere__deco { display: none; }
      .banniere__icone { width: 48px; height: 48px; }
    }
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
