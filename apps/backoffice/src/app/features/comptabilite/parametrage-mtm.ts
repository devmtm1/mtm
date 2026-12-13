import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { LucideCircleAlert, LucideSparkles } from '@lucide/angular';
import {
  ComptabiliteApiService,
  type ActionParametrageMtm,
  type ParametrageMtm,
} from '../../core/services/api/comptabilite-api.service';
import { NotificationService } from '../../shared/services/notification.service';

const DOMAINES: Record<ActionParametrageMtm['domaine'], string> = {
  compte: 'Comptes',
  journal: 'Journaux',
  section: 'Analytique',
  taxe: 'Taxes',
  article: 'Articles',
  collectif: 'Tiers',
  tresorerie: 'Trésorerie',
  regle: 'Règles de comptabilisation',
  fournisseur: 'Fournisseur divers',
};

const ETATS: Record<ActionParametrageMtm['etat'], { libelle: string; classe: string }> = {
  a_faire: { libelle: 'À faire', classe: 'status-pill--primary' },
  fait: { libelle: 'Fait', classe: 'status-pill--success' },
  deja_fait: { libelle: 'Déjà réglé', classe: '' },
  bloque: { libelle: 'Laissé', classe: 'status-pill--warning' },
  echec: { libelle: 'Échec', classe: 'status-pill--danger' },
};

/**
 * Le paramétrage par défaut de MTM (choix du 13 décembre 2026) : un aperçu de ce qu'il ferait, puis son application en
 * un clic. Il ne remplit que ce qui est vide ; ce qui est déjà réglé ne change pas.
 */
@Component({
  selector: 'app-parametrage-mtm',
  standalone: true,
  imports: [MatButtonModule, LucideCircleAlert, LucideSparkles],
  template: `
    @if (vue(); as v) {
      @if (aFaire() > 0 || applique()) {
        <section class="page-card encadre parametrage-mtm">
          <div class="encadre__tete">
            <h2>Paramétrage MTM</h2>
            @if (!applique() && peutParametrer()) {
              <button
                mat-flat-button
                color="primary"
                type="button"
                [disabled]="occupe()"
                (click)="appliquer()"
              >
                <svg class="btn-icon" lucideSparkles aria-hidden="true"></svg>Appliquer
              </button>
            }
          </div>
          <p class="aide">
            @if (applique()) {
              {{ v.resume.fait ?? 0 }} réglage{{ (v.resume.fait ?? 0) > 1 ? 's faits' : ' fait' }}
              @if (v.resume.echec) {
                , {{ v.resume.echec }} en échec
              }
              @if (v.resume.bloque) {
                , {{ v.resume.bloque }} laissé{{ v.resume.bloque > 1 ? 's' : '' }} tel{{ v.resume.bloque > 1 ? 's' : '' }} quel{{ v.resume.bloque > 1 ? 's' : '' }}
              }.
            } @else {
              Les choix retenus le {{ dateLisible() }} : sous-comptes à six chiffres, TVA à 18 %,
              comptes des tiers, de Wave, d’Orange Money, des banques et de la caisse, et les règles
              des honoraires, commissions, missions, chantiers et cautions.
              {{ aFaire() }} réglage{{ aFaire() > 1 ? 's sont' : ' est' }} à faire ; rien de ce
              qui est déjà réglé ne change. Aucun taux de retenue à la source n’est fixé.
            }
          </p>
          @if (aConfirmer() > 0) {
            <div class="alert-banner" role="note">
              <svg lucideCircleAlert aria-hidden="true"></svg>
              <p>
                {{ aConfirmer() }} de ces choix touchent les états financiers ou la fiscalité : à
                confirmer par l’expert-comptable avant la première clôture.
              </p>
            </div>
          }
          <details>
            <summary>Le détail</summary>
            @for (g of groupes(); track g.domaine) {
              <h3>{{ g.libelle }}</h3>
              <ul class="parametrage-mtm__liste">
                @for (a of g.actions; track a.cle) {
                  <li>
                    <span [class]="'status-pill ' + etat(a).classe">{{
                      etat(a).libelle
                    }}</span>
                    <span>
                      {{ a.libelle }}
                      @if (a.aConfirmer) {
                        <em> (à confirmer)</em>
                      }
                      @if (a.raison) {
                        <small class="aide">{{ a.raison }}</small>
                      }
                    </span>
                  </li>
                }
              </ul>
            }
            <h3>Reste à régler à l’écran</h3>
            <ul class="parametrage-mtm__liste">
              @if (v.restes.regles.length) {
                <li>Les règles : {{ v.restes.regles.join(', ') }}.</li>
              }
              @for (r of v.restes.autres; track r) {
                <li>{{ r }}</li>
              }
            </ul>
          </details>
        </section>
      }
    }
  `,
  styles: `
    .parametrage-mtm {
      margin-bottom: 16px;
    }
    .parametrage-mtm h3 {
      margin: 12px 0 4px;
      font-size: var(--mtm-fs-sm);
    }
    .parametrage-mtm__liste {
      display: grid;
      gap: 6px;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .parametrage-mtm__liste li {
      display: flex;
      gap: 8px;
      align-items: baseline;
    }
    .parametrage-mtm__liste small {
      display: block;
    }
    summary {
      cursor: pointer;
    }
  `,
})
export class ParametrageMtmPanel implements OnInit {
  private readonly api = inject(ComptabiliteApiService);
  private readonly notify = inject(NotificationService);

