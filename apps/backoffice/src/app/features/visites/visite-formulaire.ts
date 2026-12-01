import { Component, OnInit, computed, effect, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import {
  LucideBriefcase,
  LucideBuilding2,
  LucideCalendar,
  LucideClock,
  LucideConstruction,
  LucideEye,
  LucideLandPlot,
  LucideLeaf,
  LucideMapPin,
  LucideRoute,
  LucideSearch,
  LucideSquarePen,
  LucideTriangleAlert,
  LucideUsers,
} from '@lucide/angular';
import { debounceTime, distinctUntilChanged } from 'rxjs/operators';
import { TerrainsApiService } from '../../core/services/api/terrains-api.service';
import type { TerrainListItem } from '../../core/models/terrain.model';
import type {
  ConclusionVisite,
  ContenuVisite,
  MotifVisite,
  OptionsVisites,
  VisiteDetail,
} from '../../core/services/api/visites-terrain-api.service';

const aujourdhui = (): string => new Date().toISOString().slice(0, 10);

/**
 * « 14.4167, -16.9667 » : les coordonnées telles qu'on les copie depuis une carte (virgule, point-virgule ou espace).
 * Renvoie `null` si le champ est vide, `'invalide'` si ce n'est pas une position possible.
 */
export function lireCoordonnees(texte: string): { latitude: number; longitude: number } | null | 'invalide' {
  const propre = texte.trim();
  if (!propre) return null;
  // Un point-virgule sépare les deux valeurs (et la virgule est alors décimale) ; sinon on essaie « virgule/espace », puis
  // « espace » seul pour « 14,4167 -16,9667 ».
  const essais = propre.includes(';') ? [/\s*;\s*/] : [/[,\s]+/, /\s+/];
  const morceaux = essais.map((separateur) => propre.split(separateur).filter(Boolean)).find((m) => m.length === 2);
  if (!morceaux) return 'invalide';
  const [latitude, longitude] = morceaux.map((m) => Number(m.replace(',', '.')));
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return 'invalide';
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return 'invalide';
  return { latitude, longitude };
}

/** Ce que contient le formulaire doit permettre d'enregistrer : un terrain ou un lieu, une date, des coordonnées lisibles. */
function formulaireValide(controle: AbstractControl): ValidationErrors | null {
  const v = controle.value as { mode: 'catalogue' | 'libre'; terrainId: string; lieu: string; gps: string };
  if (v.mode === 'catalogue' && !v.terrainId) return { terrain: true };
  if (v.mode === 'libre' && v.lieu.trim().length < 3) return { lieu: true };
  if (lireCoordonnees(v.gps) === 'invalide') return { gps: true };
  return null;
}

/**
 * Le formulaire d'une visite, commun à l'enregistrement d'une nouvelle visite et à la modification d'une visite existante :
 * où et quand, ce qui a été vu, la conclusion. Écrit pour un téléphone (champs larges, une seule colonne en dessous de 600 px).
 */
@Component({
  selector: 'app-visite-formulaire',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    LucideBriefcase,
    LucideBuilding2,
    LucideCalendar,
    LucideClock,
    LucideConstruction,
    LucideEye,
    LucideLandPlot,
    LucideLeaf,
    LucideMapPin,
    LucideRoute,
    LucideSearch,
    LucideSquarePen,
    LucideTriangleAlert,
    LucideUsers,
  ],
  template: `
    <form [formGroup]="form" class="formulaire" (submit)="$event.preventDefault()">
      <section class="bloc" aria-labelledby="titre-lieu">
        <header class="bloc__tete">
          <span class="num" aria-hidden="true">1</span>
          <h2 id="titre-lieu">Où et quand</h2>
        </header>
        @if (!edition() || !initial()?.terrain) {
          @if (!edition()) {
            <div class="modes" role="radiogroup" aria-label="Lieu visité">
              <label [class.is-actif]="form.controls.mode.value === 'catalogue'">
                <input type="radio" formControlName="mode" value="catalogue" />
                <svg lucideLandPlot aria-hidden="true"></svg>Un terrain du catalogue
              </label>
              <label [class.is-actif]="form.controls.mode.value === 'libre'">
                <input type="radio" formControlName="mode" value="libre" />
                <svg lucideMapPin aria-hidden="true"></svg>Un autre lieu
              </label>
            </div>
          }
        }
        @if (edition() && initial()?.terrain; as terrain) {
          <p class="lieu-fixe"><strong>{{ terrain.nom }}</strong> · {{ terrain.referenceInterne }}</p>
        } @else if (form.controls.mode.value === 'catalogue') {
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>Chercher un terrain</mat-label>
            <svg matPrefix class="champ-icone" lucideSearch aria-hidden="true"></svg>
            <input matInput formControlName="recherche" placeholder="Nom, référence, commune…" autocomplete="off" />
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>Terrain visité</mat-label>
            <svg matPrefix class="champ-icone" lucideMapPin aria-hidden="true"></svg>
            <mat-select formControlName="terrainId">
              @for (terrain of terrains(); track terrain.id) {
                <mat-option [value]="terrain.id">{{ terrain.referenceInterne }} — {{ terrain.nom }}{{ terrain.commune ? ' · ' + terrain.commune : '' }}</mat-option>
              }
            </mat-select>
            @if (chargementTerrains()) {
              <mat-hint>Chargement des terrains…</mat-hint>
            } @else if (!terrains().length) {
              <mat-hint>Aucun terrain ne correspond : choisissez « Un autre lieu » s’il n’est pas dans le catalogue.</mat-hint>
            }
          </mat-form-field>
        } @else {
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>Lieu visité</mat-label>
            <svg matPrefix class="champ-icone" lucideMapPin aria-hidden="true"></svg>
            <input matInput formControlName="lieu" maxlength="300" placeholder="Ex. Espace repéré près du marché de Saly" />
          </mat-form-field>
        }
        <div class="ligne">
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>Commune</mat-label>
            <svg matPrefix class="champ-icone" lucideBuilding2 aria-hidden="true"></svg>
            <input matInput formControlName="commune" maxlength="120" />
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>Motif de la visite</mat-label>
            <svg matPrefix class="champ-icone" lucideBriefcase aria-hidden="true"></svg>
            <mat-select formControlName="motif">
              @for (motif of options()?.motifs ?? []; track motif.valeur) {
                <mat-option [value]="motif.valeur">{{ motif.libelle }}</mat-option>
              }
            </mat-select>
          </mat-form-field>
        </div>
        <div class="ligne">
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>Date de la visite</mat-label>
            <svg matPrefix class="champ-icone" lucideCalendar aria-hidden="true"></svg>
            <input matInput type="date" formControlName="dateVisite" [max]="aujourdhui" />
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>Heure (facultatif)</mat-label>
            <svg matPrefix class="champ-icone" lucideClock aria-hidden="true"></svg>
            <input matInput type="time" formControlName="heure" />
          </mat-form-field>
        </div>
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Équipe présente</mat-label>
          <svg matPrefix class="champ-icone" lucideUsers aria-hidden="true"></svg>
          <input matInput formControlName="equipe" maxlength="300" placeholder="Les personnes qui étaient sur place" />
        </mat-form-field>
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Coordonnées GPS (facultatif)</mat-label>
          <svg matPrefix class="champ-icone" lucideMapPin aria-hidden="true"></svg>
          <input matInput formControlName="gps" placeholder="14.4167, -16.9667" autocomplete="off" />
          <mat-hint>
            @if (form.errors?.['gps']) {
              Coordonnées illisibles : deux nombres, par exemple 14.4167, -16.9667.
            } @else {
              Celles relevées sur place (Google Maps : appui long sur le lieu). Pas celles de votre position actuelle.
            }
          </mat-hint>
        </mat-form-field>
      </section>

      <section class="bloc" aria-labelledby="titre-vu">
        <header class="bloc__tete">
          <span class="num" aria-hidden="true">2</span>
          <div>
            <h2 id="titre-vu">Ce qui a été vu</h2>
            <p class="aide">Seulement ce qui est utile : laissez vide ce qui n’a rien donné.</p>
          </div>
        </header>
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Accès</mat-label>
          <svg matPrefix class="champ-icone champ-icone--haut" lucideRoute aria-hidden="true"></svg>
          <textarea matInput rows="2" formControlName="acces" maxlength="2000" placeholder="Route, piste, praticable en toute saison ?"></textarea>
        </mat-form-field>
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Environnement</mat-label>
          <svg matPrefix class="champ-icone champ-icone--haut" lucideLeaf aria-hidden="true"></svg>
          <textarea matInput rows="2" formControlName="environnement" maxlength="2000" placeholder="Voisinage, lotissement, équipements proches…"></textarea>
        </mat-form-field>
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Occupation apparente</mat-label>
          <svg matPrefix class="champ-icone champ-icone--haut" lucideEye aria-hidden="true"></svg>
          <textarea matInput rows="2" formControlName="occupation" maxlength="2000" placeholder="Libre, cultivé, occupé par quelqu’un ?"></textarea>
        </mat-form-field>
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Constructions</mat-label>
          <svg matPrefix class="champ-icone champ-icone--haut" lucideConstruction aria-hidden="true"></svg>
          <textarea matInput rows="2" formControlName="constructions" maxlength="2000" placeholder="Murs, bâtiments, fondations…"></textarea>
        </mat-form-field>
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Risques ou points d’attention</mat-label>
          <svg matPrefix class="champ-icone champ-icone--haut" lucideTriangleAlert aria-hidden="true"></svg>
          <textarea matInput rows="2" formControlName="risques" maxlength="2000" placeholder="Inondation, litige apparent, bornes absentes…"></textarea>
        </mat-form-field>
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Autres observations</mat-label>
          <svg matPrefix class="champ-icone champ-icone--haut" lucideSquarePen aria-hidden="true"></svg>
          <textarea matInput rows="3" formControlName="observations" maxlength="4000"></textarea>
        </mat-form-field>
      </section>

      <section class="bloc" aria-labelledby="titre-conclusion">
        <header class="bloc__tete">
          <span class="num" aria-hidden="true">3</span>
          <h2 id="titre-conclusion">Conclusion</h2>
        </header>
        <div class="conclusions" role="radiogroup" aria-label="Conclusion de la visite">
          @for (conclusion of options()?.conclusions ?? []; track conclusion.valeur) {
            <label [class]="'conclusion conclusion--' + conclusion.valeur" [class.is-actif]="form.controls.conclusion.value === conclusion.valeur">
              <input type="radio" formControlName="conclusion" [value]="conclusion.valeur" />
              <strong>{{ conclusion.libelle }}</strong>
              <small>{{ aideConclusion(conclusion.valeur) }}</small>
            </label>
          }
        </div>
        @if (form.controls.conclusion.value !== 'rien_a_signaler') {
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>Suite à donner</mat-label>
            <svg matPrefix class="champ-icone champ-icone--haut" lucideSquarePen aria-hidden="true"></svg>
            <textarea matInput rows="2" formControlName="suite" maxlength="2000" placeholder="Que faut-il faire, et qui s’en occupe ?"></textarea>
            @if (form.controls.conclusion.value === 'a_traiter') {
              <mat-hint>Les responsables des terrains sont prévenus à l’enregistrement.</mat-hint>
            }
          </mat-form-field>
        }
      </section>
    </form>
  `,
  styles: `
    :host { display: block; }
    .formulaire { display: grid; gap: 18px; }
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
    .aide { margin: 2px 0 0; color: var(--mtm-text-muted); font-size: var(--mtm-fs-sm); }
    .champ-icone { width: 18px; height: 18px; margin: 0 10px 0 14px; color: var(--mtm-text-muted); }
    .champ-icone--haut { align-self: flex-start; margin-top: 18px; }
    .ligne { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 14px; }
    .modes { display: flex; flex-wrap: wrap; gap: 10px; }
    .modes label {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      min-height: 44px;
      padding: 8px 16px;
      border: 1px solid var(--mtm-border);
      border-radius: var(--mtm-radius-pill);
      background: var(--mtm-card-bg);
      font-weight: 600;
      cursor: pointer;
    }
    .modes label svg { width: 18px; height: 18px; }
    .modes input { position: absolute; opacity: 0; width: 1px; height: 1px; }
    .modes label:focus-within { outline: 2px solid var(--mtm-primary); outline-offset: 2px; }
    .modes label.is-actif { border-color: var(--mtm-primary); background: var(--mtm-primary); color: #fff; }
    .lieu-fixe { margin: 0; padding: 10px 12px; border-radius: var(--mtm-radius-md); background: var(--mtm-bg-surface); }
    .conclusions { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 10px; }
    .conclusion { display: grid; gap: 2px; padding: 12px 14px; border: 1.5px solid var(--mtm-border); border-radius: var(--mtm-radius-md); cursor: pointer; }
    .conclusion input { position: absolute; opacity: 0; width: 1px; height: 1px; }
    .conclusion small { color: var(--mtm-text-muted); font-size: var(--mtm-fs-sm); }
    .conclusion:focus-within { outline: 2px solid var(--mtm-primary); outline-offset: 2px; }
    .conclusion--rien_a_signaler.is-actif { border-color: var(--mtm-success); background: var(--mtm-success-bg); }
    .conclusion--a_surveiller.is-actif { border-color: var(--mtm-warning); background: var(--mtm-warning-bg); }
    .conclusion--a_traiter.is-actif { border-color: var(--mtm-error); background: var(--mtm-error-bg); }
  `,
})
export class VisiteFormulaire implements OnInit {
  private readonly formBuilder = inject(FormBuilder);
  private readonly terrainsApi = inject(TerrainsApiService);

