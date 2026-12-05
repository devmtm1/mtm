import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { LucideArrowLeft, LucideLock } from '@lucide/angular';
import { forkJoin, of } from 'rxjs';
import { catchError, debounceTime, map, startWith, switchMap } from 'rxjs/operators';
import type { AvecModifications } from '../../core/guards/modifications-non-enregistrees.guard';
import {
  ComptabiliteApiService,
  type CompteLie,
  type DetailImmobilisation,
  type MaterielImmobilisable,
  type SaisieImmobilisation,
  type SectionAnalytique,
} from '../../core/services/api/comptabilite-api.service';
import { NotificationService } from '../../shared/services/notification.service';
import { ChoixCompte } from './choix-compte';
import { montantEtat } from './etats.regles';
import { dotationMensuelle, dureeEnLettres } from './immobilisations.regles';
import { ecrireMontant, lireMontant } from './saisie.regles';

/** Le numéro d'un objet du patrimoine : 3 → « MTM 0003 ». */
function numeroMtm(n: number): string {
  return `MTM ${String(n).padStart(4, '0')}`;
}

/**
 * La fiche d'une immobilisation, à créer ou à modifier, sur sa propre page : le bien (relié s'il y a lieu à un objet du
 * patrimoine), ses comptes, sa valeur et sa durée d'amortissement. Une fois des dotations passées, seuls la désignation,
 * la section et les informations libres se modifient encore.
 */
