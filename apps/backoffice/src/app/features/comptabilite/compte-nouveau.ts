import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  type AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  type ValidationErrors,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { LucideArrowLeft, LucideCircleAlert, LucideCornerDownRight } from '@lucide/angular';
import { of } from 'rxjs';
import { debounceTime, map, switchMap } from 'rxjs/operators';
import type { AvecModifications } from '../../core/guards/modifications-non-enregistrees.guard';
import {
  ComptabiliteApiService,
  type CompteDetail,
  type CompteGeneral,
} from '../../core/services/api/comptabilite-api.service';
import { NotificationService } from '../../shared/services/notification.service';

/**
 * Nouveau compte du plan, sur sa propre page. Le numéro commence par celui du compte sous lequel il se range (473110 sous
 * 4731 Mandants) : ses réglages (collectif, lettrable, report) sont repris de son numéro et se corrigent ensuite dans sa
 * fiche, qui s'ouvre à l'enregistrement.
 */
@Component({
  selector: 'app-compte-nouveau',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    LucideArrowLeft,
    LucideCircleAlert,
    LucideCornerDownRight,
  ],
  template: `
    <div class="compta-page">
      <header class="page-header">
        <div>
          <a class="back-link" routerLink="/comptabilite/plan"
            ><svg lucideArrowLeft aria-hidden="true"></svg>Retour au plan comptable</a
          >
          <p class="eyebrow">Comptabilité</p>
          <h1 class="page-header__title">Nouveau compte</h1>
          <p class="page-header__subtitle">
            Son numéro commence par celui du compte sous lequel il se range : 473110 se range sous
            4731 « Mandants ».
          </p>
        </div>
      </header>

      <form
        class="page-card formulaire-compte nouveau-compte"
        [formGroup]="form"
        (ngSubmit)="creer()"
      >
        <h2>Le compte</h2>
        <div class="formulaire-compte__grille">
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>Numéro</mat-label>
            <input
              matInput
              formControlName="numero"
              inputmode="numeric"
              maxlength="12"
              [placeholder]="parent() ? parent()!.numero + '…' : 'Ex. 473110'"
            />
            @if (form.controls.numero.hasError('horsParent')) {
              <mat-error>Le numéro doit commencer par {{ parent()?.numero }}</mat-error>
            } @else {
              <mat-hint>{{
                parent()
                  ? 'Le numéro complet, qui commence par ' + parent()!.numero
                  : 'Des chiffres seulement, 10 au plus'
              }}</mat-hint>
            }
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>Intitulé</mat-label>
            <input matInput formControlName="intitule" maxlength="200" />
            <mat-hint>Tel qu’il apparaîtra dans les journaux et les états</mat-hint>
          </mat-form-field>
        </div>

        @if (rangement(); as r) {
          <div class="rangement" [class.is-erreur]="r.etat !== 'parent'" aria-live="polite">
            @if (r.etat === 'parent') {
              <svg lucideCornerDownRight aria-hidden="true"></svg>
              <span
                >Se rangera sous <strong>{{ r.parent.numero }}</strong> ·
                {{ r.parent.intitule }}</span
              >
            } @else {
              <svg lucideCircleAlert aria-hidden="true"></svg>
              <span
                >Le compte <strong>{{ r.numero }}</strong> existe déjà : {{ r.intitule }}.</span
              >
            }
          </div>
        } @else if (parent(); as p) {
          <div class="rangement">
            <svg lucideCornerDownRight aria-hidden="true"></svg>
            <span
              >Sous-compte de <strong>{{ p.numero }}</strong> · {{ p.intitule }}</span
            >
          </div>
        }

        <div class="formulaire-compte__actions">
          <a mat-stroked-button routerLink="/comptabilite/plan">Annuler</a>
          <button mat-flat-button color="primary" type="submit" [disabled]="enregistrement()">
            Créer le compte
          </button>
        </div>
      </form>
    </div>
  `,
  styleUrl: './comptabilite.scss',
  styles: `
    .nouveau-compte {
      max-width: 760px;
    }
  `,
})
export class CompteNouveauPage implements OnInit, AvecModifications {
  private readonly api = inject(ComptabiliteApiService);
  private readonly notify = inject(NotificationService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly fb = inject(FormBuilder);
  private readonly destroyRef = inject(DestroyRef);
  /** Les comptes déjà chargés, par début de numéro (2 chiffres) : la saisie n'interroge le serveur qu'une fois. */
  private readonly parDebut = new Map<string, CompteGeneral[]>();

  protected readonly parent = signal<CompteDetail | null>(null);
  protected readonly enregistrement = signal(false);
  /** Où le numéro saisi va se ranger dans le plan, ou le compte qui le porte déjà. */
  protected readonly rangement = signal<
    | { etat: 'parent'; parent: { numero: string; intitule: string } }
    | { etat: 'existe'; numero: string; intitule: string }
    | null
  >(null);
  protected readonly form = this.fb.nonNullable.group({
    numero: [
      '',
      [
        Validators.required,
        Validators.pattern(/^\s*[1-9][\d\s.]*$/),
        (champ: AbstractControl): ValidationErrors | null => this.sousLeParent(champ),
      ],
    ],
    intitule: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(200)]],
  });

  ngOnInit(): void {
    this.form.controls.numero.valueChanges
      .pipe(
        debounceTime(250),
        map((v) => v.replace(/[\s.]/g, '')),
        switchMap((numero) => {
          if (!/^[1-9]\d+$/.test(numero)) return of({ numero, comptes: [] as CompteGeneral[] });
          const debut = numero.slice(0, 2);
          const connus = this.parDebut.get(debut);
          if (connus) return of({ numero, comptes: connus });
          return this.api.comptes({ q: debut, sommeil: true }).pipe(
            map((comptes) => {
              this.parDebut.set(debut, comptes);
              return { numero, comptes };
            }),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: ({ numero, comptes }) => this.situer(numero, comptes),
        error: () => this.rangement.set(null),
      });

    const parent = this.route.snapshot.queryParamMap.get('parent');
    if (!parent) return;
    this.api.compte(parent).subscribe({
      next: (compte) => {
        this.parent.set(compte);
        this.form.controls.numero.updateValueAndValidity();
      },
      error: () => this.parent.set(null),
    });
  }

  /** Le compte qui porte déjà ce numéro, ou celui sous lequel il se rangera : le plus long numéro qui le commence. */
  private situer(numero: string, comptes: CompteGeneral[]): void {
    if (!/^[1-9]\d+$/.test(numero)) {
      this.rangement.set(null);
      return;
    }
    const meme = comptes.find((c) => c.numero === numero);
    if (meme) {
      this.rangement.set({ etat: 'existe', numero, intitule: meme.intitule });
      return;
    }
    const parent = comptes
      .filter((c) => numero.startsWith(c.numero))
      .sort((a, b) => b.numero.length - a.numero.length)[0];
    this.rangement.set({
      etat: 'parent',
      parent: parent ?? { numero: numero[0], intitule: `Classe ${numero[0]}` },
    });
  }

  /** Sous-compte d'un compte choisi : son numéro complet commence par celui du parent. */
  private sousLeParent(champ: AbstractControl): ValidationErrors | null {
    const parent = this.parent?.();
    const numero = String(champ.value ?? '').replace(/[\s.]/g, '');
    if (!parent || !numero) return null;
    return numero.startsWith(parent.numero) && numero !== parent.numero
      ? null
      : { horsParent: true };
  }

  aDesModifications(): boolean {
    return this.form.dirty;
  }

  protected creer(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.enregistrement.set(true);
    this.api.creerCompte(this.form.getRawValue()).subscribe({
      next: (compte) => {
        this.form.markAsPristine();
        this.notify.success(`Compte ${compte.numero} créé`);
        void this.router.navigate(['/comptabilite/plan', compte.numero]);
      },
      error: (error: unknown) => {
        this.enregistrement.set(false);
        this.notify.error(error, 'Création impossible');
      },
    });
  }
}
