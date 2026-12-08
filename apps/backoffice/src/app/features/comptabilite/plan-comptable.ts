import {
  Component,
  DestroyRef,
  ElementRef,
  OnInit,
  afterRenderEffect,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { DatePipe, DecimalPipe } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatMenuModule } from '@angular/material/menu';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import {
  LucideBookOpen,
  LucideCheck,
  LucideClock,
  LucideEllipsis,
  LucideExternalLink,
  LucideList,
  LucideListChecks,
  LucideMoon,
  LucidePlus,
  LucideScale,
  LucideSearch,
  LucideSun,
  LucideUpload,
  LucideX,
} from '@lucide/angular';
import { Pagination } from '../../shared/components/pagination/pagination';
import { debounceTime } from 'rxjs/operators';
import {
  ComptabiliteApiService,
  type ClassePlan,
  type CompteGeneral,
} from '../../core/services/api/comptabilite-api.service';
import { SessionService } from '../../core/services/session.service';
import { NotificationService } from '../../shared/services/notification.service';

/** Le nom court de chaque classe, pour les onglets. */
export const NOMS_COURTS_CLASSES: Record<number, string> = {
  1: 'Capitaux',
  2: 'Immobilisations',
  3: 'Stocks',
  4: 'Tiers',
  5: 'Trésorerie',
  6: 'Charges',
  7: 'Produits',
  8: 'Autres charges et produits',
  9: 'Hors bilan',
};

/**
 * Plan comptable SYSCOHADA : les comptes de MTM rangés par classe, comme dans Sage. Un compte en gras regroupe des
 * sous-comptes ; les écritures se passent sur les autres. La classe ouverte et la recherche restent dans l'adresse : on
 * revient d'une fiche au même endroit.
 *
 * Le mode « Choisir les comptes de MTM » montre une case par compte : cochée, le compte sert ; décochée, il est en sommeil
 * avec ses sous-comptes. Le plan SYSCOHADA reste complet, mais la saisie ne propose que les comptes dont MTM se sert.
 */