  readonly options = input<OptionsVisites | null>(null);
  /** La visite à modifier ; absente pour une nouvelle visite. */
  readonly initial = input<VisiteDetail | null>(null);
  readonly edition = computed(() => this.initial() !== null);
  /** Terrain à présélectionner (depuis sa fiche : « Enregistrer une visite »). */
  readonly terrainPresele = input<{ id: string; nom: string; referenceInterne: string; commune: string | null } | null>(null);

  protected readonly aujourdhui = aujourdhui();
  protected readonly terrains = signal<TerrainListItem[]>([]);
  protected readonly chargementTerrains = signal(false);

  readonly form = this.formBuilder.nonNullable.group(
    {
      mode: 'catalogue' as 'catalogue' | 'libre',
      recherche: '',
      terrainId: '',
      lieu: '',
      commune: '',
      dateVisite: [aujourdhui(), Validators.required],
      heure: '',
      motif: 'premiere' as MotifVisite,
      equipe: '',
      gps: '',
      acces: '',
      environnement: '',
      occupation: '',
      constructions: '',
      risques: '',
      observations: '',
      conclusion: 'rien_a_signaler' as ConclusionVisite,
      suite: '',
    },
    { validators: formulaireValide },
  );

  constructor() {
    // En modification, le formulaire reprend la visite ; le lieu (terrain ou texte) se règle selon ce qu'elle a déjà.
    effect(() => {
      const v = this.initial();
      if (!v) return;
      this.form.reset({
        mode: v.terrain ? 'catalogue' : 'libre',
        recherche: '',
        terrainId: v.terrain?.id ?? '',
        lieu: v.lieu ?? '',
        commune: v.commune ?? '',
        dateVisite: v.dateVisite.slice(0, 10),
        heure: v.heure ?? '',
        motif: v.motif,
        equipe: v.equipe ?? '',
        gps: v.latitude !== null && v.longitude !== null ? `${v.latitude}, ${v.longitude}` : '',
        acces: v.acces ?? '',
        environnement: v.environnement ?? '',
        occupation: v.occupation ?? '',
        constructions: v.constructions ?? '',
        risques: v.risques ?? '',
        observations: v.observations ?? '',
        conclusion: v.conclusion,
        suite: v.suite ?? '',
      });
    });
    effect(() => {
      const terrain = this.terrainPresele();
      if (!terrain || this.initial()) return;
      this.terrains.update((liste) => (liste.some((t) => t.id === terrain.id) ? liste : [{ ...terrain } as TerrainListItem, ...liste]));
      this.form.patchValue({ mode: 'catalogue', terrainId: terrain.id, commune: this.form.controls.commune.value || (terrain.commune ?? '') });
    });
    this.form.controls.recherche.valueChanges
      .pipe(debounceTime(300), distinctUntilChanged(), takeUntilDestroyed())
      .subscribe((terme) => this.chercherTerrains(terme));
  }