  readonly peutParametrer = input(false);
  /** Émis après l'application, pour recharger la page. */
  readonly termine = output<void>();

  protected readonly vue = signal<ParametrageMtm | null>(null);
  protected readonly applique = signal(false);
  protected readonly occupe = signal(false);

  protected readonly aFaire = computed(() => this.vue()?.resume.a_faire ?? 0);
  protected readonly aConfirmer = computed(
    () =>
      this.vue()?.actions.filter(
        (a) => a.aConfirmer && (a.etat === 'a_faire' || a.etat === 'fait'),
      ).length ?? 0,
  );
  protected readonly groupes = computed(() => {
    const actions = (this.vue()?.actions ?? []).filter((a) => a.etat !== 'deja_fait' || a.raison);
    return (Object.keys(DOMAINES) as ActionParametrageMtm['domaine'][])
      .map((domaine) => ({
        domaine,
        libelle: DOMAINES[domaine],
        actions: actions.filter((a) => a.domaine === domaine),
      }))
      .filter((g) => g.actions.length > 0);
  });
  protected readonly dateLisible = computed(() => {
    const date = this.vue()?.date;
    return date
      ? new Date(`${date}T00:00:00`).toLocaleDateString('fr-FR', {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        })
      : '';
  });

  ngOnInit(): void {
    this.api.parametrageMtm().subscribe({
      next: (v) => this.vue.set(v),
      // L'aperçu est un plus : la page reste utilisable sans lui.
      error: () => this.vue.set(null),
    });
  }

  protected etat(a: ActionParametrageMtm) {
    return ETATS[a.etat];
  }

  protected appliquer(): void {
    const n = this.aFaire();
    if (
      !confirm(
        `Appliquer le paramétrage MTM (${n} réglage${n > 1 ? 's' : ''}) ? Rien de ce qui est déjà réglé ne changera.`,
      )
    ) {
      return;
    }
    this.occupe.set(true);
    this.api.appliquerParametrageMtm().subscribe({
      next: (v) => {
        this.occupe.set(false);
        this.vue.set(v);
        this.applique.set(true);
        if (v.resume.echec) {
          this.notify.info(`Paramétrage appliqué, ${v.resume.echec} réglage(s) en échec : voir le détail`);
        } else {
          this.notify.success('Paramétrage MTM appliqué');
        }
        this.termine.emit();
      },
      error: (error: unknown) => {
        this.occupe.set(false);
        this.notify.error(error, 'Paramétrage impossible');
      },
    });
  }
}