@Component({
  selector: 'app-immobilisation-saisie',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    RouterLink,
    MatAutocompleteModule,
    MatButtonModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    LucideArrowLeft,
    LucideLock,
    ChoixCompte,
  ],
  template: `
    <div class="compta-page">
      <header class="page-header">
        <div>
          <a class="back-link" [routerLink]="retour()"
            ><svg lucideArrowLeft aria-hidden="true"></svg
            >{{ fiche() ? 'Retour à la fiche' : 'Retour aux immobilisations' }}</a
          >
          <p class="eyebrow">Comptabilité · Immobilisations</p>
          <h1 class="page-header__title">
            {{ fiche() ? 'Modifier ' + fiche()!.code : 'Nouvelle immobilisation' }}
          </h1>
          <p class="page-header__subtitle">
            Un bien durable de MTM : sa valeur d’achat s’étale sur sa durée d’utilisation, un peu
            chaque mois (l’amortissement).
          </p>
        </div>
      </header>

      @if (chargement()) {
        <div class="skeleton" style="height: 420px"></div>
      } @else {
        <form
          class="page-card formulaire-compte saisie-immo"
          [formGroup]="form"
          (ngSubmit)="enregistrer()"
        >
          @if (verrouillee()) {
            <p class="alerte-etat" role="status">
              <svg lucideLock aria-hidden="true"></svg>
              Des dotations sont déjà passées (ou le bien est sorti) : les comptes, la valeur, la
              durée et les dates ne se modifient plus. Contre-passez d’abord les pièces de dotation
              pour les corriger.
            </p>
          }
          @if (parent(); as p) {
            <p class="aide">
              Composant de <strong>{{ p.code }}</strong> · {{ p.designation }} : une partie du bien
              qui s’use à un autre rythme (un moteur, une toiture…).
            </p>
          }

          <h2>Le bien</h2>
          <div class="formulaire-compte__grille">
            <mat-form-field appearance="outline" subscriptSizing="dynamic">
              <mat-label>Objet du patrimoine (facultatif)</mat-label>
              <input
                matInput
                [formControl]="rechercheMateriel"
                [matAutocomplete]="autoMateriel"
                placeholder="Numéro MTM ou désignation"
                autocomplete="off"
              />
              <mat-autocomplete
                #autoMateriel="matAutocomplete"
                [displayWith]="libelleMateriel"
                (optionSelected)="choisirMateriel($event.option.value)"
              >
                @for (m of materiels(); track m.id) {
                  <mat-option [value]="m">
                    <strong>{{ mtm(m.numero) }}</strong> {{ m.designation }}
                  </mat-option>
                } @empty {
                  <mat-option disabled>Aucun objet libre ne correspond.</mat-option>
                }
              </mat-autocomplete>
              <mat-hint>{{
                form.controls.materielId.value
                  ? 'Relié à l’objet du patrimoine'
                  : 'L’étiquette « MTM 0003 » collée sur le bien'
              }}</mat-hint>
            </mat-form-field>
            <mat-form-field appearance="outline" subscriptSizing="dynamic">
              <mat-label>Désignation</mat-label>
              <input matInput formControlName="designation" maxlength="200" />
              <mat-hint>Ex. « Véhicule de chantier »</mat-hint>
            </mat-form-field>
          </div>
          @if (form.controls.materielId.value) {
            <button mat-button type="button" class="detacher" (click)="detacherMateriel()">
              Ne plus relier à l’objet du patrimoine
            </button>
          }

          <h2>Les comptes</h2>
          <div class="formulaire-compte__grille">
            @if (verrouillee()) {
              <p class="compte-fige">
                <span>Compte d’immobilisation</span><strong>{{ compteNumero() }}</strong>
              </p>
              <p class="compte-fige">
                <span>Amortissement</span><strong>{{ compteAmortissement() ?? '—' }}</strong>
              </p>
              <p class="compte-fige">
                <span>Dotation</span><strong>{{ compteDotation() ?? '—' }}</strong>
              </p>
            } @else {
              @for (cle of [cleCompte()]; track cle) {
                <app-choix-compte
                  label="Compte d’immobilisation"
                  [classes]="[2]"
                  racine="2"
                  aide="Classe 2 : 2451 matériel de transport, 2441 mobilier…"
                  [initial]="initialCompte()"
                  [numero]="compteNumero()"
                  (numeroChange)="choisirCompte($event)"
                />
              }
              @if (amortissable()) {
                @for (cle of [cleComptes()]; track cle) {
                  <app-choix-compte
                    label="Compte d’amortissement"
                    [classes]="[2]"
                    racine="28"
                    aide="28… : proposé d’après le compte d’immobilisation"
                    [initial]="initialAmortissement()"
                    [numero]="compteAmortissement()"
                    (numeroChange)="changerComptes('amortissement', $event)"
                  />
                  <app-choix-compte
                    label="Compte de dotation"
                    [classes]="[6]"
                    racine="681"
                    aide="681… : la charge de chaque mois"
                    [initial]="initialDotation()"
                    [numero]="compteDotation()"
                    (numeroChange)="changerComptes('dotation', $event)"
                  />
                }
              }
            }
            <mat-form-field appearance="outline" subscriptSizing="dynamic">
              <mat-label>Section analytique</mat-label>
              <mat-select formControlName="sectionCode">
                <mat-option value="">Aucune</mat-option>
                @for (s of sections(); track s.id) {
                  <mat-option [value]="s.code">{{ s.code }} · {{ s.intitule }}</mat-option>
                }
              </mat-select>
              <mat-hint>Portée sur la dotation de chaque mois</mat-hint>
            </mat-form-field>
          </div>

          <h2>Valeur et amortissement</h2>
          <div class="formulaire-compte__grille">
            <mat-form-field appearance="outline" subscriptSizing="dynamic">
              <mat-label>Date d’acquisition</mat-label>
              <input matInput type="date" formControlName="dateAcquisition" />
            </mat-form-field>
            <mat-form-field appearance="outline" subscriptSizing="dynamic">
              <mat-label>Date de mise en service</mat-label>
              <input matInput type="date" formControlName="dateMiseEnService" />
              <mat-hint>L’amortissement commence ce mois-là</mat-hint>
            </mat-form-field>
            <mat-form-field appearance="outline" subscriptSizing="dynamic">
              <mat-label>Valeur d’origine (F)</mat-label>
              <input matInput formControlName="valeurOrigine" inputmode="decimal" />
              <mat-hint>Le prix hors taxe récupérable, frais d’installation compris</mat-hint>
            </mat-form-field>
            <mat-form-field appearance="outline" subscriptSizing="dynamic">
              <mat-label>Valeur résiduelle (F)</mat-label>
              <input matInput formControlName="valeurResiduelle" inputmode="decimal" />
              <mat-hint>Ce que le bien vaudra encore à la fin ; souvent 0</mat-hint>
            </mat-form-field>
          </div>
          <mat-checkbox formControlName="amortissable"
            >Le bien s’use et s’amortit (un terrain ne s’amortit pas)</mat-checkbox
          >
          @if (amortissable()) {
            <div class="formulaire-compte__grille">
              <mat-form-field appearance="outline" subscriptSizing="dynamic">
                <mat-label>Durée d’amortissement (mois)</mat-label>
                <input matInput type="number" min="1" max="1200" formControlName="dureeMois" />
                <mat-hint>{{ dureeLisible() }}</mat-hint>
              </mat-form-field>
              <mat-form-field appearance="outline" subscriptSizing="dynamic">
                <mat-label>Dotations passées ici à partir de</mat-label>
                <input matInput type="month" formControlName="comptabiliseDepuis" />
                <mat-hint>Les mois d’avant sont déjà dans les comptes (reprise)</mat-hint>
              </mat-form-field>
            </div>
            @if (mensuelle() > 0) {
              <p class="apercu-dotation" aria-live="polite">
                Environ <strong>{{ montant(mensuelle()) }} F</strong> par mois pendant
                {{ dureeLisible() }} ; le dernier mois prend l’arrondi.
              </p>
            }
          }

          <h2>Informations</h2>
          <div class="formulaire-compte__grille">
            <mat-form-field appearance="outline" subscriptSizing="dynamic">
              <mat-label>Fournisseur</mat-label>
              <input matInput formControlName="fournisseur" maxlength="200" />
            </mat-form-field>
            <mat-form-field appearance="outline" subscriptSizing="dynamic">
              <mat-label>Référence de la facture</mat-label>
              <input matInput formControlName="reference" maxlength="100" />
            </mat-form-field>
            <mat-form-field
              appearance="outline"
              subscriptSizing="dynamic"
              class="formulaire-compte__large"
            >
              <mat-label>Notes</mat-label>
              <textarea matInput formControlName="notes" rows="3" maxlength="2000"></textarea>
            </mat-form-field>
          </div>

          @if (erreur()) {
            <p class="controle-etat is-ecart" role="alert">{{ erreur() }}</p>
          }
          <div class="formulaire-compte__actions">
            <a mat-stroked-button [routerLink]="retour()">Annuler</a>
            <button mat-flat-button color="primary" type="submit" [disabled]="enregistrement()">
              {{ fiche() ? 'Enregistrer' : 'Créer la fiche' }}
            </button>
          </div>
        </form>
      }
    </div>
  `,
  styleUrls: ['./comptabilite.scss', './etats-comptables.scss', './immobilisations.scss'],
  styles: `
    .saisie-immo {
      max-width: 900px;
    }
    .saisie-immo h2 {
      margin: 8px 0 0;
      font-size: var(--mtm-fs-md);
    }
    .detacher {
      justify-self: start;
    }
    .compte-fige {
      display: grid;
      gap: 2px;
      margin: 0;
      span {
        color: var(--mtm-text-muted);
        font-size: var(--mtm-fs-sm);
      }
    }
    .apercu-dotation {
      margin: 0;
      padding: 10px 12px;
      border-radius: var(--mtm-radius-md);
      background: var(--mtm-primary-subtle);
    }
  `,
})
export class ImmobilisationSaisiePage implements OnInit, AvecModifications {
  private readonly api = inject(ComptabiliteApiService);
  private readonly notify = inject(NotificationService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly fb = inject(FormBuilder);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly montant = (v: number) => montantEtat(v, false);
  protected readonly mtm = numeroMtm;

  protected readonly chargement = signal(true);
  protected readonly enregistrement = signal(false);
  protected readonly erreur = signal<string | null>(null);
  protected readonly fiche = signal<DetailImmobilisation | null>(null);
  protected readonly parent = signal<{ id: string; code: string; designation: string } | null>(
    null,
  );
  protected readonly sections = signal<SectionAnalytique[]>([]);
  protected readonly verrouillee = computed(() => this.fiche()?.verrouillee ?? false);

  /** Les comptes choisis ; les deux derniers sont proposés d'après le premier. */
  protected readonly compteNumero = signal<string | null>(null);
  protected readonly compteAmortissement = signal<string | null>(null);
  protected readonly compteDotation = signal<string | null>(null);
  protected readonly initialCompte = signal<CompteLie | null>(null);
  protected readonly initialAmortissement = signal<CompteLie | null>(null);
  protected readonly initialDotation = signal<CompteLie | null>(null);
  /** Change quand une proposition arrive : les deux champs de compte se recréent pour l'afficher. */
  protected readonly cleComptes = signal(0);
  protected readonly cleCompte = signal(0);
  private comptesModifies = false;

  protected readonly form = this.fb.nonNullable.group({
    designation: ['', [Validators.required, Validators.maxLength(200)]],
    materielId: [''],
    sectionCode: [''],
    dateAcquisition: ['', Validators.required],
    dateMiseEnService: ['', Validators.required],
    valeurOrigine: ['', Validators.required],
    valeurResiduelle: [''],
    amortissable: [true],
    dureeMois: [60 as number | null],
    comptabiliseDepuis: [''],
    fournisseur: [''],
    reference: [''],
    notes: [''],
  });

  protected readonly rechercheMateriel = new FormControl<string | MaterielImmobilisable>('', {
    nonNullable: true,
  });
  protected readonly materiels = signal<MaterielImmobilisable[]>([]);

  private readonly valeurs = toSignal(
    this.form.valueChanges.pipe(
      startWith(null),
      map(() => this.form.getRawValue()),
    ),
    { requireSync: true },
  );
  protected readonly amortissable = computed(() => this.valeurs().amortissable);
  protected readonly dureeLisible = computed(() =>
    dureeEnLettres(this.valeurs().dureeMois || null),
  );
  /** La dotation d'un mois, en francs, comme l'API la calculera. */
  protected readonly mensuelle = computed(() => {
    const v = this.valeurs();
    const origine = lireMontant(v.valeurOrigine) ?? 0;
    const residuelle = lireMontant(v.valeurResiduelle) ?? 0;
    return dotationMensuelle(origine / 100, residuelle / 100, v.amortissable ? v.dureeMois : null);
  });
  protected readonly retour = computed(() => {
    const f = this.fiche();
    return f ? ['/comptabilite/immobilisations', f.id] : ['/comptabilite/immobilisations'];
  });

  ngOnInit(): void {
    this.api.sections().subscribe({
      next: (s) => this.sections.set(s.filter((x) => x.statut === 'actif')),
    });
    this.rechercheMateriel.valueChanges
      .pipe(
        startWith(''),
        debounceTime(250),
        switchMap((v) =>
          typeof v === 'string'
            ? this.api
                .materielsImmobilisables(v.trim())
                .pipe(catchError(() => of([] as MaterielImmobilisable[])))
            : of(null),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((m) => {
        if (m) this.materiels.set(m);
      });

    // La mise en service fixe par défaut le premier mois des dotations.
    this.form.controls.dateMiseEnService.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((d) => {
        if (d && !this.fiche()) this.form.controls.comptabiliseDepuis.setValue(d.slice(0, 7));
      });

    const id = this.route.snapshot.paramMap.get('id');
    if (id) {
      this.api.immobilisation(id).subscribe({
        next: (f) => this.remplir(f),
        error: (error: unknown) => {
          this.chargement.set(false);
          this.notify.error(error, 'Fiche introuvable');
        },
      });
      return;
    }
    const parentId = this.route.snapshot.queryParamMap.get('parent');
    if (parentId) {
      this.api.immobilisation(parentId).subscribe({
        next: (p) => {
          this.parent.set({ id: p.id, code: p.code, designation: p.designation });
          this.form.patchValue({
            sectionCode: p.section?.code ?? '',
            dateAcquisition: p.dateAcquisition,
            dateMiseEnService: p.dateMiseEnService,
          });
          this.choisirCompte(p.compteNumero);
          this.afficherCompte(p.compteNumero);
          this.comptesModifies = false;
          this.chargement.set(false);
        },
        error: () => this.chargement.set(false),
      });
      return;
    }
    this.chargement.set(false);
  }

  aDesModifications(): boolean {
    return !this.enregistrement() && (this.form.dirty || this.comptesModifies);
  }

  protected readonly libelleMateriel = (v: string | MaterielImmobilisable | null): string =>
    typeof v === 'string' ? v : v ? `${numeroMtm(v.numero)} · ${v.designation}` : '';

  /** L'objet choisi complète ce qui est encore vide : désignation, date et prix d'achat, fournisseur. */
  protected choisirMateriel(m: MaterielImmobilisable): void {
    const v = this.form.getRawValue();
    const verrou = this.verrouillee();
    this.form.patchValue({
      materielId: m.id,
      designation: v.designation || m.designation,
      fournisseur: v.fournisseur || m.fournisseur || '',
      ...(verrou
        ? {}
        : {
            dateAcquisition: v.dateAcquisition || m.dateAchat || '',
            dateMiseEnService: v.dateMiseEnService || m.dateAchat || '',
            valeurOrigine:
              v.valeurOrigine || (m.prixAchat ? ecrireMontant(Math.round(m.prixAchat * 100)) : ''),
          }),
    });
    this.form.markAsDirty();
  }

  protected detacherMateriel(): void {
    this.form.patchValue({ materielId: '' });
    this.rechercheMateriel.setValue('');
    this.form.markAsDirty();
  }

  /** Le compte d'immobilisation choisi : l'API propose l'amortissement (28…) et la dotation (681…) qui vont avec. */
  protected choisirCompte(numero: string | null): void {
    this.compteNumero.set(numero);
    this.comptesModifies = true;
    if (!numero) return;
    this.api.propositionsImmobilisation(numero).subscribe({
      next: (p) => {
        this.compteAmortissement.set(p.amortissement?.numero ?? null);
        this.compteDotation.set(p.dotation?.numero ?? null);
        this.initialAmortissement.set(p.amortissement);
        this.initialDotation.set(p.dotation);
        this.cleComptes.update((c) => c + 1);
      },
    });
  }

  protected changerComptes(champ: 'amortissement' | 'dotation', numero: string | null): void {
    (champ === 'amortissement' ? this.compteAmortissement : this.compteDotation).set(numero);
    this.comptesModifies = true;
  }

  protected enregistrer(): void {
    this.erreur.set(null);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.erreur.set('Complétez la désignation, les dates et la valeur d’origine.');
      return;
    }
    const v = this.form.getRawValue();
    const origine = lireMontant(v.valeurOrigine);
    const residuelle = lireMontant(v.valeurResiduelle);
    if (!origine || residuelle === null) {
      this.erreur.set('Les montants s’écrivent en chiffres, par exemple 14 500 000.');
      return;
    }
    if (!this.compteNumero()) {
      this.erreur.set('Choisissez le compte d’immobilisation (classe 2).');
      return;
    }
    const duree = v.amortissable ? Number(v.dureeMois) || null : null;
    if (v.amortissable && !duree) {
      this.erreur.set('Indiquez la durée d’amortissement en mois.');
      return;
    }
    const dto: SaisieImmobilisation = {
      designation: v.designation.trim(),
      compteNumero: this.compteNumero()!,
      compteAmortissementNumero: duree ? this.compteAmortissement() : null,
      compteDotationNumero: duree ? this.compteDotation() : null,
      sectionCode: v.sectionCode || null,
      materielId: v.materielId || null,
      parentId: this.fiche()?.parent?.id ?? this.parent()?.id ?? null,
      dateAcquisition: v.dateAcquisition,
      dateMiseEnService: v.dateMiseEnService,
      valeurOrigine: origine / 100,
      valeurResiduelle: residuelle / 100,
      dureeMois: duree,
      comptabiliseDepuis: v.comptabiliseDepuis || v.dateMiseEnService.slice(0, 7),
      fournisseur: v.fournisseur.trim() || null,
      reference: v.reference.trim() || null,
      notes: v.notes.trim() || null,
    };
    const f = this.fiche();
    this.enregistrement.set(true);
    (f ? this.api.modifierImmobilisation(f.id, dto) : this.api.creerImmobilisation(dto)).subscribe({
      next: (d) => {
        this.form.markAsPristine();
        this.comptesModifies = false;
        this.notify.success(f ? `${d.code} enregistrée` : `${d.code} créée`);
        void this.router.navigate(['/comptabilite/immobilisations', d.id]);
      },
      error: (error: unknown) => {
        this.enregistrement.set(false);
        this.notify.error(error, 'Enregistrement impossible');
      },
    });
  }

  /** Le compte d'immobilisation avec son intitulé, dans son champ. */
  private afficherCompte(numero: string): void {
    this.api.compte(numero).subscribe({
      next: (c) => {
        this.initialCompte.set({ numero: c.numero, intitule: c.intitule, statut: c.statut });
        this.cleCompte.update((k) => k + 1);
      },
    });
  }

  /** Les comptes d'amortissement et de dotation déjà choisis, avec leur intitulé. */
  private afficherComptesLies(amortissement: string | null, dotation: string | null): void {
    const lire = (numero: string | null) =>
      numero
        ? this.api.compte(numero).pipe(
            map((c): CompteLie => ({ numero: c.numero, intitule: c.intitule, statut: c.statut })),
            catchError(() => of(null)),
          )
        : of(null);
    forkJoin([lire(amortissement), lire(dotation)]).subscribe(([a, d]) => {
      this.initialAmortissement.set(a);
      this.initialDotation.set(d);
      this.cleComptes.update((k) => k + 1);
    });
  }

  private remplir(f: DetailImmobilisation): void {
    this.fiche.set(f);
    this.form.patchValue(
      {
        designation: f.designation,
        materielId: f.materiel?.id ?? '',
        sectionCode: f.section?.code ?? '',
        dateAcquisition: f.dateAcquisition,
        dateMiseEnService: f.dateMiseEnService,
        valeurOrigine: ecrireMontant(Math.round(f.valeurOrigine * 100)),
        valeurResiduelle: ecrireMontant(Math.round(f.valeurResiduelle * 100)),
        amortissable: f.dureeMois !== null,
        dureeMois: f.dureeMois ?? 60,
        comptabiliseDepuis: f.comptabiliseDepuis,
        fournisseur: f.fournisseur ?? '',
        reference: f.reference ?? '',
        notes: f.notes ?? '',
      },
      { emitEvent: true },
    );
    if (f.materiel) {
      this.rechercheMateriel.setValue(
        `${numeroMtm(f.materiel.numero)} · ${f.materiel.designation}`,
        {
          emitEvent: false,
        },
      );
    }
    this.compteNumero.set(f.compteNumero);
    this.compteAmortissement.set(f.compteAmortissementNumero);
    this.compteDotation.set(f.compteDotationNumero);
    this.afficherCompte(f.compteNumero);
    if (!f.verrouillee)
      this.afficherComptesLies(f.compteAmortissementNumero, f.compteDotationNumero);
    if (f.verrouillee) {
      for (const champ of [
        'dateAcquisition',
        'dateMiseEnService',
        'valeurOrigine',
        'valeurResiduelle',
        'amortissable',
        'dureeMois',
        'comptabiliseDepuis',
      ] as const)
        this.form.controls[champ].disable();
    }
    this.form.markAsPristine();
    this.chargement.set(false);
  }
}