  ngOnInit(): void {
    if (!this.edition()) this.chercherTerrains('');
  }

  private chercherTerrains(terme: string): void {
    this.chargementTerrains.set(true);
    this.terrainsApi.findAll({ search: terme.trim() || undefined, pageSize: 30 }).subscribe({
      next: (page) => {
        // Le terrain déjà choisi reste dans la liste même si la recherche change.
        const choisi = this.form.controls.terrainId.value;
        const gardes = this.terrains().filter((t) => t.id === choisi && !page.items.some((i) => i.id === choisi));
        this.terrains.set([...gardes, ...page.items]);
        this.chargementTerrains.set(false);
      },
      error: () => {
        this.terrains.set([]);
        this.chargementTerrains.set(false);
      },
    });
  }

  protected aideConclusion(conclusion: ConclusionVisite): string {
    return {
      rien_a_signaler: 'Tout est normal, rien à faire.',
      a_surveiller: 'Un point à revoir lors d’une prochaine visite.',
      a_traiter: 'Une action est nécessaire : les responsables sont prévenus.',
    }[conclusion];
  }

  /** Ce que la visite contient, prêt à être envoyé à l'API (les champs vides sont envoyés vides : ils effacent en modification). */
  valeur(): ContenuVisite & { dateVisite: string } {
    const v = this.form.getRawValue();
    const gps = lireCoordonnees(v.gps);
    const position = gps && gps !== 'invalide' ? gps : null;
    const modification = this.edition();
    const contenu: ContenuVisite & { dateVisite: string } = {
      dateVisite: v.dateVisite,
      commune: v.commune.trim(),
      heure: v.heure,
      motif: v.motif,
      equipe: v.equipe.trim(),
      acces: v.acces.trim(),
      environnement: v.environnement.trim(),
      occupation: v.occupation.trim(),
      constructions: v.constructions.trim(),
      risques: v.risques.trim(),
      observations: v.observations.trim(),
      conclusion: v.conclusion,
      suite: v.conclusion === 'rien_a_signaler' ? '' : v.suite.trim(),
      ...(position ? position : {}),
    };
    if (!modification) {
      if (v.mode === 'catalogue') contenu.terrainId = v.terrainId;
      else contenu.lieu = v.lieu.trim();
    } else if (!this.initial()?.terrain) {
      contenu.lieu = v.lieu.trim();
    }
    return contenu;
  }

  get valide(): boolean {
    return this.form.valid;
  }
}
