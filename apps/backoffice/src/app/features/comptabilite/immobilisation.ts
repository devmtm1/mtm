import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatRadioModule } from '@angular/material/radio';
import { MatSelectModule } from '@angular/material/select';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  LucideArrowLeft,
  LucideDownload,
  LucidePencil,
  LucidePlus,
  LucideTrash2,
  LucideTriangleAlert,
} from '@lucide/angular';
import type { AvecModifications } from '../../core/guards/modifications-non-enregistrees.guard';
import {
  ComptabiliteApiService,
  type CompteLie,
  type DetailImmobilisation,
} from '../../core/services/api/comptabilite-api.service';
import { SessionService } from '../../core/services/session.service';
import { ConfirmService } from '../../shared/dialogs/confirm-dialog';
import { NotificationService } from '../../shared/services/notification.service';
import { downloadBlob } from '../../shared/utils/download';
import { ChoixCompte } from './choix-compte';
import { montantEtat } from './etats.regles';
import {
  STATUTS_IMMOBILISATION,
  dureeEnLettres,
  refusSortie,
  resultatCession,
} from './immobilisations.regles';
import { lireMontant } from './saisie.regles';

/** Le numéro d'un objet du patrimoine : 3 → « MTM 0003 ». */
function numeroMtm(n: number): string {
  return `MTM ${String(n).padStart(4, '0')}`;
}

/**
 * La fiche d'une immobilisation : ses chiffres, son tableau d'amortissement (par année et mois par mois, avec les pièces
 * passées), ses composants, et sa sortie (cession ou mise au rebut), saisie sur la page même.
 */
