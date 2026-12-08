import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { LucideLink, LucideUnlink, LucideWandSparkles } from '@lucide/angular';
import type { AvecModifications } from '../../core/guards/modifications-non-enregistrees.guard';
import {
  ComptabiliteApiService,
  type CompteLettrable,
  type LigneALettrer,
  type ListeLettrage,
  type TiersALettrer,
} from '../../core/services/api/comptabilite-api.service';
import { SessionService } from '../../core/services/session.service';
import { NotificationService } from '../../shared/services/notification.service';
import { montantEtat, soldeEtat } from './etats.regles';
import { selectionLettrage } from './lettrage.regles';

/**
 * Le lettrage d'un compte : on rapproche les lignes qui se répondent (un loyer appelé et son encaissement, une facture
 * et son règlement). Une sélection soldée est lettrée complètement (code en majuscules) et sort du suivi ; une sélection
 * qui ne l'est pas est lettrée partiellement (code en minuscules) et y reste. Les écritures elles-mêmes ne bougent pas.
 */
@Component({
  selector: 'app-lettrage',
  standalone: true,
  imports: [
    DatePipe,
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatSelectModule,
    LucideLink,
    LucideUnlink,
    LucideWandSparkles,
  ],
  templateUrl: './lettrage.html',
  styleUrls: ['./comptabilite.scss', './etats-comptables.scss', './lettrage.scss'],
})
export class LettragePage implements OnInit, AvecModifications {
  private readonly api = inject(ComptabiliteApiService);
  private readonly notify = inject(NotificationService);
  private readonly session = inject(SessionService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  protected readonly peutLettrer = this.session.hasPermission('comptabilite:valider');
  protected readonly montant = montantEtat;
  protected readonly solde = soldeEtat;

  protected readonly loading = signal(true);
  protected readonly comptes = signal<CompteLettrable[]>([]);
  protected readonly tiers = signal<TiersALettrer[]>([]);
  protected readonly compte = signal<string | null>(null);
  protected readonly code = signal<string | null>(null);
  protected readonly nonLettrees = signal(true);
  protected readonly liste = signal<ListeLettrage | null>(null);
  protected readonly lecture = signal(false);
  protected readonly occupe = signal(false);
  protected readonly selection = signal<ReadonlySet<string>>(new Set());

  protected readonly compteChoisi = computed(
    () => this.comptes().find((c) => c.numero === this.compte()) ?? null,
  );
  /** Sur un compte collectif, on lettre tiers par tiers. */
  protected readonly attendTiers = computed(() => !!this.compteChoisi()?.collectif && !this.code());
  protected readonly choix = computed(() =>
    selectionLettrage(this.liste()?.lignes ?? [], this.selection()),
  );

  ngOnInit(): void {
    const q = this.route.snapshot.queryParamMap;
    this.compte.set(q.get('compte'));
    this.code.set(q.get('tiers'));
    if (q.get('tout') === '1') this.nonLettrees.set(false);
    this.api.comptesLettrables().subscribe({
      next: (comptes) => {
        this.comptes.set(comptes);
        if (this.compte() && !comptes.some((c) => c.numero === this.compte())) {
          this.compte.set(null);
          this.code.set(null);
        }
        this.chargerTiers();
        this.chargerLignes();
        this.finChargement();
      },
      error: (error: unknown) => {
        this.finChargement();
        this.notify.error(error, 'Impossible de charger les comptes lettrables');
      },
    });
  }

  aDesModifications(): boolean {
    return this.selection().size > 0;
  }

  protected choisirCompte(numero: string | null): void {
    this.compte.set(numero);
    this.code.set(null);
    this.tiers.set([]);
    this.liste.set(null);
    this.selection.set(new Set());
    this.memoriser();
    this.chargerTiers();
    this.chargerLignes();
  }

  protected choisirTiers(code: string | null): void {
    this.code.set(code);
    this.selection.set(new Set());
    this.memoriser();
    this.chargerLignes();
  }

  protected basculerNonLettrees(evenement: Event): void {
    this.nonLettrees.set((evenement.target as HTMLInputElement).checked);
    this.memoriser();
    this.chargerLignes();
  }

  protected basculer(ligne: LigneALettrer): void {
    const s = new Set(this.selection());
    if (s.has(ligne.id)) s.delete(ligne.id);
    else s.add(ligne.id);
    this.selection.set(s);
  }

  /** Lettre la sélection : complètement si elle est soldée, partiellement sinon. */
  protected lettrer(): void {
    const ids = [...this.selection()];
    if (this.choix().refus) return;
    this.occupe.set(true);
    this.api.lettrer(ids).subscribe({
      next: (l) => {
        this.occupe.set(false);
        this.selection.set(new Set());
        this.notify.success(
          l.complet
            ? `Lettrage ${l.code} : les lignes sont soldées`
            : `Lettrage partiel ${l.code} : le reste demeure à suivre`,
        );
        this.rafraichir();
      },
      error: (error: unknown) => {
        this.occupe.set(false);
        this.notify.error(error, 'Lettrage impossible');
      },
    });
  }

  protected delettrer(ligne: LigneALettrer): void {
    const lettrage = ligne.lettrage;
    if (!lettrage) return;
    this.occupe.set(true);
    this.api.delettrer(lettrage.id).subscribe({
      next: (r) => {
        this.occupe.set(false);
        this.notify.success(
          `Lettrage ${lettrage.code} défait : ${r.lignes} ligne${r.lignes > 1 ? 's reviennent' : ' revient'} en suivi`,
        );
        this.rafraichir();
      },
      error: (error: unknown) => {
        this.occupe.set(false);
        this.notify.error(error, 'Délettrage impossible');
      },
    });
  }

  /** Le lettrage automatique : sur le compte et le tiers affichés, ou sur tous les comptes lettrables. */
  protected automatique(): void {
    this.occupe.set(true);
    this.api
      .lettrageAutomatique({ compteNumero: this.compte(), tiersCode: this.code() })
      .subscribe({
        next: (r) => {
          this.occupe.set(false);
          if (r.lettrages === 0) this.notify.info('Rien à lettrer automatiquement');
          else
            this.notify.success(
              `${r.lettrages} lettrage${r.lettrages > 1 ? 's' : ''} : ${r.lignes} lignes soldées`,
            );
          this.selection.set(new Set());
          this.rafraichir();
        },
        error: (error: unknown) => {
          this.occupe.set(false);
          this.notify.error(error, 'Lettrage automatique impossible');
        },
      });
  }

  private rafraichir(): void {
    this.chargerTiers();
    this.chargerLignes();
  }

  private chargerTiers(): void {
    const compte = this.compteChoisi();
    if (!compte?.collectif) return;
    this.api.tiersALettrer(compte.numero).subscribe({
      next: (t) => this.tiers.set(t),
      error: (error: unknown) => this.notify.error(error, 'Impossible de charger les tiers'),
    });
  }

  private chargerLignes(): void {
    const compte = this.compte();
    if (!compte || this.attendTiers()) {
      this.liste.set(null);
      return;
    }
    this.lecture.set(true);
    this.api
      .lignesALettrer({ compte, tiers: this.code(), nonLettrees: this.nonLettrees() })
      .subscribe({
        next: (liste) => {
          this.lecture.set(false);
          this.liste.set(liste);
          // Une ligne lettrée entre-temps (ou masquée) quitte la sélection.
          const presentes = new Set(liste.lignes.map((l) => l.id));
          this.selection.set(new Set([...this.selection()].filter((id) => presentes.has(id))));
        },
        error: (error: unknown) => {
          this.lecture.set(false);
          this.notify.error(error, 'Impossible de charger les lignes');
        },
      });
  }

  private memoriser(): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        compte: this.compte(),
        tiers: this.code(),
        tout: this.nonLettrees() ? null : '1',
      },
      replaceUrl: true,
    });
  }

  /** Le squelette ne s'affiche qu'au premier chargement : ensuite l'écran se met à jour en place. */
  private finChargement(): void {
    this.loading.set(false);
  }
}
