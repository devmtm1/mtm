import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { LucideDownload, LucidePlus, LucideTriangleAlert, LucideWarehouse } from '@lucide/angular';
import {
  ComptabiliteApiService,
  type ListeImmobilisations,
  type PrevisionDotations,
} from '../../core/services/api/comptabilite-api.service';
import { SessionService } from '../../core/services/session.service';
import { NotificationService } from '../../shared/services/notification.service';
import { downloadBlob } from '../../shared/utils/download';
import { montantEtat } from './etats.regles';
import { STATUTS_IMMOBILISATION, dureeEnLettres } from './immobilisations.regles';
import { finDeMois, moisPrecedent } from './rapprochement-bancaire.regles';

/**
 * Le registre des immobilisations : valeur d'origine, amortissements passés et valeur nette de chaque fiche à une date,
 * et le passage des dotations du mois (une pièce d'opérations diverses pour toutes les fiches).
 */
@Component({
  selector: 'app-immobilisations',
  standalone: true,
  imports: [
    DatePipe,
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatSelectModule,
    LucideDownload,
    LucidePlus,
    LucideTriangleAlert,
    LucideWarehouse,
  ],
  templateUrl: './immobilisations.html',
  styleUrls: ['./comptabilite.scss', './etats-comptables.scss', './immobilisations.scss'],
})
export class ImmobilisationsPage implements OnInit {
  private readonly api = inject(ComptabiliteApiService);
  private readonly notify = inject(NotificationService);
  private readonly session = inject(SessionService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  protected readonly peutCreer = this.session.hasPermission('comptabilite:creer');
  protected readonly peutValider = this.session.hasPermission('comptabilite:valider');
  protected readonly peutExporter = this.session.hasPermission('comptabilite:exporter');
  protected readonly montant = montantEtat;
  protected readonly duree = dureeEnLettres;
  protected readonly statuts = STATUTS_IMMOBILISATION;

  protected readonly loading = signal(true);
  protected readonly lecture = signal(false);
  protected readonly occupe = signal(false);
  protected readonly liste = signal<ListeImmobilisations | null>(null);
  protected readonly au = signal(finDeMois(moisPrecedent()));
  protected readonly avecSorties = signal(false);

  /** Le passage des dotations. */
  protected readonly moisDotations = signal(moisPrecedent());
  protected readonly journalId = signal<string | null>(null);
  protected readonly prevision = signal<PrevisionDotations | null>(null);

  protected readonly visibles = computed(() => {
    const l = this.liste()?.immobilisations ?? [];
    return this.avecSorties() ? l : l.filter((i) => i.statut === 'en_service');
  });
  protected readonly sorties = computed(
    () => this.liste()?.immobilisations.filter((i) => i.statut !== 'en_service').length ?? 0,
  );
  protected readonly enRetard = computed(
    () => this.liste()?.immobilisations.filter((i) => i.moisEnRetard > 0).length ?? 0,
  );

  ngOnInit(): void {
    const q = this.route.snapshot.queryParamMap;
    const au = q.get('au');
    if (au && /^\d{4}-\d{2}-\d{2}$/.test(au)) this.au.set(au);
    this.charger();
    this.chargerPrevision();
  }

  protected changerDate(evenement: Event): void {
    const valeur = (evenement.target as HTMLInputElement).value;
    if (!valeur) return;
    this.au.set(valeur);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { au: valeur },
      replaceUrl: true,
    });
    this.charger();
  }

  protected changerMoisDotations(evenement: Event): void {
    const valeur = (evenement.target as HTMLInputElement).value;
    if (!valeur) return;
    this.moisDotations.set(valeur);
    this.chargerPrevision();
  }

  protected basculerSorties(): void {
    this.avecSorties.update((v) => !v);
  }

  protected passerDotations(): void {
    const journalId = this.journalId();
    const p = this.prevision();
    if (!journalId || !p || p.lignes.length === 0 || p.bloquees > 0) return;
    this.occupe.set(true);
    this.api.passerDotations(p.jusqua, journalId).subscribe({
      next: (r) => {
        this.occupe.set(false);
        this.notify.success(
          `Dotations passées (pièce ${r.numero}) : ${montantEtat(r.total, false)} F sur ${r.fiches} fiche${r.fiches > 1 ? 's' : ''}`,
        );
        this.charger();
        this.chargerPrevision();
      },
      error: (error: unknown) => {
        this.occupe.set(false);
        this.notify.error(error, 'Dotations impossibles');
      },
    });
  }

  protected telechargerEtat(): void {
    const au = this.au();
    this.api.pdfEtatImmobilisations(au).subscribe({
      next: (blob) => downloadBlob(blob, `immobilisations-${au}.pdf`),
      error: (error: unknown) => this.notify.error(error, 'PDF impossible'),
    });
  }

  private charger(): void {
    this.lecture.set(true);
    this.api.immobilisations(this.au()).subscribe({
      next: (l) => {
        this.loading.set(false);
        this.lecture.set(false);
        this.liste.set(l);
        if (!this.journalId()) this.journalId.set(l.journaux[0]?.id ?? null);
      },
      error: (error: unknown) => {
        this.loading.set(false);
        this.lecture.set(false);
        this.notify.error(error, 'Impossible de charger les immobilisations');
      },
    });
  }

  private chargerPrevision(): void {
    this.api.previsionDotations(this.moisDotations()).subscribe({
      next: (p) => this.prevision.set(p),
      error: (error: unknown) => this.notify.error(error, 'Impossible de préparer les dotations'),
    });
  }
}
