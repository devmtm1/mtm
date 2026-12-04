import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  LucideDownload,
  LucideFileSpreadsheet,
  LucidePercent,
  LucideTriangleAlert,
} from '@lucide/angular';
import type { AvecModifications } from '../../core/guards/modifications-non-enregistrees.guard';
import {
  ComptabiliteApiService,
  type CompteTva,
  type EtatTva,
} from '../../core/services/api/comptabilite-api.service';
import { SessionService } from '../../core/services/session.service';
import { NotificationService } from '../../shared/services/notification.service';
import { downloadBlob } from '../../shared/utils/download';
import { ChoixCompte } from './choix-compte';
import { montantEtat } from './etats.regles';
import { moisPrecedent } from './rapprochement-bancaire.regles';
import { refusLiquidation, resultatTva } from './tva.regles';

type Vue = 'tva' | 'retenues';

/**
 * La TVA et les retenues à la source d'un mois, lues sur les comptes 443, 445 et 447 : ce qui se reporte sur la
 * déclaration, le détail par compte et par pièce, et la liquidation du mois (une pièce validée qui solde la TVA sur la
 * TVA due ou le crédit à reporter).
 */
@Component({
  selector: 'app-tva',
  standalone: true,
  imports: [
    DatePipe,
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatSelectModule,
    ChoixCompte,
    LucideDownload,
    LucideFileSpreadsheet,
    LucidePercent,
    LucideTriangleAlert,
  ],
  templateUrl: './tva.html',
  styleUrls: ['./comptabilite.scss', './etats-comptables.scss', './tva.scss'],
})
export class TvaPage implements OnInit, AvecModifications {
  private readonly api = inject(ComptabiliteApiService);
  private readonly notify = inject(NotificationService);
  private readonly session = inject(SessionService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  protected readonly peutValider = this.session.hasPermission('comptabilite:valider');
  protected readonly peutExporter = this.session.hasPermission('comptabilite:exporter');
  protected readonly montant = montantEtat;

  protected readonly vues: readonly { cle: Vue; libelle: string }[] = [
    { cle: 'tva', libelle: 'TVA' },
    { cle: 'retenues', libelle: 'Retenues à la source' },
  ];
  protected readonly vue = signal<Vue>('tva');
  protected readonly mois = signal(moisPrecedent());
  protected readonly etat = signal<EtatTva | null>(null);
  protected readonly loading = signal(true);
  protected readonly lecture = signal(false);
  protected readonly occupe = signal(false);
  protected readonly export = signal<'pdf' | 'excel' | null>(null);

  /** Le formulaire de liquidation. */
  protected readonly journalId = signal<string | null>(null);
  protected readonly compteDue = signal<string | null>(null);
  protected readonly compteCredit = signal<string | null>(null);
  protected readonly dateLiquidation = signal('');
  private readonly modifie = signal(false);

  protected readonly resultat = computed(() => {
    const e = this.etat();
    return e ? resultatTva(e.synthese) : null;
  });
  protected readonly collectee = computed(
    () => this.etat()?.comptes.filter((c) => c.famille === 'collectee') ?? [],
  );
  protected readonly deductible = computed(
    () => this.etat()?.comptes.filter((c) => c.famille === 'deductible') ?? [],
  );
  protected readonly groupes = computed(() => [
    { titre: 'TVA collectée', comptes: this.collectee() },
    { titre: 'TVA déductible', comptes: this.deductible() },
  ]);
  /** La liquidation en vigueur (pas contre-passée). */
  protected readonly liquidee = computed(() => {
    const l = this.etat()?.liquidation;
    return l && !l.annulee ? l : null;
  });
  protected readonly refus = computed(() => {
    const e = this.etat();
    if (!e) return null;
    return refusLiquidation({
      journalId: this.journalId(),
      compteDue: this.compteDue(),
      compteCredit: this.compteCredit(),
      date: this.dateLiquidation(),
      du: e.du,
      au: e.au,
    });
  });
  protected readonly aLiquider = computed(() => {
    const s = this.etat()?.synthese;
    return !!s && (s.tvaCollectee !== 0 || s.tvaDeductible !== 0 || s.creditAnterieur !== 0);
  });

  ngOnInit(): void {
    const q = this.route.snapshot.queryParamMap;
    const mois = q.get('mois');
    if (mois && /^\d{4}-\d{2}$/.test(mois)) this.mois.set(mois);
    if (q.get('vue') === 'retenues') this.vue.set('retenues');
    this.charger();
  }

  aDesModifications(): boolean {
    return this.modifie() && !this.liquidee();
  }

  protected choisirVue(v: Vue): void {
    this.vue.set(v);
    this.naviguer();
  }

  protected changerMois(evenement: Event): void {
    const valeur = (evenement.target as HTMLInputElement).value;
    if (!valeur) return;
    this.mois.set(valeur);
    this.charger();
  }

  protected choisirJournal(id: string): void {
    this.journalId.set(id);
    this.modifie.set(true);
  }

  protected choisirCompteDue(numero: string | null): void {
    this.compteDue.set(numero);
    this.modifie.set(true);
  }

  protected choisirCompteCredit(numero: string | null): void {
    this.compteCredit.set(numero);
    this.modifie.set(true);
  }

  protected saisirDate(evenement: Event): void {
    this.dateLiquidation.set((evenement.target as HTMLInputElement).value);
    this.modifie.set(true);
  }

  protected lignesDe(c: CompteTva) {
    return this.etat()?.detail.filter((l) => l.compteNumero === c.numero) ?? [];
  }

  protected compteLie(numero: string | null) {
    return this.etat()?.parametres.comptes.find((c) => c.numero === numero) ?? null;
  }

  protected liquider(): void {
    const e = this.etat();
    const journalId = this.journalId();
    const compteDue = this.compteDue();
    const compteCredit = this.compteCredit();
    if (!e || !journalId || !compteDue || !compteCredit || this.refus()) return;
    this.occupe.set(true);
    this.api
      .liquiderTva({
        mois: e.mois,
        journalId,
        compteDue,
        compteCredit,
        date: this.dateLiquidation(),
      })
      .subscribe({
        next: (r) => {
          this.occupe.set(false);
          this.modifie.set(false);
          this.notify.success(
            r.creditAReporter > 0
              ? `TVA liquidée (pièce ${r.numero}) : crédit de ${montantEtat(r.creditAReporter, false)} F à reporter`
              : `TVA liquidée (pièce ${r.numero}) : ${montantEtat(r.tvaDue, false)} F à payer`,
          );
          this.charger();
        },
        error: (error: unknown) => {
          this.occupe.set(false);
          this.notify.error(error, 'Liquidation impossible');
        },
      });
  }

  protected exporter(format: 'pdf' | 'excel'): void {
    const mois = this.mois();
    this.export.set(format);
    this.api.exportTva(mois, format).subscribe({
      next: (blob) => {
        this.export.set(null);
        downloadBlob(blob, `tva-${mois}.${format === 'pdf' ? 'pdf' : 'xlsx'}`);
      },
      error: (error: unknown) => {
        this.export.set(null);
        this.notify.error(error, 'Export impossible');
      },
    });
  }

  private naviguer(): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { mois: this.mois(), vue: this.vue() === 'retenues' ? 'retenues' : null },
      replaceUrl: true,
    });
  }

  private charger(): void {
    this.naviguer();
    this.lecture.set(true);
    this.api.etatTva(this.mois()).subscribe({
      next: (e) => {
        this.loading.set(false);
        this.lecture.set(false);
        this.etat.set(e);
        // Le formulaire repart des choix proposés (ceux de la dernière liquidation, sinon 4441 et 4449).
        this.journalId.set(e.parametres.journalId);
        this.compteDue.set(e.parametres.compteDue);
        this.compteCredit.set(e.parametres.compteCredit);
        this.dateLiquidation.set(e.au);
        this.modifie.set(false);
      },
      error: (error: unknown) => {
        this.loading.set(false);
        this.lecture.set(false);
        this.notify.error(error, 'Impossible de charger la TVA du mois');
      },
    });
  }
}