@Component({
  selector: 'app-immobilisation',
  standalone: true,
  imports: [
    DatePipe,
    FormsModule,
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatRadioModule,
    MatSelectModule,
    LucideArrowLeft,
    LucideDownload,
    LucidePencil,
    LucidePlus,
    LucideTrash2,
    LucideTriangleAlert,
    ChoixCompte,
  ],
  templateUrl: './immobilisation.html',
  styleUrls: ['./comptabilite.scss', './etats-comptables.scss', './immobilisations.scss'],
})
export class ImmobilisationPage implements OnInit, AvecModifications {
  private readonly api = inject(ComptabiliteApiService);
  private readonly notify = inject(NotificationService);
  private readonly session = inject(SessionService);
  private readonly confirmer = inject(ConfirmService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  protected readonly peutCreer = this.session.hasPermission('comptabilite:creer');
  protected readonly peutModifier = this.session.hasPermission('comptabilite:modifier');
  protected readonly peutValider = this.session.hasPermission('comptabilite:valider');
  protected readonly peutExporter = this.session.hasPermission('comptabilite:exporter');
  protected readonly montant = montantEtat;
  protected readonly duree = dureeEnLettres;
  protected readonly statuts = STATUTS_IMMOBILISATION;
  protected readonly mtm = numeroMtm;

  protected readonly loading = signal(true);
  protected readonly occupe = signal(false);
  protected readonly fiche = signal<DetailImmobilisation | null>(null);
  /** L'objet du patrimoine à sortir aussi de l'inventaire, après une sortie. */
  protected readonly materielASortir = signal<number | null>(null);

  /** La sortie, saisie sur la page. */
  protected readonly sortieOuverte = signal(false);
  protected readonly typeSortie = signal<'cession' | 'rebut'>('cession');
  protected readonly dateSortie = signal('');
  protected readonly prixSortie = signal('');
  protected readonly contrepartie = signal<string | null>(null);
  protected readonly journalSortie = signal<string | null>(null);
  protected readonly motifSortie = signal('');

  protected readonly estSortie = computed(() => this.fiche()?.statut !== 'en_service');
  protected readonly peutSupprimer = computed(() => {
    const f = this.fiche();
    return !!f && this.peutModifier && !f.verrouillee && !f.sortie && f.composants.length === 0;
  });
  protected readonly initialContrepartie = computed<CompteLie | null>(
    () => this.fiche()?.propositions.creanceCession ?? null,
  );
  /** La valeur nette à la fin du mois de la sortie, d'après le plan (l'API complète les dotations jusque-là). */
  protected readonly vncSortie = computed(() => {
    const f = this.fiche();
    const date = this.dateSortie();
    if (!f) return 0;
    if (!f.dureeMois || f.plan.length === 0 || !date) return f.vnc;
    const mois = date.slice(0, 7);
    if (mois < f.plan[0].mois) return f.valeurOrigine;
    const ligne = [...f.plan].reverse().find((l) => l.mois <= mois);
    return ligne?.vnc ?? f.vnc;
  });
  protected readonly prixLu = computed(() => {
    const c = lireMontant(this.prixSortie());
    return c === null ? null : c / 100;
  });
  protected readonly resultat = computed(() =>
    this.typeSortie() === 'cession'
      ? resultatCession(this.prixLu() ?? 0, this.vncSortie())
      : resultatCession(0, this.vncSortie()),
  );
  protected readonly refus = computed(() => {
    const f = this.fiche();
    if (!f) return null;
    return refusSortie({
      type: this.typeSortie(),
      date: this.dateSortie(),
      dateAcquisition: f.dateAcquisition,
      prix: this.prixSortie().trim() === '' ? null : this.prixLu(),
      motif: this.motifSortie(),
      journalId: this.journalSortie(),
    });
  });

  ngOnInit(): void {
    this.charger();
  }

  aDesModifications(): boolean {
    return this.sortieOuverte() && (!!this.prixSortie() || !!this.motifSortie().trim());
  }

  protected ouvrirSortie(): void {
    const f = this.fiche();
    if (!f) return;
    this.typeSortie.set('cession');
    this.dateSortie.set(new Date().toISOString().slice(0, 10));
    this.prixSortie.set('');
    this.motifSortie.set('');
    this.contrepartie.set(f.propositions.creanceCession?.numero ?? null);
    this.journalSortie.set(f.journaux[0]?.id ?? null);
    this.sortieOuverte.set(true);
  }

  protected fermerSortie(): void {
    this.sortieOuverte.set(false);
  }

  protected sortir(): void {
    const f = this.fiche();
    const journalId = this.journalSortie();
    if (!f || !journalId || this.refus()) return;
    const cession = this.typeSortie() === 'cession';
    this.occupe.set(true);
    this.api
      .sortirImmobilisation(f.id, {
        type: this.typeSortie(),
        date: this.dateSortie(),
        prix: cession ? (this.prixLu() ?? 0) : undefined,
        compteContrepartie: cession ? this.contrepartie() : null,
        journalId,
        motif: this.motifSortie().trim(),
      })
      .subscribe({
        next: (r) => {
          this.occupe.set(false);
          this.sortieOuverte.set(false);
          this.materielASortir.set(r.materielASortir);
          this.notify.success(`Sortie passée (pièce ${r.numero})`);
          this.charger();
        },
        error: (error: unknown) => {
          this.occupe.set(false);
          this.notify.error(error, 'Sortie impossible');
        },
      });
  }

  protected telechargerTableau(): void {
    const f = this.fiche();
    if (!f) return;
    this.api.pdfTableauAmortissement(f.id).subscribe({
      next: (blob) => downloadBlob(blob, `amortissement-${f.code}.pdf`),
      error: (error: unknown) => this.notify.error(error, 'PDF impossible'),
    });
  }

  protected supprimer(): void {
    const f = this.fiche();
    if (!f) return;
    this.confirmer
      .ask({
        title: `Supprimer ${f.code}`,
        message:
          'La fiche n’a aucune dotation passée : elle disparaît du registre. La suppression est inscrite dans l’historique.',
        confirmLabel: 'Supprimer',
        danger: true,
      })
      .subscribe((ok) => {
        if (!ok) return;
        this.occupe.set(true);
        this.api.supprimerImmobilisation(f.id).subscribe({
          next: () => {
            this.notify.success(`${f.code} supprimée`);
            void this.router.navigate(['/comptabilite/immobilisations']);
          },
          error: (error: unknown) => {
            this.occupe.set(false);
            this.notify.error(error, 'Suppression impossible');
          },
        });
      });
  }

  private charger(): void {
    const id = this.route.snapshot.paramMap.get('id');
    if (!id) return;
    this.api.immobilisation(id).subscribe({
      next: (f) => {
        this.fiche.set(f);
        this.loading.set(false);
      },
      error: (error: unknown) => {
        this.loading.set(false);
        this.notify.error(error, 'Fiche introuvable');
      },
    });
  }
}
