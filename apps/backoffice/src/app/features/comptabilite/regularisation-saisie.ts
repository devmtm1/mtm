import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { LucideArrowLeft } from '@lucide/angular';
import { forkJoin, of } from 'rxjs';
import { catchError, debounceTime, map, startWith, switchMap } from 'rxjs/operators';
import type { AvecModifications } from '../../core/guards/modifications-non-enregistrees.guard';
import {
  ComptabiliteApiService,
  type CompteTiers,
  type JournalComptable,
  type ModeleRegularisation,
  type SectionAnalytique,
  type SituationClotureExercice,
  type TypeRegularisation,
} from '../../core/services/api/comptabilite-api.service';
import { NotificationService } from '../../shared/services/notification.service';
import { ChoixCompte } from './choix-compte';
import { lireMontant, montantPourApi } from './saisie.regles';

/**
 * Une régularisation de fin d'exercice, sur sa propre page : le type (charge à payer, produit constaté d'avance…), le
 * compte de charge ou de produit, le montant. Elle s'écrit au brouillard au dernier jour de l'exercice ; on la valide
 * ensuite dans la saisie des pièces, où elle s'ouvre.
 */
@Component({
  selector: 'app-regularisation-saisie',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    RouterLink,
    MatAutocompleteModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    LucideArrowLeft,
    ChoixCompte,
  ],
  template: `
    <div class="compta-page">
      <header class="page-header">
        <div>
          <a
            class="back-link"
            routerLink="/comptabilite/cloture-exercice"
            [queryParams]="{ exercice: exerciceId }"
            ><svg lucideArrowLeft aria-hidden="true"></svg>Retour à la clôture de l’exercice</a
          >
          <p class="eyebrow">Comptabilité · Clôture de l’exercice</p>
          <h1 class="page-header__title">
            Nouvelle régularisation{{ situation() ? ' — ' + situation()!.exercice.code : '' }}
          </h1>
          <p class="page-header__subtitle">
            Elle s’écrit au brouillard au dernier jour de l’exercice. Vous la validerez ensuite dans
            la saisie des pièces.
          </p>
        </div>
      </header>

      @if (chargement()) {
        <div class="skeleton" style="height: 420px"></div>
      } @else {
        <form class="page-card formulaire-compte" [formGroup]="form" (ngSubmit)="enregistrer()">
          <h2>Ce qu’il faut corriger</h2>
          <div class="formulaire-compte__grille">
            <mat-form-field appearance="outline" subscriptSizing="dynamic">
              <mat-label>Type</mat-label>
              <mat-select formControlName="type">
                @for (t of types(); track t.type) {
                  <mat-option [value]="t.type">{{ t.libelle }}</mat-option>
                }
              </mat-select>
              @if (modele(); as m) {
                <mat-hint>{{ m.aide }}</mat-hint>
              }
            </mat-form-field>
            <mat-form-field appearance="outline" subscriptSizing="dynamic">
              <mat-label>Libellé</mat-label>
              <input matInput formControlName="libelle" maxlength="160" />
              <mat-hint>Ex. « Électricité de décembre »</mat-hint>
            </mat-form-field>
          </div>

          @if (modele(); as m) {
            <h2>Les comptes</h2>
            <div class="formulaire-compte__grille">
              @for (cle of [cleCompte()]; track cle) {
                <app-choix-compte
                  [label]="m.classeGestion === 6 ? 'Compte de charge' : 'Compte de produit'"
                  [classes]="[m.classeGestion]"
                  [racine]="m.compteGestionPropose ?? String(m.classeGestion)"
                  [aide]="
                    m.classeGestion === 6
                      ? 'Classe 6 : la charge à corriger'
                      : 'Classe 7 : le produit à corriger'
                  "
                  [numero]="compteGestion()"
                  (numeroChange)="choisirCompte($event)"
                />
              }
              <p class="aide contrepartie">
                En face : <strong>{{ m.contrepartie }}</strong>
                {{ m.gestionAuDebit ? 'au crédit' : 'au débit' }}.
                {{
                  m.extourne
                    ? 'Annulée d’elle-même au premier jour de l’exercice suivant.'
                    : 'Elle n’est pas annulée l’an prochain : la reprise se passe à part.'
                }}
              </p>
            </div>
            @if (tiersRequis()) {
              <mat-form-field appearance="outline" subscriptSizing="dynamic">
                <mat-label>{{
                  m.contrepartie.startsWith('408') ? 'Fournisseur' : 'Client'
                }}</mat-label>
                <input
                  matInput
                  [formControl]="rechercheTiers"
                  [matAutocomplete]="autoTiers"
                  placeholder="Code ou nom"
                  autocomplete="off"
                />
                <mat-autocomplete
                  #autoTiers="matAutocomplete"
                  (optionSelected)="choisirTiers($event.option.value)"
                >
                  @for (t of tiersProposes(); track t.id) {
                    <mat-option [value]="t">
                      <strong>{{ t.code }}</strong> {{ t.intitule }}
                    </mat-option>
                  }
                </mat-autocomplete>
                <mat-hint>{{ m.contrepartie }} est un compte de tiers : indiquez lequel.</mat-hint>
              </mat-form-field>
            }
          }

          <h2>Le montant</h2>
          <div class="formulaire-compte__grille">
            <mat-form-field appearance="outline" subscriptSizing="dynamic">
              <mat-label>Montant (F)</mat-label>
              <input matInput formControlName="montant" inputmode="decimal" />
            </mat-form-field>
            <mat-form-field appearance="outline" subscriptSizing="dynamic">
              <mat-label>Section analytique</mat-label>
              <mat-select formControlName="sectionCode">
                <mat-option value="">Aucune</mat-option>
                @for (s of sections(); track s.id) {
                  <mat-option [value]="s.code">{{ s.code }} · {{ s.intitule }}</mat-option>
                }
              </mat-select>
            </mat-form-field>
            <mat-form-field appearance="outline" subscriptSizing="dynamic">
              <mat-label>Journal</mat-label>
              <mat-select formControlName="journalId">
                @for (j of journaux(); track j.id) {
                  <mat-option [value]="j.id">{{ j.code }} · {{ j.intitule }}</mat-option>
                }
              </mat-select>
            </mat-form-field>
          </div>

          @if (erreur()) {
            <p class="controle-etat is-ecart" role="alert">{{ erreur() }}</p>
          }
          <div class="formulaire-compte__actions">
            <a
              mat-button
              routerLink="/comptabilite/cloture-exercice"
              [queryParams]="{ exercice: exerciceId }"
              >Annuler</a
            >
            <button mat-flat-button color="primary" type="submit" [disabled]="enregistrement()">
              Écrire au brouillard
            </button>
          </div>
        </form>
      }
    </div>
  `,
  styleUrls: ['./comptabilite.scss'],
  styles: `
    .contrepartie {
      align-self: center;
      margin: 0;
    }
  `,
})
export class RegularisationSaisiePage implements OnInit, AvecModifications {
  private readonly api = inject(ComptabiliteApiService);
  private readonly notify = inject(NotificationService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly String = String;
  protected exerciceId: string | null = null;

  protected readonly form = inject(FormBuilder).nonNullable.group({
    type: ['charge_a_payer' as TypeRegularisation, Validators.required],
    libelle: ['', Validators.required],
    montant: ['', Validators.required],
    sectionCode: [''],
    journalId: ['', Validators.required],
  });
  protected readonly rechercheTiers = new FormControl<string | CompteTiers>('', {
    nonNullable: true,
  });

  protected readonly chargement = signal(true);
  protected readonly enregistrement = signal(false);
  protected readonly erreur = signal<string | null>(null);
  protected readonly situation = signal<SituationClotureExercice | null>(null);
  protected readonly journaux = signal<JournalComptable[]>([]);
  protected readonly sections = signal<SectionAnalytique[]>([]);
  protected readonly tiersProposes = signal<CompteTiers[]>([]);
  protected readonly compteGestion = signal<string | null>(null);
  protected readonly tiersCode = signal<string | null>(null);
  protected readonly cleCompte = signal(0);
  private compteModifie = false;

  protected readonly types = computed<ModeleRegularisation[]>(() => this.situation()?.types ?? []);
  private readonly type = toSignal(
    this.form.controls.type.valueChanges.pipe(startWith(this.form.controls.type.value)),
    { initialValue: this.form.controls.type.value },
  );
  protected readonly modele = computed(() => this.types().find((t) => t.type === this.type()));
  /** 4081 et 4181 sont des comptes de tiers : la régularisation porte le fournisseur ou le client. */
  protected readonly tiersRequis = computed(() => {
    const c = this.modele()?.contrepartie ?? '';
    return c.startsWith('408') || c.startsWith('418');
  });

  ngOnInit(): void {
    this.exerciceId = this.route.snapshot.queryParamMap.get('exercice');
    this.form.controls.type.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((t) => {
        const m = this.types().find((x) => x.type === t);
        this.compteGestion.set(m?.compteGestionPropose ?? null);
        this.tiersCode.set(null);
        this.rechercheTiers.setValue('');
        this.cleCompte.update((k) => k + 1);
      });
    this.rechercheTiers.valueChanges
      .pipe(
        debounceTime(200),
        map((v) => (typeof v === 'string' ? v.trim() : '')),
        switchMap((q) =>
          q
            ? this.api.tiers({ q, taille: 10 }).pipe(
                map((r) => r.elements.filter((t) => t.statut === 'actif')),
                catchError(() => of([] as CompteTiers[])),
              )
            : of([] as CompteTiers[]),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((t) => this.tiersProposes.set(t));

    forkJoin([
      this.api.clotureExercice(this.exerciceId),
      this.api.journaux(),
      this.api.sections(),
    ]).subscribe({
      next: ([s, journaux, sections]) => {
        this.situation.set(s);
        this.exerciceId = s.exercice.id;
        const od = journaux.filter((j) => j.statut === 'actif' && j.type === 'operations_diverses');
        this.journaux.set(od);
        this.sections.set(sections.filter((x) => x.statut === 'actif'));
        this.form.controls.journalId.setValue(
          od.find((j) => j.code === 'OD')?.id ?? od[0]?.id ?? '',
        );
        this.form.markAsPristine();
        this.chargement.set(false);
      },
      error: (error: unknown) => {
        this.chargement.set(false);
        this.notify.error(error, 'Impossible de préparer la régularisation');
      },
    });
  }

  aDesModifications(): boolean {
    return !this.enregistrement() && (this.form.dirty || this.compteModifie || !!this.tiersCode());
  }

  protected choisirCompte(numero: string | null): void {
    this.compteGestion.set(numero);
    this.compteModifie = true;
  }

  protected choisirTiers(t: CompteTiers): void {
    this.tiersCode.set(t.code);
    this.rechercheTiers.setValue(`${t.code} · ${t.intitule}`, { emitEvent: false });
  }

  protected enregistrer(): void {
    this.erreur.set(null);
    const s = this.situation();
    const m = this.modele();
    if (!s || !m) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.erreur.set('Complétez le type, le libellé, le montant et le journal.');
      return;
    }
    const v = this.form.getRawValue();
    const montant = lireMontant(v.montant);
    if (!montant) {
      this.erreur.set('Le montant s’écrit en chiffres, par exemple 100 000.');
      return;
    }
    if (!this.compteGestion()) {
      this.erreur.set(
        m.classeGestion === 6
          ? 'Choisissez le compte de charge (classe 6).'
          : 'Choisissez le compte de produit (classe 7).',
      );
      return;
    }
    if (this.tiersRequis() && !this.tiersCode()) {
      this.erreur.set('Choisissez le tiers dans la liste.');
      return;
    }
    this.enregistrement.set(true);
    this.api
      .creerRegularisation({
        exerciceId: s.exercice.id,
        type: v.type,
        journalId: v.journalId,
        compteGestion: this.compteGestion()!,
        montant: montantPourApi(montant),
        libelle: v.libelle.trim(),
        tiersCode: this.tiersCode(),
        sectionCode: v.sectionCode || null,
      })
      .subscribe({
        next: (r) => {
          this.form.markAsPristine();
          this.compteModifie = false;
          this.tiersCode.set(null);
          this.notify.success('Régularisation écrite au brouillard : validez-la');
          void this.router.navigate(['/comptabilite/pieces', r.id]);
        },
        error: (error: unknown) => {
          this.enregistrement.set(false);
          this.notify.error(error, 'Régularisation impossible');
        },
      });
  }
}
