import { Component, DestroyRef, OnInit, inject, input, model, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { LucideSearch } from '@lucide/angular';
import { of } from 'rxjs';
import { catchError, debounceTime, map, switchMap } from 'rxjs/operators';
import {
  ComptabiliteApiService,
  type CompteGeneral,
  type CompteLie,
} from '../../core/services/api/comptabilite-api.service';

/**
 * Champ de choix d'un compte du plan : on tape un début de numéro ou un mot de l'intitulé, et seuls les comptes qui
 * peuvent servir sont proposés (bonne classe, compte de détail, actif). La valeur est le numéro du compte.
 */
@Component({
  selector: 'app-choix-compte',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    MatAutocompleteModule,
    MatFormFieldModule,
    MatInputModule,
    LucideSearch,
  ],
  template: `
    <mat-form-field appearance="outline" subscriptSizing="dynamic" class="choix-compte">
      <mat-label>{{ label() }}</mat-label>
      <svg matPrefix class="list-filters__icon" lucideSearch aria-hidden="true"></svg>
      <input
        matInput
        [formControl]="texte"
        [matAutocomplete]="auto"
        [placeholder]="racine() ? racine() + '…' : 'Numéro ou intitulé'"
        autocomplete="off"
        (focus)="ouvrir($event)"
      />
      <mat-autocomplete
        #auto="matAutocomplete"
        [displayWith]="libelle"
        (optionSelected)="choisir($event.option.value)"
        class="choix-compte__liste"
      >
        @for (c of proposes(); track c.numero) {
          <mat-option [value]="c">
            <strong class="choix-compte__numero">{{ c.numero }}</strong> {{ c.intitule }}
          </mat-option>
        } @empty {
          @if (cherche()) {
            <mat-option disabled>Aucun compte de détail actif ne correspond.</mat-option>
          }
        }
      </mat-autocomplete>
      @if (aide()) {
        <mat-hint>{{ aide() }}</mat-hint>
      }
    </mat-form-field>
  `,
  styles: `
    .choix-compte {
      width: 100%;
    }
    .choix-compte__numero {
      display: inline-block;
      min-width: 64px;
      font-variant-numeric: tabular-nums;
    }
  `,
})
export class ChoixCompte implements OnInit {
  private readonly api = inject(ComptabiliteApiService);
  private readonly destroyRef = inject(DestroyRef);

  readonly label = input('Compte');
  readonly aide = input<string | null>(null);
  /** Classes autorisées : [5] pour un journal de trésorerie, [6] pour une dépense… */
  readonly classes = input.required<number[]>();
  /** Début de numéro proposé quand le champ est vide (« 443 » pour une TVA collectée). */
  readonly racine = input<string | null>(null);
  /** Le compte déjà choisi, pour l'afficher. */
  readonly initial = input<CompteLie | null>(null);
  readonly numero = model<string | null>(null);

  /** Le texte tapé ; la liste y dépose un instant le compte choisi, avant que `choisir` n'écrive son libellé. */
  protected readonly texte = new FormControl<string | CompteGeneral>('', { nonNullable: true });
  protected readonly proposes = signal<CompteGeneral[]>([]);
  protected readonly cherche = signal(false);
  private affiche = '';

  ngOnInit(): void {
    const initial = this.initial();
    if (initial) this.afficher(initial);
    this.texte.valueChanges
      .pipe(
        debounceTime(250),
        map((v) => (typeof v === 'string' ? v.trim() : this.affiche)),
        switchMap((q) => {
          if (q === this.affiche) return of(null);
          // Le texte ne correspond plus au compte choisi : le choix est à refaire.
          if (this.numero()) this.numero.set(null);
          return this.chercher(q || this.racine() || '');
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((comptes) => {
        if (comptes) this.proposes.set(comptes);
      });
  }

  protected ouvrir(evenement: FocusEvent): void {
    // Tout le texte est sélectionné : on tape directement le nouveau compte par-dessus l'ancien.
    (evenement.target as HTMLInputElement | null)?.select();
    if (this.proposes().length > 0) return;
    const v = this.texte.value;
    const q = typeof v === 'string' ? v.trim() : '';
    this.chercher(q && q !== this.affiche ? q : this.racine() || '').subscribe((comptes) =>
      this.proposes.set(comptes),
    );
  }

  protected readonly libelle = (v: string | CompteGeneral | null): string =>
    typeof v === 'string' ? v : v ? `${v.numero} · ${v.intitule}` : '';

  protected choisir(compte: CompteGeneral): void {
    this.afficher(compte);
    this.numero.set(compte.numero);
  }

  private afficher(compte: { numero: string; intitule: string }): void {
    this.affiche = `${compte.numero} · ${compte.intitule}`;
    this.texte.setValue(this.affiche, { emitEvent: false });
  }

  private chercher(q: string) {
    const classes = this.classes();
    // Sans saisie, on part de la classe elle-même : ses comptes de détail.
    const recherche = q || (classes.length === 1 ? String(classes[0]) : '');
    if (!recherche) {
      this.cherche.set(false);
      return of([] as CompteGeneral[]);
    }
    this.cherche.set(true);
    return this.api.comptes({ q: recherche }).pipe(
      map((comptes) =>
        comptes
          .filter((c) => classes.includes(c.classe) && c.type === 'detail' && c.statut === 'actif')
          .slice(0, 40),
      ),
      catchError(() => of([] as CompteGeneral[])),
    );
  }
}
