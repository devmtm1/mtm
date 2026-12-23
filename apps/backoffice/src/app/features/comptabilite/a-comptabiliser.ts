import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import {
  LucideChevronDown,
  LucideCircleAlert,
  LucideCircleCheck,
  LucideEyeOff,
  LucideInbox,
  LucideListChecks,
  LucidePlay,
  LucideRotateCcw,
  LucideSettings2,
} from '@lucide/angular';
import { forkJoin } from 'rxjs';
import {
  ComptabiliteApiService,
  type CodeTaxe,
  type EvenementComptable,
  type JournalComptable,
  type RegleComptabilisation,
  type ResultatLot,
  type SectionAnalytique,
  type TableauComptabilisation,
} from '../../core/services/api/comptabilite-api.service';
import type { AvecModifications } from '../../core/guards/modifications-non-enregistrees.guard';
import { SessionService } from '../../core/services/session.service';
import { NotificationService } from '../../shared/services/notification.service';
import { decouperLien, montantEtat } from './etats.regles';

type Onglet = 'proposees' | 'erreurs' | 'ignores' | 'regles';

const ONGLETS: Onglet[] = ['proposees', 'erreurs', 'ignores', 'regles'];

type FormRegle = FormGroup<{
  journalId: FormControl<string | null>;
  compteNumero: FormControl<string>;
  tiersCode: FormControl<string>;
  sectionCode: FormControl<string | null>;
  taxeCode: FormControl<string | null>;
  depuis: FormControl<string>;
}>;

/**
 * « À comptabiliser » : ce que le moteur a fait des opérations de l'ERP. Les pièces proposées, au brouillard, se
 * contrôlent et se valident en lot ; les événements en erreur disent ce qu'il faut régler, puis se retraitent ; les
 * règles de comptabilisation donnent les comptes que les opérations ne portent pas.
 */
