import { Component, computed, inject, input, output, signal } from '@angular/core';
import { HttpErrorResponse, HttpEventType } from '@angular/common/http';
import { MatButtonModule } from '@angular/material/button';
import { LucideCamera, LucideFileText, LucideTriangleAlert, LucideVideo, LucideX } from '@lucide/angular';
import { VisitesTerrainApiService, type OptionsVisites, type RoleFichierVisite } from '../../core/services/api/visites-terrain-api.service';
import { reduireImage } from '../../shared/utils/reduire-image';

type StatutEnvoi = 'attente' | 'en_cours' | 'envoye' | 'erreur';

export interface Envoi {
  cle: number;
  fichier: File;
  role: RoleFichierVisite;
  statut: StatutEnvoi;
  /** 0 à 100. */
  progression: number;
  erreur: string | null;
}

/** Le type d'un fichier choisi : photo, vidéo ou document (rapport PDF, Word). */
export function roleDe(fichier: File): RoleFichierVisite {
  if (fichier.type.startsWith('image/')) return 'photo';
  if (fichier.type.startsWith('video/')) return 'video';
  return 'document';
}

/** Une taille lisible : « 3,2 Mo ». */
export function tailleLisible(octets: number): string {
  if (octets < 1024) return `${octets} o`;
  if (octets < 1024 * 1024) return `${Math.round(octets / 1024)} Ko`;
  return `${(octets / 1024 / 1024).toFixed(1).replace('.', ',')} Mo`;
}

function messageDe(erreur: unknown): string {
  if (erreur instanceof HttpErrorResponse) {
    if (erreur.status === 0) return 'Connexion perdue pendant l’envoi.';
    const message = (erreur.error as { message?: string | string[] } | null)?.message;
    if (Array.isArray(message)) return message.join(' ');
    if (typeof message === 'string') return message;
    if (erreur.status === 413) return 'Fichier trop lourd.';
  }
  return 'L’envoi a échoué.';
}

/**
 * Les fichiers d'une visite : on choisit des photos, une vidéo courte ou un rapport, ils s'envoient un par un avec leur
 * progression. Les photos sont réduites avant l'envoi. Sur une visite déjà enregistrée (`visiteId` renseigné), un fichier
 * choisi part tout de suite ; sur une nouvelle visite, les fichiers attendent l'enregistrement (`envoyer(id)`).
 */
