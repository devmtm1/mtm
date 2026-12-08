import { LucideReceipt, LucideScale, LucideTrendingUp, LucideWallet } from '@lucide/angular';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgxEchartsDirective } from 'ngx-echarts';
import {
  PilotageApiService,
  type TableauDirection,
} from '../../core/services/api/pilotage-api.service';
import {
  donutChart,
  donutLibelles,
  monthlyBarChart,
  revenuDepensesChart,
} from '../../shared/charts/mtm-charts';
import { NotificationService } from '../../shared/services/notification.service';
import {
  fcfa,
  presets,
  repartitionRevenu,
  comparaisonCourte,
  tendanceDe,
  variationDite,
  type PeriodePreset,
} from '../finances/finances-utils';
import { SessionService } from '../../core/services/session.service';
import { nombreFr } from '../../core/utils/format';

/**
 * Tableau de bord direction (maquette B) : chiffre d'affaires et revenu, ventes,
 * locations, démarches, chantiers, performances, alertes et tendances sur douze
 * mois — chaque chiffre comparé à la période précédente de même durée.
 */
@Component({
  selector: 'app-vue-direction',
  standalone: true,
  imports: [
    LucideReceipt,
    LucideScale,
    LucideTrendingUp,
    LucideWallet,
    RouterLink,
    NgxEchartsDirective,
  ],
  templateUrl: './vue-direction.html',
  styleUrl: './vue-pilotage.scss',
})
export class VueDirection implements OnInit {
  private readonly api = inject(PilotageApiService);
  private readonly notify = inject(NotificationService);
  /** Le lien vers le tableau de bord comptable ne s'affiche qu'à qui peut l'ouvrir. */
  protected readonly voitComptabilite = inject(SessionService).hasPermission('comptabilite:consulter');

  protected readonly periodes = presets();
  protected readonly choix = signal<PeriodePreset>(this.periodes[0]);
  protected readonly loading = signal(true);
  protected readonly donnees = signal<TableauDirection | null>(null);

  protected readonly graphiqueFinances = computed(() => {
    const serie = this.donnees()?.tendances.finances ?? [];
    return serie.some((p) => p.revenu > 0 || p.depenses > 0) ? revenuDepensesChart(serie) : null;
  });

  protected readonly graphiqueVentes = computed(() => {
    const serie = this.donnees()?.tendances.ventes ?? [];
    return serie.some((p) => p.valeur > 0)
      ? monthlyBarChart(serie, { unit: 'count', color: '#5EA8C7' })
      : null;
  });

  protected readonly graphiqueRepartition = computed(() => {
    const parts = repartitionRevenu(this.donnees()?.finances.parActivite ?? []);
    return parts.length > 0 ? donutLibelles(parts) : null;
  });

  protected readonly graphiquePipeline = computed(() => {
    const pipeline = this.donnees()?.ventes.pipeline ?? {};
    return Object.values(pipeline).some((n) => n > 0) ? donutChart(pipeline, { centre: 'prospects' }) : null;
  });

  /** Alertes à afficher : celles qui demandent une action d'abord, les nombres nuls restent visibles, en gris, pour rassurer. */
  protected readonly alertes = computed(() => {
    const a = this.donnees()?.alertes;
    if (!a) return [];
    const liste = [
      {
        titre: 'Dossiers bloqués',
        n: a.dossiersBloques,
        lien: ['/dashboard'],
        aide: 'Voir la vue Équipe',
      },
      {
        titre: 'Mandats à échéance (30 jours)',
        n: a.mandatsExpirant30Jours,
        lien: ['/mandats'],
        aide: 'À renouveler ou clore',
      },
      {
        titre: 'Impayés de loyer prolongés',
        n: a.impayesProlonges,
        lien: ['/locatif/relances'],
        aide: 'Plus de 30 jours de retard',
      },
      {
        titre: 'Chantiers en alerte',
        n: a.chantiersEnAlerte,
        lien: ['/construction/chantiers'],
        aide: 'En retard ou hors budget',
      },
      {
        titre: 'Commissions à valider',
        n: a.commissionsAValider,
        lien: ['/ventes'],
        aide: 'Estimées, en attente',
      },
      {
        titre: 'Saisies financières à valider',
        n: a.operationsAValider,
        lien: ['/finances/operations'],
        aide: 'Ne comptent pas encore',
      },
    ];
    // Tri stable : à nombre égal l'ordre d'origine est conservé.
    return liste.sort((x, y) => Number(y.n > 0) - Number(x.n > 0));
  });

  ngOnInit(): void {
    this.charger();
  }

  protected choisir(periode: PeriodePreset): void {
    this.choix.set(periode);
    this.charger();
  }

  /** Ce qui demande une action : les points à zéro passent derrière, en gris. */
  protected readonly nbAlertes = computed(() => this.alertes().filter((a) => a.n > 0).length);

  protected fcfa = fcfa;
  /** AAAA-MM-JJ → JJ/MM/AAAA */
  protected jour = (iso: string) => iso.split('-').reverse().join('/');
  protected variation = variationDite;

  /** Une période précédente vide n'est ni une hausse ni une baisse : on le dit court, sans couleur. */
  protected comparaison = comparaisonCourte;
  protected tendance = tendanceDe;

  protected pct(valeur: number | null): string {
    return valeur === null
      ? '—'
      : `${nombreFr(valeur, { maximumFractionDigits: 1 })} %`;
  }

  protected barre(taux: number | null): number {
    return Math.max(0, Math.min(100, taux ?? 0));
  }

  private charger(): void {
    if (!this.chargementInitialFait) this.loading.set(true);
    const { du, au } = this.choix();
    this.api.direction(du, au).subscribe({
      next: (donnees) => {
        this.donnees.set(donnees);
        this.finChargement();
      },
      error: (error: unknown) => {
        this.finChargement();
        this.notify.error(error, 'Impossible de charger le tableau de bord de la direction');
      },
    });
  }

  /** Le squelette ne s'affiche qu'au premier chargement : ensuite l'écran se met à jour en place, sans clignoter ni remonter. */
  private chargementInitialFait = false;

  private finChargement(): void {
    this.loading.set(false);
    this.chargementInitialFait = true;
  }
}
