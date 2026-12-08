import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import {
  LucideDownload,
  LucideFileSpreadsheet,
  LucideScale,
  LucideTriangleAlert,
} from '@lucide/angular';
import { debounceTime } from 'rxjs/operators';
import type { Observable } from 'rxjs';
import { ExerciceCourantService } from '../../core/services/exercice-courant.service';
import {
  ComptabiliteApiService,
  type BalanceEtat,
  type EtatComptable,
  type ExerciceResume,
  type FiltreEtat,
  type GrandLivreEtat,
  type JournalComptable,
  type JournauxEtat,
  type PeriodeEtat,
  type TypeEtat,
} from '../../core/services/api/comptabilite-api.service';
import { SessionService } from '../../core/services/session.service';
import { NotificationService } from '../../shared/services/notification.service';
import { downloadBlob } from '../../shared/utils/download';
import { lignesAvecClasses, moisLisible, montantEtat, soldeEtat } from './etats.regles';

const VUES: { cle: EtatComptable; libelle: string }[] = [
  { cle: 'journaux', libelle: 'Journaux' },
  { cle: 'grand-livre', libelle: 'Grand livre' },
  { cle: 'balance', libelle: 'Balance' },
];

const CLASSES = [
  { numero: 1, libelle: 'Capitaux' },
  { numero: 2, libelle: 'Immobilisations' },
  { numero: 3, libelle: 'Stocks' },
  { numero: 4, libelle: 'Tiers' },
  { numero: 5, libelle: 'Trésorerie' },
  { numero: 6, libelle: 'Charges' },
  { numero: 7, libelle: 'Produits' },
  { numero: 8, libelle: 'Autres charges et produits' },
];

/**
 * Les états de la comptabilité, comme dans Sage : les journaux et leur centralisateur, le grand livre (général ou des
 * tiers) avec le solde ligne à ligne, la balance (générale ou des tiers). Tout part en PDF ou en Excel.
 */
