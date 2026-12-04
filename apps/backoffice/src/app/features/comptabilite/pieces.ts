import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DatePipe, DecimalPipe } from '@angular/common';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import {
  LucideBookOpen,
  LucideList,
  LucidePaperclip,
  LucidePlus,
  LucideSearch,
  LucideX,
} from '@lucide/angular';
import { debounceTime } from 'rxjs/operators';
import {
  ComptabiliteApiService,
  type JournalComptable,
  type PagePieces,
  type StatutPiece,
} from '../../core/services/api/comptabilite-api.service';
import { SessionService } from '../../core/services/session.service';
import { NotificationService } from '../../shared/services/notification.service';
import { Pagination } from '../../shared/components/pagination/pagination';

/**
 * Les pièces comptables : celles du brouillard, à contrôler et valider, et celles validées, numérotées dans leur journal.
 */
@Component({
  selector: 'app-pieces',
  standalone: true,
  imports: [
    DatePipe,
    DecimalPipe,
    ReactiveFormsModule,
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    Pagination,
    LucideBookOpen,
    LucideList,
    LucidePaperclip,
    LucidePlus,
    LucideSearch,
    LucideX,
  ],
  templateUrl: './pieces.html',
  styleUrls: ['./comptabilite.scss', './parametres-comptables.scss', './pieces.scss'],
})
export class PiecesPage implements OnInit {
  private readonly api = inject(ComptabiliteApiService);
  private readonly notify = inject(NotificationService);
  private readonly session = inject(SessionService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly peutSaisir = this.session.hasPermission('comptabilite:creer');
  protected readonly tailles = [50, 100, 200];

  protected readonly loading = signal(true);
  protected readonly chargement = signal(false);
  protected readonly resultat = signal<PagePieces | null>(null);
  protected readonly journaux = signal<JournalComptable[]>([]);
  protected readonly statut = signal<StatutPiece | null>(null);
  protected readonly journalId = new FormControl<string | null>(null);
  protected readonly page = signal(1);
  protected readonly taillePage = signal(50);
  protected readonly recherche = new FormControl('', { nonNullable: true });

  ngOnInit(): void {
    const params = this.route.snapshot.queryParamMap;
    const statut = params.get('statut');
    if (statut === 'brouillard' || statut === 'validee') this.statut.set(statut);
    this.recherche.setValue(params.get('q') ?? '', { emitEvent: false });
    this.journalId.setValue(params.get('journal'), { emitEvent: false });
    this.recherche.valueChanges
      .pipe(debounceTime(300), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.recommencer());
    this.journalId.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.recommencer());
    this.api.journaux().subscribe({ next: (j) => this.journaux.set(j) });
    this.charger();
  }

  protected choisirStatut(statut: StatutPiece | null): void {
    this.statut.set(statut);
    this.recommencer();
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
    this.recommencer();
  }

  protected compteur(statut: StatutPiece | null): number {
    const c = this.resultat()?.compteurs;
    if (!c) return 0;
    return statut ? c[statut] : c.brouillard + c.validee;
  }

  private recommencer(): void {
    this.page.set(1);
    this.charger();
  }

  private charger(): void {
    this.chargement.set(true);
    const q = this.recherche.value.trim();
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { statut: this.statut(), q: q || null, journal: this.journalId.value },
      replaceUrl: true,
    });
    this.api
      .pieces({
        statut: this.statut(),
        journalId: this.journalId.value,
        q,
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
