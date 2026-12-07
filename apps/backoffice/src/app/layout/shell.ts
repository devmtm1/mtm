import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { LucideLandmark } from '@lucide/angular';
import { BreakpointObserver } from '@angular/cdk/layout';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { MatSidenavModule } from '@angular/material/sidenav';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { filter, map, startWith } from 'rxjs';
import { Sidebar } from './sidebar/sidebar';
import { Header } from './header/header';
import { SousNavigation } from './sous-navigation/sous-navigation';
import { BarreProgression } from './barre-progression/barre-progression';
import { BandeauConnexion } from './bandeau-connexion/bandeau-connexion';
import { espaceDe, type Espace } from './navigation-config';
import { RenouvellementSessionService } from '../core/services/renouvellement-session.service';

const SIDEBAR_COLLAPSED_KEY = 'mtm.sidebar-collapsed';

/**
 * Coquille applicative : assemble le sidebar et le header autour du contenu
 * routé. Détient uniquement l'état de mise en page (repli du sidebar,
 * mode responsive) — aucune logique métier.
 *
 * Responsive :
 * - ≥ 1024px : sidenav `side` permanent, repliable (icônes seules).
 * - < 1024px : sidenav `over` (overlay + backdrop), fermé après navigation.
 */
@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, LucideLandmark, MatSidenavModule, Sidebar, Header, SousNavigation, BarreProgression, BandeauConnexion],
  templateUrl: './shell.html',
  styleUrl: './shell.scss',
})
export class Shell {
  private readonly breakpointObserver = inject(BreakpointObserver);
  private readonly router = inject(Router);
  // Renouvelle le jeton d'accès avant son expiration : les requêtes partent presque toujours avec un jeton valide.
  private readonly renouvellement = inject(RenouvellementSessionService);

  /** Sidebar compact (icônes seules) — persisté entre les sessions. */
  readonly collapsed = signal(Shell.readStoredCollapsed());

  /** Vue étroite : le sidebar devient un overlay. */
  private readonly isMobile = toSignal(
    this.breakpointObserver.observe('(max-width: 1023px)').pipe(map((state) => state.matches)),
    { initialValue: false },
  );

  /** L'application affichée : l'ERP, ou l'espace Comptabilité (son menu, son en-tête), selon l'adresse. */
  protected readonly espace = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      startWith(null),
      map(() => espaceDe(this.router.url)),
    ),
    { initialValue: espaceDe(this.router.url) },
  );

  /** L'espace qu'on vient d'ouvrir : un rideau à son nom couvre l'écran un instant, pour sentir qu'on a changé d'application. */
  protected readonly passage = signal<Espace | null>(null);
  private espaceAffiche: Espace = espaceDe(this.router.url);
  private minuteur: ReturnType<typeof setTimeout> | undefined;

  protected readonly sidenavMode = computed(() => (this.isMobile() ? 'over' : 'side'));
  protected readonly sidenavOpened = signal(true);

  constructor() {
    effect(() => {
      const cible = this.espace();
      untracked(() => {
        if (cible === this.espaceAffiche) return;
        this.espaceAffiche = cible;
        // Les personnes qui réduisent les animations n'ont pas de rideau.
        if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
        clearTimeout(this.minuteur);
        this.passage.set(cible);
        this.minuteur = setTimeout(() => this.passage.set(null), 1100);
      });
    });

    // Desktop : ouvert ; mobile : fermé au basculement de breakpoint.
    effect(() => {
      this.sidenavOpened.set(!this.isMobile());
    });

    // Ferme l'overlay après chaque navigation sur petit écran.
    this.router.events
      .pipe(
        takeUntilDestroyed(),
        filter((event) => event instanceof NavigationEnd),
      )
      .subscribe(() => {
        if (this.isMobile()) {
          this.sidenavOpened.set(false);
        }
      });
  }

  protected toggleSidenav(): void {
    if (this.isMobile()) {
      this.sidenavOpened.update((opened) => !opened);
      return;
    }
    this.collapsed.update((value) => {
      Shell.persistCollapsed(!value);
      return !value;
    });
  }

  private static readStoredCollapsed(): boolean {
    try {
      return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === 'true';
    } catch {
      return false;
    }
  }

  private static persistCollapsed(collapsed: boolean): void {
    try {
      localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(collapsed));
    } catch {
      // Stockage indisponible (navigation privée stricte...) : état non persisté.
    }
  }
}