@Component({
  selector: 'app-etats-comptables',
  standalone: true,
  imports: [
    DatePipe,
    ReactiveFormsModule,
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    LucideDownload,
    LucideFileSpreadsheet,
    LucideScale,
    LucideTriangleAlert,
  ],
  templateUrl: './etats-comptables.html',
  styleUrls: [
    './comptabilite.scss',
    './parametres-comptables.scss',
    './pieces.scss',
    './etats-comptables.scss',
  ],
})
export class EtatsComptablesPage implements OnInit {
  private readonly api = inject(ComptabiliteApiService);
  private readonly notify = inject(NotificationService);
  private readonly session = inject(SessionService);
  private readonly route = inject(ActivatedRoute);
  private readonly exerciceCourant = inject(ExerciceCourantService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly vues = VUES;
  protected readonly classes = CLASSES;
  protected readonly peutExporter = this.session.hasPermission('comptabilite:exporter');
  protected readonly montant = montantEtat;
  protected readonly solde = soldeEtat;
  protected readonly mois = moisLisible;

  protected readonly vue = signal<EtatComptable>('balance');
  protected readonly loading = signal(true);
  protected readonly chargement = signal(false);
  protected readonly export = signal<'pdf' | 'xlsx' | null>(null);
  protected readonly erreur = signal<string | null>(null);
  protected readonly exercices = signal<ExerciceResume[]>([]);
  protected readonly journaux = signal<JournalComptable[]>([]);
  protected readonly balance = signal<BalanceEtat | null>(null);
  protected readonly grandLivre = signal<GrandLivreEtat | null>(null);
  protected readonly etatJournaux = signal<JournauxEtat | null>(null);

  protected readonly filtres = new FormGroup({
    exerciceId: new FormControl<string | null>(null),
    du: new FormControl('', { nonNullable: true }),
    au: new FormControl('', { nonNullable: true }),
    brouillard: new FormControl(false, { nonNullable: true }),
    journalId: new FormControl<string | null>(null),
    type: new FormControl<TypeEtat>('general', { nonNullable: true }),
    compteDe: new FormControl('', { nonNullable: true }),
    compteA: new FormControl('', { nonNullable: true }),
    classe: new FormControl<number | null>(null),
    tiersCode: new FormControl('', { nonNullable: true }),
  });
  /** Le type choisi, en signal : le gabarit montre les filtres de comptes ou de tiers. */
  protected readonly type = signal<TypeEtat>('general');

  protected readonly lignesBalance = computed(() => {
    const b = this.balance();
    return b ? lignesAvecClasses(b) : [];
  });

  /** La période de l'état affiché, pour le rappeler sous les onglets. */
  protected readonly periode = computed<PeriodeEtat | null>(() => {
    const etat =
      this.vue() === 'balance'
        ? this.balance()
        : this.vue() === 'grand-livre'
          ? this.grandLivre()
          : this.etatJournaux();
    return etat?.periode ?? null;
  });

  ngOnInit(): void {
    const q = this.route.snapshot.queryParamMap;
    const vue = q.get('vue');
    if (VUES.some((v) => v.cle === vue)) this.vue.set(vue as EtatComptable);
    const classe = Number(q.get('classe'));
    this.filtres.patchValue(
      {
        exerciceId: q.get('exercice') ?? this.exerciceCourant.id(),
        du: q.get('du') ?? '',
        au: q.get('au') ?? '',
        brouillard: q.get('brouillard') === '1',
        journalId: q.get('journal'),
        type: q.get('type') === 'tiers' ? 'tiers' : 'general',
        compteDe: q.get('de') ?? '',
        compteA: q.get('a') ?? '',
        classe: classe >= 1 && classe <= 8 ? classe : null,
        tiersCode: q.get('tiers') ?? '',
      },
      { emitEvent: false },
    );
    this.type.set(this.filtres.controls.type.value);

    this.filtres.controls.exerciceId.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((id) => this.caler(id));
    this.filtres.controls.type.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((type) => this.type.set(type));
    this.filtres.valueChanges
      .pipe(debounceTime(400), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.charger());

    this.api.journaux().subscribe({ next: (j) => this.journaux.set(j) });
    this.api.exercices().subscribe({
      next: (exercices) => {
        this.exercices.set(exercices);
        if (exercices.length === 0) {
          this.loading.set(false);
          return;
        }
        const choisi = exercices.find((e) => e.id === this.filtres.controls.exerciceId.value);
        if (!choisi) {
          const jour = new Date().toISOString().slice(0, 10);
          const courant =
            exercices.find((e) => e.debut <= jour && jour <= e.fin) ??
            [...exercices].sort((a, b) => b.fin.localeCompare(a.fin))[0];
          this.filtres.controls.exerciceId.setValue(courant.id, { emitEvent: false });
          this.caler(courant.id, false);
        }
        this.charger();
      },
      error: (error: unknown) => {
        this.loading.set(false);
        this.notify.error(error, 'Chargement impossible');
      },
    });
  }

  protected choisirVue(vue: EtatComptable): void {
    this.vue.set(vue);
    this.charger();
  }

  /** Depuis la balance : le grand livre de ce compte (ou de ce tiers), sur la même période. */
  protected ouvrirGrandLivre(cle: string): void {
    if (this.type() === 'general') {
      this.filtres.patchValue({ compteDe: cle, compteA: cle, classe: null }, { emitEvent: false });
    } else {
      this.filtres.patchValue({ tiersCode: cle }, { emitEvent: false });
    }
    this.choisirVue('grand-livre');
  }

  protected effacerComptes(): void {
    this.filtres.patchValue({ compteDe: '', compteA: '', classe: null, tiersCode: '' });
  }

  protected exporter(format: 'pdf' | 'xlsx'): void {
    const p = this.periode();
    this.export.set(format);
    this.api.exporterEtat(this.vue(), this.filtre(), format).subscribe({
      next: (blob) => {
        this.export.set(null);
        const suffixe = this.vue() !== 'journaux' && this.type() === 'tiers' ? '-tiers' : '';
        const nom = p
          ? `${this.vue()}${suffixe}-${p.exercice.code}-${p.du}-${p.au}.${format}`
          : `${this.vue()}${suffixe}.${format}`;
        downloadBlob(blob, nom);
      },
      error: (error: unknown) => {
        this.export.set(null);
        this.notify.error(error, 'Export impossible');
      },
    });
  }

  /** Un nouvel exercice : la période se cale sur ses bornes. */
  private caler(exerciceId: string | null, emettre = true): void {
    const e = this.exercices().find((x) => x.id === exerciceId);
    if (e) this.filtres.patchValue({ du: e.debut, au: e.fin }, { emitEvent: emettre });
  }

  private filtre(): FiltreEtat {
    const f = this.filtres.getRawValue();
    const vue = this.vue();
    const base: FiltreEtat = {
      exerciceId: f.exerciceId,
      du: f.du || null,
      au: f.au || null,
      brouillard: f.brouillard,
    };
    if (vue === 'journaux') return { ...base, journalId: f.journalId };
    if (f.type === 'tiers')
      return { ...base, type: 'tiers', tiersCode: f.tiersCode.trim() || null };
    return {
      ...base,
      type: 'general',
      compteDe: f.compteDe.trim() || null,
      compteA: f.compteA.trim() || null,
      classe: vue === 'balance' ? f.classe : null,
    };
  }

  private charger(): void {
    if (!this.filtres.controls.exerciceId.value) return;
    const f = this.filtres.getRawValue();
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        vue: this.vue(),
        exercice: f.exerciceId,
        du: f.du || null,
        au: f.au || null,
        brouillard: f.brouillard ? '1' : null,
        journal: f.journalId,
        type: f.type === 'tiers' ? 'tiers' : null,
        de: f.compteDe || null,
        a: f.compteA || null,
        classe: f.classe,
        tiers: f.tiersCode || null,
      },
      replaceUrl: true,
    });
    this.chargement.set(true);
    const filtre = this.filtre();
    const vue = this.vue();
    const fin = () => {
      this.loading.set(false);
      this.chargement.set(false);
      this.erreur.set(null);
    };
    const echec = (error: unknown) => {
      this.loading.set(false);
      this.chargement.set(false);
      // Une période à l'envers, trop d'écritures : le message de l'API dit quoi faire.
      if (error instanceof HttpErrorResponse && error.status === 400) {
        const message = (error.error as { message?: string | string[] } | null)?.message;
        this.erreur.set(
          Array.isArray(message) ? message.join(' ') : (message ?? 'Filtres incorrects.'),
        );
        return;
      }
      this.notify.error(error, 'Chargement impossible');
    };
    const suivre = <T>(requete: Observable<T>, poser: (v: T) => void) =>
      requete.subscribe({
        next: (v) => {
          poser(v);
          fin();
        },
        error: echec,
      });
    if (vue === 'balance') suivre(this.api.balance(filtre), (b) => this.balance.set(b));
    else if (vue === 'grand-livre')
      suivre(this.api.grandLivre(filtre), (g) => this.grandLivre.set(g));
    else suivre(this.api.etatJournaux(filtre), (j) => this.etatJournaux.set(j));
  }
}