@Component({
  selector: 'app-visite-fichiers',
  standalone: true,
  imports: [MatButtonModule, LucideCamera, LucideVideo, LucideFileText, LucideX, LucideTriangleAlert],
  template: `
    <div class="choix" role="group" aria-label="Ajouter des fichiers">
      <label class="choix__bouton" [class.is-desactive]="desactive() || occupe()">
        <svg lucideCamera aria-hidden="true"></svg>
        <span>Photos</span>
        <input type="file" accept="image/*" multiple [disabled]="desactive() || occupe()" (change)="choisir($event)" />
      </label>
      <label class="choix__bouton" [class.is-desactive]="desactive() || occupe()">
        <svg lucideVideo aria-hidden="true"></svg>
        <span>Vidéo courte</span>
        <input type="file" accept="video/mp4,video/quicktime" [disabled]="desactive() || occupe()" (change)="choisir($event)" />
      </label>
      <label class="choix__bouton" [class.is-desactive]="desactive() || occupe()">
        <svg lucideFileText aria-hidden="true"></svg>
        <span>Rapport ou document</span>
        <input
          type="file"
          accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          multiple
          [disabled]="desactive() || occupe()"
          (change)="choisir($event)"
        />
      </label>
    </div>
    <p class="aide">
      Vidéos courtes seulement ({{ options()?.tailleMaxVideoMo ?? 50 }} Mo au plus) ; les photos sont allégées automatiquement avant
      l’envoi. Rapports en PDF ou Word, {{ options()?.tailleMaxFichierMo ?? 10 }} Mo au plus.
    </p>

    @if (envois().length) {
      <ul class="file" aria-label="Fichiers à envoyer">
        @for (envoi of envois(); track envoi.cle) {
          <li [class]="'envoi envoi--' + envoi.statut">
            <span class="envoi__icone">
              @switch (envoi.role) {
                @case ('photo') {
                  <svg lucideCamera aria-hidden="true"></svg>
                }
                @case ('video') {
                  <svg lucideVideo aria-hidden="true"></svg>
                }
                @default {
                  <svg lucideFileText aria-hidden="true"></svg>
                }
              }
            </span>
            <span class="envoi__texte">
              <strong>{{ envoi.fichier.name }}</strong>
              <small>
                {{ tailleLisible(envoi.fichier.size) }} ·
                @switch (envoi.statut) {
                  @case ('attente') {
                    {{ visiteId() ? 'en attente' : 'sera envoyé à l’enregistrement' }}
                  }
                  @case ('en_cours') {
                    envoi en cours… {{ envoi.progression }} %
                  }
                  @case ('envoye') {
                    envoyé
                  }
                  @case ('erreur') {
                    <span class="envoi__erreur"><svg lucideTriangleAlert aria-hidden="true"></svg>{{ envoi.erreur }}</span>
                  }
                }
              </small>
              @if (envoi.statut === 'en_cours') {
                <progress class="envoi__barre" max="100" [value]="envoi.progression" [attr.aria-label]="'Envoi de ' + envoi.fichier.name"></progress>
              }
            </span>
            @if (envoi.statut === 'erreur') {
              <button mat-button type="button" (click)="reessayer(envoi.cle)">Réessayer</button>
            }
            @if (envoi.statut !== 'en_cours' && envoi.statut !== 'envoye') {
              <button type="button" class="envoi__retirer" aria-label="Ne pas envoyer ce fichier" (click)="retirer(envoi.cle)">
                <svg lucideX aria-hidden="true"></svg>
              </button>
            }
          </li>
        }
      </ul>
    }
  `,
  styles: `
    :host { display: block; }
    .choix { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; }
    .choix__bouton { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; min-height: 76px; padding: 10px; border: 1.5px dashed var(--mtm-primary); border-radius: var(--mtm-radius-md); color: var(--mtm-primary); font-size: var(--mtm-fs-md); font-weight: 600; text-align: center; cursor: pointer; background: var(--mtm-primary-subtle); }
    .choix__bouton svg { width: 22px; height: 22px; }
    .choix__bouton.is-desactive { opacity: 0.55; cursor: not-allowed; }
    .choix__bouton input { position: absolute; width: 1px; height: 1px; opacity: 0; }
    .choix__bouton:focus-within { outline: 2px solid var(--mtm-primary); outline-offset: 2px; }
    .aide { margin: 8px 0 0; color: var(--mtm-text-muted); font-size: var(--mtm-fs-sm); }
    .file { list-style: none; display: grid; gap: 6px; margin: 12px 0 0; padding: 0; }
    .envoi { display: flex; align-items: center; gap: 10px; padding: 8px 10px; border: 1px solid var(--mtm-border); border-radius: var(--mtm-radius-md); }
    .envoi--envoye { background: var(--mtm-success-bg); border-color: transparent; }
    .envoi--erreur { background: var(--mtm-error-bg); border-color: transparent; }
    .envoi__icone svg { width: 18px; height: 18px; color: var(--mtm-primary); }
    .envoi__texte { display: grid; flex: 1 1 auto; min-width: 0; gap: 2px; }
    .envoi__texte strong { overflow-wrap: anywhere; font-size: var(--mtm-fs-md); }
    .envoi__texte small { color: var(--mtm-text-muted); font-size: var(--mtm-fs-xs); }
    .envoi__erreur { display: inline-flex; align-items: center; gap: 4px; color: var(--mtm-error); font-weight: 600; }
    .envoi__erreur svg { width: 13px; height: 13px; }
    .envoi__barre { width: 100%; height: 6px; accent-color: var(--mtm-primary); }
    .envoi__retirer { display: inline-flex; padding: 6px; border: 0; background: transparent; color: var(--mtm-text-muted); cursor: pointer; border-radius: var(--mtm-radius-sm); }
    .envoi__retirer svg { width: 16px; height: 16px; }
  `,
})
export class VisiteFichiers {
  private readonly api = inject(VisitesTerrainApiService);
  private compteur = 0;

