import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { LucideArrowLeft, LucidePlus, LucideTrash2 } from '@lucide/angular';
import { forkJoin } from 'rxjs';
import type { AvecModifications } from '../../core/guards/modifications-non-enregistrees.guard';
import {
  ComptabiliteApiService,
  type JournalComptable,
  type SituationClotureExercice,
} from '../../core/services/api/comptabilite-api.service';
import { NotificationService } from '../../shared/services/notification.service';
import {
  COMPTES_AFFECTATION_BENEFICE,
  COMPTES_AFFECTATION_PERTE,
  affectationProposee,
  bilanAffectation,
  resultatEnClair,
  type LigneAffectationSaisie,
} from './cloture-exercice.regles';
import { ecrireMontant, lireMontant, montantPourApi } from './saisie.regles';

/**
 * L'affectation du résultat d'un exercice clôturé, sur sa propre page : après l'assemblée qui approuve les comptes, le
 * résultat se répartit entre les réserves, le report à nouveau et les dividendes. Une pièce validée dans l'exercice
 * suivant solde le compte du résultat (131 ou 139). Elle ne se passe qu'une fois.
 */
@Component({
  selector: 'app-affectation-resultat',
  standalone: true,
  imports: [
    FormsModule,
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    LucideArrowLeft,
    LucidePlus,
    LucideTrash2,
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
            Affecter le résultat{{ situation() ? ' ' + situation()!.exercice.code : '' }}
          </h1>
          <p class="page-header__subtitle">
            Ce que l’assemblée a décidé : la réserve légale, les autres réserves, le report à
            nouveau, les dividendes. Les comptes proposés sont à confirmer avec l’expert-comptable.
          </p>
        </div>
      </header>

      @if (chargement()) {
        <div class="skeleton" style="height: 360px"></div>
      } @else if (situation(); as s) {
        <form class="page-card formulaire-compte" (ngSubmit)="enregistrer()">
          <p class="resultat-a-affecter">{{ enClair(s.resultat.resultat) }} à répartir</p>

          <div class="formulaire-compte__grille">
            <mat-form-field appearance="outline" subscriptSizing="dynamic">
              <mat-label>Date de l’assemblée</mat-label>
              <input
                matInput
                type="date"
                name="date"
                [min]="s.suivant?.debut ?? ''"
                [max]="s.suivant?.fin ?? ''"
                [ngModel]="date()"
                (ngModelChange)="date.set($event); modifie.set(true)"
              />
              <mat-hint>Dans l’exercice {{ s.suivant?.code }}, sur un mois ouvert</mat-hint>
            </mat-form-field>
            <mat-form-field appearance="outline" subscriptSizing="dynamic">
              <mat-label>Journal</mat-label>
              <mat-select
                name="journal"
                [ngModel]="journalId()"
                (ngModelChange)="journalId.set($event); modifie.set(true)"
              >
                @for (j of journaux(); track j.id) {
                  <mat-option [value]="j.id">{{ j.code }} · {{ j.intitule }}</mat-option>
                }
              </mat-select>
            </mat-form-field>
          </div>

          <h2>La répartition</h2>
          @for (l of lignes(); track $index; let i = $index) {
            <div class="ligne-affectation">
              <mat-form-field appearance="outline" subscriptSizing="dynamic">
                <mat-label>Compte</mat-label>
                <mat-select
                  [name]="'compte' + i"
                  [ngModel]="l.compteNumero"
                  (ngModelChange)="changer(i, 'compteNumero', $event)"
                >
                  @for (c of comptes(); track c.numero) {
                    <mat-option [value]="c.numero">{{ c.numero }} · {{ c.intitule }}</mat-option>
                  }
                </mat-select>
              </mat-form-field>
              @if (l.compteNumero === '465') {
                <mat-form-field appearance="outline" subscriptSizing="dynamic">
                  <mat-label>Code de l’associé</mat-label>
                  <input
                    matInput
                    [name]="'tiers' + i"
                    [ngModel]="l.tiersCode"
                    (ngModelChange)="changer(i, 'tiersCode', $event)"
                  />
                  <mat-hint>465 est un compte de tiers</mat-hint>
                </mat-form-field>
              }
              <mat-form-field appearance="outline" subscriptSizing="dynamic">
                <mat-label>Montant (F)</mat-label>
                <input
                  matInput
                  inputmode="decimal"
                  [name]="'montant' + i"
                  [ngModel]="l.montant"
                  (ngModelChange)="changer(i, 'montant', $event)"
                />
              </mat-form-field>
              <button
                mat-icon-button
                type="button"
                [disabled]="lignes().length === 1"
                (click)="retirer(i)"
                aria-label="Retirer la ligne"
              >
                <svg lucideTrash2 aria-hidden="true"></svg>
              </button>
            </div>
          }
          <div>
            <button mat-stroked-button type="button" (click)="ajouter()">
              <svg class="btn-icon" lucidePlus aria-hidden="true"></svg>Ajouter une ligne
            </button>
          </div>

          <p
            class="controle-etat"
            [class.is-juste]="bilan().reste === 0 && !bilan().illisible"
            [class.is-ecart]="bilan().reste !== 0 || bilan().illisible"
          >
            @if (bilan().illisible) {
              Un montant ne se lit pas : écrivez-le en chiffres.
            } @else if (bilan().reste === 0) {
              Tout le résultat est réparti.
            } @else if (bilan().reste > 0) {
              Reste à répartir : {{ ecrire(bilan().reste) }} F.
            } @else {
              Vous répartissez {{ ecrire(-bilan().reste) }} F de trop.
            }
          </p>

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
            <button
              mat-flat-button
              color="primary"
              type="submit"
              [disabled]="enregistrement() || bilan().reste !== 0 || bilan().illisible"
            >
              Passer l’affectation
            </button>
          </div>
        </form>
      }
    </div>
  `,
  styleUrls: ['./comptabilite.scss'],
  styles: `
    .resultat-a-affecter {
      margin: 0;
      font-weight: 700;
      font-size: var(--mtm-fs-md);
    }
    .ligne-affectation {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px 12px;

      mat-form-field {
        flex: 1 1 200px;
      }
    }
  `,
})
export class AffectationResultatPage implements OnInit, AvecModifications {
  private readonly api = inject(ComptabiliteApiService);
  private readonly notify = inject(NotificationService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  protected exerciceId: string | null = null;
  protected readonly enClair = resultatEnClair;
  protected readonly ecrire = ecrireMontant;

  protected readonly chargement = signal(true);
  protected readonly enregistrement = signal(false);
  protected readonly modifie = signal(false);
  protected readonly erreur = signal<string | null>(null);
  protected readonly situation = signal<SituationClotureExercice | null>(null);
  protected readonly journaux = signal<JournalComptable[]>([]);
  protected readonly journalId = signal('');
  protected readonly date = signal('');
  protected readonly lignes = signal<LigneAffectationSaisie[]>([]);

  protected readonly comptes = computed(() =>
    (this.situation()?.resultat.resultat ?? 0) >= 0
      ? COMPTES_AFFECTATION_BENEFICE
      : COMPTES_AFFECTATION_PERTE,
  );
  protected readonly bilan = computed(() =>
    bilanAffectation(this.situation()?.resultat.resultat ?? 0, this.lignes()),
  );

  ngOnInit(): void {
    this.exerciceId = this.route.snapshot.queryParamMap.get('exercice');
    forkJoin([this.api.clotureExercice(this.exerciceId), this.api.journaux()]).subscribe({
      next: ([s, journaux]) => {
        this.exerciceId = s.exercice.id;
        if (!s.peutAffecter) {
          this.notify.error(
            null,
            s.affectation
              ? `Le résultat de ${s.exercice.code} est déjà affecté.`
              : 'Le résultat s’affecte une fois l’exercice clôturé.',
          );
          void this.router.navigate(['/comptabilite/cloture-exercice'], {
            queryParams: { exercice: s.exercice.id },
          });
          return;
        }
        this.situation.set(s);
        const od = journaux.filter((j) => j.statut === 'actif' && j.type === 'operations_diverses');
        this.journaux.set(od);
        this.journalId.set(od.find((j) => j.code === 'OD')?.id ?? od[0]?.id ?? '');
        this.lignes.set(affectationProposee(s.resultat.resultat));
        this.chargement.set(false);
      },
      error: (error: unknown) => {
        this.chargement.set(false);
        this.notify.error(error, 'Impossible de préparer l’affectation');
      },
    });
  }

  aDesModifications(): boolean {
    return !this.enregistrement() && this.modifie();
  }

  protected changer(i: number, champ: keyof LigneAffectationSaisie, valeur: string): void {
    this.lignes.update((ls) => ls.map((l, k) => (k === i ? { ...l, [champ]: valeur } : l)));
    this.modifie.set(true);
  }

  protected ajouter(): void {
    this.lignes.update((ls) => [
      ...ls,
      { compteNumero: this.comptes()[0].numero, tiersCode: '', montant: '' },
    ]);
    this.modifie.set(true);
  }

  protected retirer(i: number): void {
    this.lignes.update((ls) => ls.filter((_, k) => k !== i));
    this.modifie.set(true);
  }

  protected enregistrer(): void {
    this.erreur.set(null);
    const s = this.situation();
    if (!s) return;
    if (!this.date()) {
      this.erreur.set('Indiquez la date de l’assemblée.');
      return;
    }
    if (!this.journalId()) {
      this.erreur.set('Choisissez le journal.');
      return;
    }
    this.enregistrement.set(true);
    this.api
      .affecterResultat(s.exercice.id, {
        journalId: this.journalId(),
        date: this.date(),
        lignes: this.lignes().map((l) => ({
          compteNumero: l.compteNumero,
          tiersCode: l.compteNumero === '465' ? l.tiersCode.trim() || null : null,
          montant: montantPourApi(lireMontant(l.montant) ?? 0),
        })),
      })
      .subscribe({
        next: (p) => {
          this.modifie.set(false);
          this.notify.success(`Résultat affecté : pièce ${p.numero}`);
          void this.router.navigate(['/comptabilite/cloture-exercice'], {
            queryParams: { exercice: s.exercice.id },
          });
        },
        error: (error: unknown) => {
          this.enregistrement.set(false);
          this.notify.error(error, 'Affectation impossible');
        },
      });
  }
}
