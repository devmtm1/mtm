import { Injectable, computed, inject, signal } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import { ComptabiliteApiService, type ExerciceResume } from './api/comptabilite-api.service';

const CLE_STOCKAGE = 'mtm.compta.exercice';

/** Adresse de passage, sans contenu, qui fait recharger la page sur l'exercice choisi. */
export const ROUTE_CHANGEMENT_EXERCICE = '/comptabilite/changement-exercice';

/** L'exercice proposé quand rien n'est choisi : celui du jour, sinon le plus récent. */
export function exerciceParDefaut(
  exercices: ExerciceResume[],
  jour = new Date().toISOString().slice(0, 10),
): ExerciceResume | null {
  return (
    exercices.find((e) => e.debut <= jour && jour <= e.fin) ??
    [...exercices].sort((a, b) => b.fin.localeCompare(a.fin))[0] ??
    null
  );
}

function lire(): string | null {
  try {
    return window.localStorage.getItem(CLE_STOCKAGE);
  } catch {
    return null;
  }
}

/**
 * L'exercice sur lequel travaille la comptable, choisi une seule fois dans l'en-tête de l'espace Comptabilité et
 * retenu sur l'appareil. Les pages le prennent quand l'adresse n'en précise pas ; quand une page change d'exercice
 * (paramètre `exercice` de l'adresse), l'en-tête suit.
 */
@Injectable({ providedIn: 'root' })
export class ExerciceCourantService {
  private readonly api = inject(ComptabiliteApiService);
  private readonly router = inject(Router);

  /** Les exercices, une fois chargés ; `null` avant. */
  readonly exercices = signal<ExerciceResume[] | null>(null);
  private readonly choisi = signal<string | null>(lire());
  private enCours = false;

  /** L'exercice affiché : celui choisi s'il existe encore, sinon celui du jour. */
  readonly courant = computed(() => {
    const liste = this.exercices();
    if (!liste?.length) return null;
    return liste.find((e) => e.id === this.choisi()) ?? exerciceParDefaut(liste);
  });

  constructor() {
    this.router.events.pipe(filter((e) => e instanceof NavigationEnd)).subscribe(() => {
      const arbre = this.router.parseUrl(this.router.url);
      const id = arbre.queryParams['exercice'];
      if (typeof id === 'string' && id && this.router.url.startsWith('/comptabilite'))
        this.retenir(id);
    });
  }

  /** L'exercice choisi par la personne, pour une page dont l'adresse n'en précise pas ; `null` : rien de choisi. */
  id(): string | null {
    return this.choisi();
  }

  /** Charge la liste (une fois ; `forcer` pour la relire, après une création ou une clôture). */
  charger(forcer = false): void {
    if (this.enCours || (this.exercices() && !forcer)) return;
    this.enCours = true;
    this.api.exercices().subscribe({
      next: (liste) => {
        this.enCours = false;
        this.exercices.set(liste);
      },
      error: () => {
        this.enCours = false;
        if (!this.exercices()) this.exercices.set([]);
      },
    });
  }

  /**
   * Choisit un exercice et recharge la page affichée dessus. Le passage par une adresse vide fait recréer la page
   * (elle relit son exercice) ; une page en cours de saisie demande d'abord confirmation, comme pour toute sortie.
   */
  choisir(id: string): void {
    const arbre = this.router.parseUrl(this.router.url);
    arbre.queryParams = { ...arbre.queryParams, exercice: id };
    const cible = this.router.serializeUrl(arbre);
    void this.router
      .navigateByUrl(ROUTE_CHANGEMENT_EXERCICE, { skipLocationChange: true })
      .then((parti) => {
        if (!parti) return;
        this.retenir(id);
        void this.router.navigateByUrl(cible, { replaceUrl: true });
      });
  }

  private retenir(id: string): void {
    if (this.choisi() === id) return;
    this.choisi.set(id);
    try {
      window.localStorage.setItem(CLE_STOCKAGE, id);
    } catch {
      /* stockage indisponible : le choix vaut pour la visite */
    }
  }
}