@Component({
  selector: 'app-a-comptabiliser',
  standalone: true,
  imports: [
    DatePipe,
    ReactiveFormsModule,
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    LucideChevronDown,
    LucideCircleAlert,
    LucideCircleCheck,
    LucideEyeOff,
    LucideInbox,
    LucideListChecks,
    LucidePlay,
    LucideRotateCcw,
    LucideSettings2,
  ],
  templateUrl: './a-comptabiliser.html',
  styleUrls: [
    './comptabilite.scss',
    './parametres-comptables.scss',
    './pieces.scss',
    './etats-comptables.scss',
    './a-comptabiliser.scss',
  ],
})
export class AComptabiliserPage implements OnInit, AvecModifications {
  private readonly api = inject(ComptabiliteApiService);
  private readonly notify = inject(NotificationService);
  private readonly session = inject(SessionService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  protected readonly peutValider = this.session.hasPermission('comptabilite:valider');
  protected readonly peutRegler = this.session.hasPermission('comptabilite:administrer');
  protected readonly montant = montantEtat;
  protected readonly lien = decouperLien;

  protected readonly loading = signal(true);
  protected readonly occupe = signal(false);
  protected readonly onglet = signal<Onglet>('proposees');
  protected readonly tableau = signal<TableauComptabilisation | null>(null);
  protected readonly regles = signal<RegleComptabilisation[]>([]);
  protected readonly journaux = signal<JournalComptable[]>([]);
  protected readonly sections = signal<SectionAnalytique[]>([]);
  /** Les TVA collectées actives, pour les honoraires de gestion. */
  protected readonly taxes = signal<CodeTaxe[]>([]);
  protected readonly selection = signal<ReadonlySet<string>>(new Set());
  protected readonly refusees = signal<ResultatLot['refusees']>([]);
  /** L'événement dont on saisit le motif pour l'ignorer. */
  protected readonly aIgnorer = signal<string | null>(null);
  protected readonly motif = new FormControl('', { nonNullable: true });
  protected readonly formsRegles = new Map<string, FormRegle>();

  protected readonly erreurs = computed(() =>
    (this.tableau()?.evenements ?? []).filter(
      (e) => e.statut === 'erreur' || e.statut === 'a_traiter',
    ),
  );
  protected readonly ignores = computed(() =>
    (this.tableau()?.evenements ?? []).filter((e) => e.statut === 'ignore'),
  );
  protected readonly toutSelectionne = computed(() => {
    const pieces = this.tableau()?.pieces ?? [];
    return pieces.length > 0 && pieces.every((p) => this.selection().has(p.id));
  });
  protected readonly reglesIncompletes = computed(
    () => this.regles().filter((r) => r.incomplete).length,
  );

  /** Ne montrer que les règles qui attendent un compte. */
  protected readonly seulementARegler = signal(false);
  /** Les règles à régler d'abord, puis les autres, chacune dans son ordre d'origine. */
  protected readonly reglesAffichees = computed(() => {
    const liste = this.regles();
    const aRegler = liste.filter((r) => r.incomplete);
    return this.seulementARegler() ? aRegler : [...aRegler, ...liste.filter((r) => !r.incomplete)];
  });

  /** Options (journal, tiers, section) ouvertes ou fermées par la personne ; sinon ouvertes si l'une est déjà réglée. */
  private readonly choixOptions = signal<Record<string, boolean>>({});
  protected optionsOuvertes(r: RegleComptabilisation): boolean {
    return this.choixOptions()[r.code] ?? !!(r.journal || r.tiers || r.section);
  }
  protected basculerOptions(code: string): void {
    const regle = this.regles().find((r) => r.code === code);
    const actuel = regle ? this.optionsOuvertes(regle) : false;
    this.choixOptions.update((c) => ({ ...c, [code]: !actuel }));
  }

  ngOnInit(): void {
    const o = this.route.snapshot.queryParamMap.get('onglet') as Onglet | null;
    if (o && ONGLETS.includes(o)) this.onglet.set(o);
    forkJoin({
      tableau: this.api.aComptabiliser(),
      regles: this.api.reglesComptabilisation(),
      journaux: this.api.journaux(),
      sections: this.api.sections(),
      taxes: this.api.taxes(),
    }).subscribe({
      next: (r) => {
        this.tableau.set(r.tableau);
        this.journaux.set(r.journaux);
        this.sections.set(r.sections);
        this.taxes.set(
          r.taxes.filter((t) => t.type === 'tva_collectee' && t.statut === 'actif'),
        );
        this.poserRegles(r.regles);
        this.loading.set(false);
      },
      error: (error: unknown) => {
        this.loading.set(false);
        this.notify.error(error, 'Chargement impossible');
      },
    });
  }

  aDesModifications(): boolean {
    return (
      [...this.formsRegles.values()].some((f) => f.dirty) ||
      (!!this.aIgnorer() && !!this.motif.value.trim())
    );
  }

  protected choisir(onglet: Onglet): void {
    this.onglet.set(onglet);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { onglet: onglet === 'proposees' ? null : onglet },
      replaceUrl: true,
    });
  }

  // ---------------------------------------------------------------- pièces proposées

  protected basculer(id: string): void {
    const s = new Set(this.selection());
    if (s.has(id)) s.delete(id);
    else s.add(id);
    this.selection.set(s);
  }

  protected basculerTout(): void {
    this.selection.set(
      this.toutSelectionne() ? new Set() : new Set((this.tableau()?.pieces ?? []).map((p) => p.id)),
    );
  }

  protected validerSelection(): void {
    const ids = [...this.selection()];
    if (ids.length === 0) return;
    this.occupe.set(true);
    this.api.validerLot(ids).subscribe({
      next: (r) => {
        this.refusees.set(r.refusees);
        if (r.validees.length) {
          this.notify.success(
            r.validees.length === 1 ? '1 pièce validée' : `${r.validees.length} pièces validées`,
          );
        }
        this.selection.set(new Set(r.refusees.map((x) => x.id)));
        this.recharger();
      },
      error: (error: unknown) => {
        this.occupe.set(false);
        this.notify.error(error, 'Validation impossible');
      },
    });
  }

  protected libelleRefus(id: string): string | null {
    return this.refusees().find((r) => r.id === id)?.message ?? null;
  }

  // ---------------------------------------------------------------- événements

  protected traiterMaintenant(): void {
    this.occupe.set(true);
    this.api.traiterEvenements().subscribe({
      next: (r) => {
        if (r.comptabilises === 0 && r.erreurs === 0)
          this.notify.info('Rien de nouveau à comptabiliser');
        else
          this.notify.success(
            `${r.comptabilises} pièce(s) proposée(s)${r.erreurs ? `, ${r.erreurs} en erreur` : ''}`,
          );
        this.recharger();
      },
      error: (error: unknown) => {
        this.occupe.set(false);
        this.notify.error(error, 'Traitement impossible');
      },
    });
  }

  protected retraiter(e: EvenementComptable): void {
    this.occupe.set(true);
    this.api.retraiterEvenement(e.id).subscribe({
      next: (r) => {
        if (r.statut === 'comptabilise')
          this.notify.success('Pièce proposée : elle attend votre validation');
        else this.notify.info('Toujours en erreur : voyez le message');
        this.recharger();
      },
      error: (error: unknown) => {
        this.occupe.set(false);
        this.notify.error(error, 'Retraitement impossible');
      },
    });
  }

  protected demanderIgnorer(id: string | null): void {
    this.aIgnorer.set(id);
    this.motif.reset('');
  }

  protected ignorer(e: EvenementComptable): void {
    const motif = this.motif.value.trim();
    if (!motif) return;
    this.occupe.set(true);
    this.api.ignorerEvenement(e.id, motif).subscribe({
      next: () => {
        this.notify.success('Événement écarté');
        this.demanderIgnorer(null);
        this.recharger();
      },
      error: (error: unknown) => {
        this.occupe.set(false);
        this.notify.error(error, 'Impossible d’écarter cet événement');
      },
    });
  }

  // ---------------------------------------------------------------- règles

  protected form(code: string): FormRegle {
    return this.formsRegles.get(code)!;
  }

  protected enregistrerRegle(r: RegleComptabilisation): void {
    const f = this.form(r.code).getRawValue();
    this.occupe.set(true);
    this.api
      .modifierRegle(r.code, {
        journalId: f.journalId,
        compteNumero: f.compteNumero.trim() || null,
        tiersCode: f.tiersCode.trim() || null,
        sectionCode: f.sectionCode,
        ...(r.avecTaxe ? { taxeCode: f.taxeCode } : {}),
        ...(r.avecDepuis ? { depuis: f.depuis || null } : {}),
      })
      .subscribe({
        next: (maj) => {
          this.occupe.set(false);
          this.regles.update((liste) => liste.map((x) => (x.code === maj.code ? maj : x)));
          this.form(r.code).markAsPristine();
          this.notify.success(`Règle « ${maj.intitule} » enregistrée`);
        },
        error: (error: unknown) => {
          this.occupe.set(false);
          this.notify.error(error, 'Enregistrement impossible');
        },
      });
  }

  private poserRegles(regles: RegleComptabilisation[]): void {
    this.regles.set(regles);
    for (const r of regles) {
      const f: FormRegle = new FormGroup({
        journalId: new FormControl<string | null>(r.journal?.id ?? null),
        compteNumero: new FormControl(r.compte?.numero ?? '', { nonNullable: true }),
        tiersCode: new FormControl(r.tiers?.code ?? '', { nonNullable: true }),
        sectionCode: new FormControl<string | null>(r.section?.code ?? null),
        taxeCode: new FormControl<string | null>(r.taxe?.code ?? null),
        depuis: new FormControl(r.depuis ?? '', { nonNullable: true }),
      });
      if (!this.peutRegler) f.disable();
      this.formsRegles.set(r.code, f);
    }
  }

  private recharger(): void {
    this.api.aComptabiliser().subscribe({
      next: (t) => {
        this.tableau.set(t);
        const restantes = new Set(t.pieces.map((p) => p.id));
        this.selection.set(new Set([...this.selection()].filter((id) => restantes.has(id))));
        this.occupe.set(false);
      },
      error: (error: unknown) => {
        this.occupe.set(false);
        this.notify.error(error, 'Chargement impossible');
      },
    });
  }
}
