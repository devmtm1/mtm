import { DecimalPipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { RouterLink } from '@angular/router';
import { LucideFileSpreadsheet, LucideHistory, LucideTriangleAlert } from '@lucide/angular';
import type { AvecModifications } from '../../core/guards/modifications-non-enregistrees.guard';
import {
  ComptabiliteApiService,
  type EtatMoisReprise,
  type EtatReprise,
  type MoisReprise,
  type RapportBalance,
} from '../../core/services/api/comptabilite-api.service';
import { SessionService } from '../../core/services/session.service';
import { NotificationService } from '../../shared/services/notification.service';

/** Au-delà, l'aperçu se limite aux premières lignes : les totaux restent ceux de toute la balance. */
const LIGNES_APERCU = 200;

const ETATS: Record<EtatMoisReprise, { libelle: string; classe: string }> = {
  a_reprendre: { libelle: 'À reprendre', classe: 'status-pill--warning' },
  a_controler: { libelle: 'À contrôler', classe: 'status-pill--info' },
  complet: { libelle: 'Complet', classe: 'status-pill--success' },
};

/** Le mois en cours, « 2026-12 » : la date de bascule proposée par défaut. */
function moisCourant(): string {
  return new Date().toISOString().slice(0, 7);
}

/** Le premier mois qui n'est pas complet : c'est lui qu'on reprend, dans l'ordre. */
export function moisAReprendre(mois: readonly MoisReprise[]): string | null {
  return mois.find((m) => m.etat !== 'complet')?.mois ?? null;
}

/**
 * La reprise à la date de bascule. D'abord les soldes d'ouverture : la balance exportée de Sage, lue et contrôlée (aperçu
 * sans rien écrire), puis chargée en une pièce du journal des à-nouveaux que la comptable valide. Ensuite chaque mois
 * depuis la bascule, dans l'ordre : les opérations de l'ERP qui n'ont pas encore d'écriture sont proposées, et le mois
 * est complet quand tout est validé.
 */
@Component({
  selector: 'app-reprise',
  standalone: true,
  imports: [
    DecimalPipe,
    RouterLink,
    MatButtonModule,
    LucideFileSpreadsheet,
    LucideHistory,
    LucideTriangleAlert,
  ],
  templateUrl: './reprise.html',
  styleUrls: ['./comptabilite.scss', './reprise.scss'],
})
export class ReprisePage implements OnInit, AvecModifications {
  private readonly api = inject(ComptabiliteApiService);
  private readonly notify = inject(NotificationService);
  private readonly session = inject(SessionService);

  protected readonly peutAdministrer = this.session.hasPermission('comptabilite:administrer');
  protected readonly lignesApercu = LIGNES_APERCU;
  protected readonly etats = ETATS;

  protected readonly loading = signal(true);
  protected readonly etat = signal<EtatReprise | null>(null);

  protected readonly mois = signal(moisCourant());
  protected readonly fichier = signal<File | null>(null);
  protected readonly apercu = signal<RapportBalance | null>(null);
  protected readonly lecture = signal(false);
  protected readonly chargement = signal(false);
  protected readonly survol = signal(false);
  /** Le mois en cours de reprise, le temps de l'appel. */
  protected readonly reprise = signal<string | null>(null);

  /** La balance se charge tant que les soldes d'ouverture ne sont pas validés. */
  protected readonly peutCharger = computed(
    () => this.peutAdministrer && this.etat()?.piece?.statut !== 'validee',
  );
  protected readonly prochainMois = computed(() => moisAReprendre(this.etat()?.mois ?? []));

  ngOnInit(): void {
    this.charger();
  }

  aDesModifications(): boolean {
    return this.fichier() !== null;
  }

  protected choisir(evenement: Event): void {
    this.prendre((evenement.target as HTMLInputElement).files?.[0] ?? null);
  }

  /** Vide le champ à l'ouverture du choix : le même fichier, corrigé puis choisi de nouveau, relance l'aperçu. */
  protected vider(evenement: Event): void {
    (evenement.target as HTMLInputElement).value = '';
  }

  protected survoler(evenement: DragEvent, actif: boolean): void {
    evenement.preventDefault();
    if (!this.occupe()) this.survol.set(actif);
  }

  protected deposer(evenement: DragEvent): void {
    evenement.preventDefault();
    this.survol.set(false);
    if (this.occupe()) return;
    this.prendre(evenement.dataTransfer?.files?.[0] ?? null);
  }

  protected changerMois(evenement: Event): void {
    this.mois.set((evenement.target as HTMLInputElement).value);
    if (this.fichier()) this.lire();
  }

  protected occupe(): boolean {
    return this.lecture() || this.chargement();
  }

  /** Charge la balance lue : elle devient la pièce des soldes d'ouverture, au brouillard. */
  protected chargerBalance(): void {
    const fichier = this.fichier();
    if (!fichier || !this.mois()) return;
    this.chargement.set(true);
    this.api.chargerBalance(fichier, { date: `${this.mois()}-01`, appliquer: true }).subscribe({
      next: (rapport) => {
        this.chargement.set(false);
        this.fichier.set(null);
        this.apercu.set(null);
        this.notify.success(
          rapport.remplacee
            ? 'Soldes d’ouverture rechargés : la pièce précédente est remplacée'
            : 'Soldes d’ouverture chargés : contrôlez puis validez la pièce',
        );
        this.charger();
      },
      error: (error: unknown) => {
        this.chargement.set(false);
        this.notify.error(error, 'Chargement impossible');
      },
    });
  }

  protected reprendre(mois: MoisReprise): void {
    this.reprise.set(mois.mois);
    this.api.reprendreMois(mois.mois).subscribe({
      next: (r) => {
        this.reprise.set(null);
        const proposees = `${r.comptabilises} pièce${r.comptabilises > 1 ? 's' : ''} proposée${r.comptabilises > 1 ? 's' : ''}`;
        if (r.echecs > 0) {
          this.notify.info(
            `${r.libelle} : ${proposees}, ${r.echecs} opération${r.echecs > 1 ? 's' : ''} en erreur (voir « À comptabiliser »)`,
          );
        } else {
          this.notify.success(`${r.libelle} : ${proposees}`);
        }
        this.charger();
      },
      error: (error: unknown) => {
        this.reprise.set(null);
        this.notify.error(error, 'Reprise du mois impossible');
      },
    });
  }

  private prendre(fichier: File | null): void {
    this.fichier.set(fichier);
    this.apercu.set(null);
    if (fichier) this.lire();
  }

  /** L'aperçu : la balance lue et contrôlée, sans rien écrire. */
  private lire(): void {
    const fichier = this.fichier();
    if (!fichier || !this.mois()) return;
    this.lecture.set(true);
    this.api.chargerBalance(fichier, { date: `${this.mois()}-01`, appliquer: false }).subscribe({
      next: (rapport) => {
        this.lecture.set(false);
        this.apercu.set(rapport);
      },
      error: (error: unknown) => {
        this.lecture.set(false);
        this.notify.error(error, 'Lecture du fichier impossible');
      },
    });
  }

  private charger(): void {
    if (!this.chargementInitialFait) this.loading.set(true);
    this.api.etatReprise().subscribe({
      next: (etat) => {
        this.etat.set(etat);
        if (etat.bascule) this.mois.set(etat.bascule.slice(0, 7));
        this.finChargement();
      },
      error: (error: unknown) => {
        this.finChargement();
        this.notify.error(error, 'Impossible de charger la reprise');
      },
    });
  }

  /** Le squelette ne s'affiche qu'au premier chargement : ensuite l'écran se met à jour en place. */
  private chargementInitialFait = false;

  private finChargement(): void {
    this.loading.set(false);
    this.chargementInitialFait = true;
  }
}
