import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DecimalPipe } from '@angular/common';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import {
  LucideList,
  LucidePlus,
  LucideRefreshCw,
  LucideSearch,
  LucideUsers,
  LucideX,
} from '@lucide/angular';
import { debounceTime } from 'rxjs/operators';
import {
  ComptabiliteApiService,
  TYPES_TIERS,
  type CompteTiers,
  type PageTiers,
  type TypeTiers,
} from '../../core/services/api/comptabilite-api.service';
import { SessionService } from '../../core/services/session.service';
import { NotificationService } from '../../shared/services/notification.service';
import { Pagination } from '../../shared/components/pagination/pagination';

/** « 30 j · Virement » : les conditions de règlement en une ligne, ou null s'il n'y en a pas. */
export function conditionsEnTexte(
  t: Pick<CompteTiers, 'delaiReglementJours' | 'libelleModeReglement'>,
): string | null {
  const morceaux = [
    t.delaiReglementJours !== null ? `${t.delaiReglementJours} j` : null,
    t.libelleModeReglement,
  ].filter(Boolean);
  return morceaux.length ? morceaux.join(' · ') : null;
}

/**
 * Le plan tiers : un compte par client, locataire, propriétaire, fournisseur et salarié, avec son code stable (LOC00012).
 * Les comptes naissent avec les fiches de l'ERP ; « Créer les comptes manquants » rattrape les fiches plus anciennes.
 */
@Component({
  selector: 'app-plan-tiers',
  standalone: true,
  imports: [
    DecimalPipe,
    ReactiveFormsModule,
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    Pagination,
    LucideList,
    LucidePlus,
    LucideRefreshCw,
    LucideSearch,
    LucideUsers,
    LucideX,
  ],
  templateUrl: './plan-tiers.html',
  styleUrls: ['./comptabilite.scss', './parametres-comptables.scss'],
  styles: `
    @media (max-width: 720px) {
      /* Deux boutons aux libellés longs : un par ligne sur téléphone. */
      .barre-plan__actions--empilees {
        grid-template-columns: minmax(0, 1fr);
      }
    }
  `,
})
export class PlanTiersPage implements OnInit {
  private readonly api = inject(ComptabiliteApiService);
  private readonly notify = inject(NotificationService);
  private readonly session = inject(SessionService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly peutSynchroniser = this.session.hasPermission('comptabilite:administrer');
  protected readonly peutCreer = this.session.hasPermission('comptabilite:creer');
  protected readonly types = TYPES_TIERS;
  protected readonly tailles = [50, 100, 200];
  protected readonly conditions = conditionsEnTexte;

  protected readonly loading = signal(true);
  protected readonly chargement = signal(false);
  protected readonly synchronisation = signal(false);
  protected readonly resultat = signal<PageTiers | null>(null);
  protected readonly type = signal<TypeTiers | null>(null);
  protected readonly sommeil = signal(false);
  protected readonly page = signal(1);
  protected readonly taillePage = signal(50);
  protected readonly recherche = new FormControl('', { nonNullable: true });

  protected readonly total = computed(() => {
    const parType = this.resultat()?.parType;
    return parType ? Object.values(parType).reduce((a, b) => a + b, 0) : 0;
  });
  protected readonly titre = computed(() => {
    const q = this.recherche.value.trim();
    if (q) return `Recherche « ${q} »`;
    const t = this.type();
    return t ? (TYPES_TIERS.find((x) => x.valeur === t)?.pluriel ?? 'Tiers') : 'Tous les tiers';
  });

  ngOnInit(): void {
    const params = this.route.snapshot.queryParamMap;
    const type = params.get('type') as TypeTiers | null;
    if (type && TYPES_TIERS.some((t) => t.valeur === type)) this.type.set(type);
    this.recherche.setValue(params.get('q') ?? '', { emitEvent: false });
    this.sommeil.set(params.get('sommeil') === '1');
    this.recherche.valueChanges
      .pipe(debounceTime(300), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.page.set(1);
        this.charger();
      });
    this.charger();
  }

  protected choisirType(type: TypeTiers | null): void {
    this.type.set(type);
    this.page.set(1);
    this.charger();
  }

  protected basculerSommeil(): void {
    this.sommeil.set(!this.sommeil());
    this.page.set(1);
    this.charger();
  }

  protected effacerRecherche(): void {
    this.recherche.setValue('');
  }

  protected allerPage(page: number): void {
    this.page.set(page);
    this.charger();
  }

  protected changerTaille(taille: number): void {
    this.taillePage.set(taille);
    this.page.set(1);
    this.charger();
  }

  protected synchroniser(): void {
    this.synchronisation.set(true);
    this.api.synchroniserTiers().subscribe({
      next: (r) => {
        this.synchronisation.set(false);
        const morceaux = TYPES_TIERS.filter((t) => r.crees[t.valeur] > 0).map(
          (t) =>
            `${r.crees[t.valeur]} ${(r.crees[t.valeur] > 1 ? t.pluriel : t.libelle).toLowerCase()}`,
        );
        this.notify.success(
          r.total === 0
            ? 'Chaque fiche a déjà son compte'
            : `Comptes créés : ${morceaux.join(', ')}`,
        );
        this.charger();
      },
      error: (error: unknown) => {
        this.synchronisation.set(false);
        this.notify.error(error, 'Création impossible');
      },
    });
  }

  protected compteDuType(type: TypeTiers): number {
    return this.resultat()?.parType[type] ?? 0;
  }

  private charger(): void {
    this.chargement.set(true);
    const q = this.recherche.value.trim();
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { type: this.type(), q: q || null, sommeil: this.sommeil() ? '1' : null },
      replaceUrl: true,
    });
    this.api
      .tiers({
        type: this.type(),
        q,
        sommeil: this.sommeil(),
        page: this.page(),
        taille: this.taillePage(),
      })
      .subscribe({
        next: (r) => {
          this.resultat.set(r);
          this.loading.set(false);
          this.chargement.set(false);
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.chargement.set(false);
          this.notify.error(error, 'Chargement impossible');
        },
      });
  }
}