  readonly options = input<OptionsVisites | null>(null);
  /** Visite déjà enregistrée : un fichier choisi part tout de suite. Sinon, il attend `envoyer(id)`. */
  readonly visiteId = input<string | null>(null);
  readonly desactive = input(false);
  /** Émis après chaque fichier envoyé : la fiche se recharge pour le montrer. */
  readonly envoye = output<void>();

  protected readonly envois = signal<Envoi[]>([]);
  protected readonly tailleLisible = tailleLisible;
  protected readonly occupe = computed(() => this.envois().some((envoi) => envoi.statut === 'en_cours'));
  /** Fichiers choisis qui n'ont pas encore été envoyés (en attente ou en erreur). */
  readonly restants = computed(() => this.envois().filter((envoi) => envoi.statut === 'attente' || envoi.statut === 'erreur').length);

  protected choisir(evenement: Event): void {
    const champ = evenement.target as HTMLInputElement;
    const choisis = Array.from(champ.files ?? []);
    champ.value = '';
    if (!choisis.length) return;
    const limiteVideo = (this.options()?.tailleMaxVideoMo ?? 50) * 1024 * 1024;
    const nouveaux: Envoi[] = choisis.map((fichier) => {
      const role = roleDe(fichier);
      const trop = role === 'video' && fichier.size > limiteVideo;
      return {
        cle: ++this.compteur,
        fichier,
        role,
        statut: trop ? 'erreur' : 'attente',
        progression: 0,
        erreur: trop ? `Vidéo trop lourde : ${this.options()?.tailleMaxVideoMo ?? 50} Mo au plus. Gardez un passage court.` : null,
      };
    });
    this.envois.update((liste) => [...liste, ...nouveaux]);
    const id = this.visiteId();
    if (id) void this.envoyer(id);
  }

  protected retirer(cle: number): void {
    this.envois.update((liste) => liste.filter((envoi) => envoi.cle !== cle));
  }

  protected reessayer(cle: number): void {
    this.modifier(cle, { statut: 'attente', erreur: null, progression: 0 });
    const id = this.visiteId();
    if (id) void this.envoyer(id);
  }

  private modifier(cle: number, changement: Partial<Envoi>): void {
    this.envois.update((liste) => liste.map((envoi) => (envoi.cle === cle ? { ...envoi, ...changement } : envoi)));
  }

  /**
   * Envoie, un par un, les fichiers en attente (et ceux qui avaient échoué et qu'on relance). Renvoie le bilan : le parent sait
   * s'il peut quitter la page ou s'il reste des fichiers à renvoyer.
   */
  async envoyer(visiteId: string): Promise<{ envoyes: number; echecs: number }> {
    let envoyes = 0;
    for (const envoi of this.envois().filter((e) => e.statut === 'attente')) {
      if (await this.envoyerUn(visiteId, envoi)) {
        envoyes++;
        this.envoye.emit();
      }
    }
    return { envoyes, echecs: this.envois().filter((e) => e.statut === 'erreur').length };
  }

  private async envoyerUn(visiteId: string, envoi: Envoi): Promise<boolean> {
    this.modifier(envoi.cle, { statut: 'en_cours', progression: 0, erreur: null });
    // Une photo de téléphone fait 5 à 15 Mo : on la réduit avant l'envoi.
    const fichier = envoi.role === 'photo' ? await reduireImage(envoi.fichier) : envoi.fichier;
    return new Promise<boolean>((resolve) => {
      this.api.envoyerFichier(visiteId, fichier, envoi.fichier.name).subscribe({
        next: (evenement) => {
          if (evenement.type === HttpEventType.UploadProgress && evenement.total) {
            this.modifier(envoi.cle, { progression: Math.round((100 * evenement.loaded) / evenement.total) });
          } else if (evenement.type === HttpEventType.Response) {
            this.modifier(envoi.cle, { statut: 'envoye', progression: 100 });
            resolve(true);
          }
        },
        error: (erreur: unknown) => {
          this.modifier(envoi.cle, { statut: 'erreur', erreur: messageDe(erreur) });
          resolve(false);
        },
      });
    });
  }
}