@Component({
  selector: 'app-plan-comptable',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatSlideToggleModule,
    MatMenuModule,
    DatePipe,
    DecimalPipe,
    Pagination,
    LucideBookOpen,
    LucideCheck,
    LucideClock,
    LucideEllipsis,
    LucideExternalLink,
    LucideList,
    LucideMoon,
    LucideScale,
    LucideSun,
    LucideListChecks,
    LucidePlus,
    LucideSearch,
    LucideUpload,
    LucideX,
  ],
  templateUrl: './plan-comptable.html',
  styleUrl: './comptabilite.scss',
})
export class PlanComptablePage implements OnInit {
  private readonly api = inject(ComptabiliteApiService);
  private readonly notify = inject(NotificationService);
  private readonly session = inject(SessionService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly hote = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly peutParametrer = this.session.hasPermission('comptabilite:administrer');
  protected readonly nomsCourts = NOMS_COURTS_CLASSES;

  protected readonly loading = signal(true);
  protected readonly classes = signal<ClassePlan[]>([]);
  protected readonly comptes = signal<CompteGeneral[]>([]);
  protected readonly classe = signal(Number(this.route.snapshot.queryParamMap.get('classe')) || 1);
  protected readonly sommeil = signal(this.route.snapshot.queryParamMap.get('sommeil') === '1');
  protected readonly recherche = new FormControl(this.route.snapshot.queryParamMap.get('q') ?? '', {
    nonNullable: true,
  });
  protected readonly enRecherche = signal(Boolean(this.recherche.value.trim()));
  protected readonly chargement = signal(false);
  protected readonly completion = signal(false);
  /** Mode « Choisir les comptes de MTM » : une case par compte, tous les comptes affichés. */
  protected readonly tri = signal(this.route.snapshot.queryParamMap.get('tri') === '1');
  /** Le compte dont le statut est en train de changer : les cases attendent la réponse. */
  protected readonly basculement = signal<string | null>(null);

  /** Pagination de la liste : une classe compte jusqu'à 300 comptes. */
  protected readonly tailles = [50, 100, 200] as const;
  protected readonly page = signal(1);
  protected readonly taillePage = signal(100);
  protected readonly comptesAffiches = computed(() => {
    const debut = (this.page() - 1) * this.taillePage();
    return this.comptes().slice(debut, debut + this.taillePage());
  });

  /** Les chiffres du plan entier, pour l'en-tête. */
  protected readonly totaux = computed(() => {
    const comptes = this.classes().reduce((n, c) => n + c.comptes, 0);
    const enSommeil = this.classes().reduce((n, c) => n + c.enSommeil, 0);
    return { comptes, enSommeil, utilises: comptes - enSommeil };
  });

  protected readonly planVide = computed(
    () => this.classes().length > 0 && this.classes().every((c) => c.comptes === 0),
  );
  protected readonly classeOuverte = computed(
    () => this.classes().find((c) => c.numero === this.classe()) ?? null,
  );

  constructor() {
    // Sur un écran étroit, la barre des classes défile : la classe ouverte reste visible.
    afterRenderEffect(() => {
      this.classe();
      this.classes();
      // Les onglets n'existent qu'une fois le premier chargement fini.
      this.loading();
      this.hote.nativeElement
        .querySelector('.onglets .is-actif')
        ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
  }

  ngOnInit(): void {
    this.recherche.valueChanges
      .pipe(debounceTime(250), takeUntilDestroyed(this.destroyRef))
      .subscribe((q) => {
        this.enRecherche.set(Boolean(q.trim()));
        this.page.set(1);
        this.memoriser();
        this.chargerComptes();
      });
    this.api.classes().subscribe({
      next: (classes) => {
        this.classes.set(classes);
        this.chargerComptes();
      },
      error: (error: unknown) => {
        this.loading.set(false);
        this.notify.error(error, 'Impossible de charger le plan comptable');
      },
    });
  }

  protected choisirClasse(numero: number): void {
    this.recherche.setValue('', { emitEvent: false });
    this.enRecherche.set(false);
    this.classe.set(numero);
    this.page.set(1);
    this.memoriser();
    this.chargerComptes();
  }

  protected allerPage(page: number): void {
    this.page.set(page);
    this.hote.nativeElement.querySelector('.liste-comptes')?.scrollIntoView({ block: 'start' });
  }

  protected changerTaille(taille: number): void {
    this.taillePage.set(taille);
    this.page.set(1);
  }

  protected ajouterSousCompte(compte: CompteGeneral): void {
    void this.router.navigate(['/comptabilite/plan/nouveau'], {
      queryParams: { parent: compte.numero },
    });
  }

  protected basculerSommeil(): void {
    this.sommeil.update((v) => !v);
    this.page.set(1);
    this.memoriser();
    this.chargerComptes();
  }

  protected basculerTri(): void {
    this.tri.update((v) => !v);
    this.page.set(1);
    this.memoriser();
    this.chargerComptes();
  }

  /** Une case cochée : le compte sert à MTM. Pour une classe, cochée tant qu'un de ses comptes sert. */
  protected utilise(compte: CompteGeneral): boolean {
    if (compte.niveau > 1) return compte.statut === 'actif';
    const classe = this.classes().find((c) => String(c.numero) === compte.numero);
    return !classe || classe.enSommeil < classe.comptes - 1;
  }

  /** Décocher endort le compte et ses sous-comptes ; cocher le réveille avec eux et avec les comptes au-dessus. */
  protected basculerUtilise(compte: CompteGeneral): void {
    const statut = this.utilise(compte) ? 'sommeil' : 'actif';
    this.basculement.set(compte.numero);
    this.api.changerStatutBranche(compte.numero, statut).subscribe({
      next: ({ modifies }) => {
        this.basculement.set(null);
        if (modifies > 1) {
          this.notify.success(
            statut === 'sommeil'
              ? `${modifies} comptes mis en sommeil`
              : `${modifies} comptes réactivés`,
          );
        } else if (modifies === 1 && !this.tri()) {
          this.notify.success(
            statut === 'sommeil'
              ? `Compte ${compte.numero} mis en sommeil`
              : `Compte ${compte.numero} réactivé`,
          );
        }
        this.api.classes().subscribe((classes) => this.classes.set(classes));
        this.chargerComptes();
      },
      error: (error: unknown) => {
        this.basculement.set(null);
        this.notify.error(error, 'Changement impossible');
        this.chargerComptes();
      },
    });
  }

  protected effacerRecherche(): void {
    this.recherche.setValue('');
  }

  protected chargerPlanDeReference(): void {
    this.completion.set(true);
    this.api.completerPlan().subscribe({
      next: ({ ajoutes }) => {
        this.completion.set(false);
        this.notify.success(`${ajoutes} comptes du plan SYSCOHADA ajoutés`);
        this.api.classes().subscribe((classes) => this.classes.set(classes));
        this.chargerComptes();
      },
      error: (error: unknown) => {
        this.completion.set(false);
        this.notify.error(error, 'Chargement impossible');
      },
    });
  }

  /** Décalage de l'intitulé selon la profondeur du compte dans le plan. */
  protected retrait(compte: CompteGeneral): number {
    return Math.min(Math.max(compte.niveau - 2, 0), 6) * 16;
  }

  private chargerComptes(): void {
    this.chargement.set(true);
    const q = this.recherche.value.trim();
    this.api
      .comptes({
        classe: q ? undefined : this.classe(),
        q: q || undefined,
        // En mode choix, les comptes en sommeil s'affichent aussi : ce sont les cases à recocher.
        sommeil: this.sommeil() || this.tri(),
      })
      .subscribe({
        next: (comptes) => {
          this.comptes.set(comptes);
          this.chargement.set(false);
          this.loading.set(false);
        },
        error: (error: unknown) => {
          this.chargement.set(false);
          this.loading.set(false);
          this.notify.error(error, 'Impossible de charger les comptes');
        },
      });
  }

  /** La classe, la recherche, l'option « en sommeil » et le mode choix restent dans l'adresse. */
  private memoriser(): void {
    const q = this.recherche.value.trim();
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        classe: q ? null : this.classe(),
        q: q || null,
        sommeil: this.sommeil() ? 1 : null,
        tri: this.tri() ? 1 : null,
      },
      replaceUrl: true,
    });
  }
}
