import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  LucideArrowLeftRight,
  LucideCircleAlert,
  LucideCircleCheck,
  LucideCircleX,
  LucideDownload,
  LucideSettings,
  LucideUpload,
} from '@lucide/angular';
import { ExerciceCourantService } from '../../core/services/exercice-courant.service';
import {
  ComptabiliteApiService,
  type ComparaisonSage,
  type ExerciceResume,
  type ExportSageResume,
  type TableauSage,
} from '../../core/services/api/comptabilite-api.service';
import { SessionService } from '../../core/services/session.service';
import { ConfirmService } from '../../shared/dialogs/confirm-dialog';
import { NotificationService } from '../../shared/services/notification.service';
import { downloadBlob } from '../../shared/utils/download';
import { montantEtat } from './etats.regles';

type Vue = 'exporter' | 'comparer';

const VUES: { cle: Vue; libelle: string }[] = [
  { cle: 'exporter', libelle: 'Exporter vers Sage' },
  { cle: 'comparer', libelle: 'Comparer avec Sage' },
];

const MOIS = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
];

/** Les mois concordants d'affilée qu'il faut avant d'arrêter Sage : un trimestre. */
export const MOIS_CONCORDANTS_REQUIS = 3;

/** Le jour qui suit (AAAA-MM-JJ). */
function lendemain(jour: string): string {
  const d = new Date(`${jour}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/** Le dernier jour du mois d'une date (AAAA-MM-JJ). */
function finDuMois(jour: string): string {
  const [a, m] = jour.split('-').map(Number);
  return new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
}

/**
 * Deux exports se recouvrent-ils ? Mêmes jours, et au moins un journal en commun (un export sans journal choisi les
 * prend tous).
 */
export function recouvre(
  a: { du: string; au: string; journaux: string[] | null },
  b: { du: string; au: string; journaux: string[] | null },
): boolean {
  if (!(a.du <= b.au && b.du <= a.au)) return false;
  if (!a.journaux?.length || !b.journaux?.length) return true;
  return a.journaux.some((j) => b.journaux!.includes(j));
}

/**
 * Les échanges avec Sage 100 pendant la marche en parallèle : sortir les écritures validées d'une période pour les
 * importer dans Sage, sortir la balance, et comparer chaque fin de mois la balance de Sage avec celle de l'ERP.
 */
@Component({
  selector: 'app-echanges-sage',
  standalone: true,
  imports: [
    DatePipe,
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    LucideArrowLeftRight,
    LucideCircleAlert,
    LucideCircleCheck,
    LucideCircleX,
    LucideDownload,
    LucideSettings,
    LucideUpload,
  ],
  templateUrl: './echanges-sage.html',
  styleUrls: ['./comptabilite.scss', './etats-comptables.scss', './echanges-sage.scss'],
})
export class EchangesSagePage implements OnInit {
  private readonly api = inject(ComptabiliteApiService);
  private readonly notify = inject(NotificationService);
  private readonly confirmer = inject(ConfirmService);
  private readonly session = inject(SessionService);
  private readonly route = inject(ActivatedRoute);
  private readonly exerciceCourant = inject(ExerciceCourantService);
  private readonly router = inject(Router);

  protected readonly vues = VUES;
  protected readonly requis = MOIS_CONCORDANTS_REQUIS;
  protected readonly peutExporter = this.session.hasPermission('comptabilite:exporter');
  protected readonly peutComparer = this.session.hasPermission('comptabilite:administrer');
  protected readonly f = (v: number) => montantEtat(v, false);

  protected readonly vue = signal<Vue>('exporter');
  protected readonly loading = signal(true);
  protected readonly lecture = signal(false);
  protected readonly occupe = signal(false);
  protected readonly exercices = signal<ExerciceResume[]>([]);
  protected readonly exerciceId = signal<string | null>(null);
  protected readonly donnees = signal<TableauSage | null>(null);

  protected readonly du = signal('');
  protected readonly au = signal('');
  protected readonly journaux = signal<string[]>([]);
  protected readonly aNouveaux = signal(false);

  protected readonly comparaison = signal<ComparaisonSage | null>(null);

  /** Les exports déjà faits qui recouvrent la période choisie : les importer à nouveau compterait deux fois. */
  protected readonly dejaExportes = computed<ExportSageResume[]>(() => {
    const d = this.donnees();
    if (!d || !this.du() || !this.au()) return [];
    const choix = { du: this.du(), au: this.au(), journaux: this.journaux() };
    return d.exports.filter((e) => recouvre(choix, e));
  });

  protected readonly libelleSeparateur = computed(() => {
    const s = this.donnees()?.format.separateur;
    return s === 'tab' ? 'tabulation' : `« ${s} »`;
  });

  ngOnInit(): void {
    const q = this.route.snapshot.queryParamMap;
    const vue = q.get('vue');
    if (VUES.some((v) => v.cle === vue)) this.vue.set(vue as Vue);
    this.api.exercices().subscribe({
      next: (exercices) => {
        this.exercices.set(exercices);
        if (exercices.length === 0) {
          this.loading.set(false);
          return;
        }
        const jour = new Date().toISOString().slice(0, 10);
        const choisi =
          exercices.find((e) => e.id === (q.get('exercice') ?? this.exerciceCourant.id())) ??
          exercices.find((e) => e.debut <= jour && jour <= e.fin) ??
          [...exercices].sort((a, b) => b.fin.localeCompare(a.fin))[0];
        this.exerciceId.set(choisi.id);
        this.charger(true);
      },
      error: (error: unknown) => {
        this.loading.set(false);
        this.notify.error(error, 'Chargement impossible');
      },
    });
  }

  protected libelleMois(m: string): string {
    const [a, mm] = m.split('-');
    const nom = MOIS[Number(mm) - 1];
    return `${nom.charAt(0).toUpperCase()}${nom.slice(1)} ${a}`;
  }

  protected choisirVue(vue: Vue): void {
    this.vue.set(vue);
    this.memoriser();
  }


  protected basculerJournal(code: string, coche: boolean): void {
    this.journaux.update((liste) => (coche ? [...liste, code] : liste.filter((j) => j !== code)));
  }

  protected exporterEcritures(): void {
    const d = this.donnees();
    if (!d || !this.du() || !this.au()) return;
    const deja = this.dejaExportes();
    if (deja.length === 0) {
      this.telechargerEcritures(d);
      return;
    }
    this.confirmer
      .ask({
        title: 'Cette période a déjà été exportée',
        message: `Elle recouvre ${deja.length} export${deja.length > 1 ? 's' : ''} déjà fait${
          deja.length > 1 ? 's' : ''
        }. Si ces écritures sont déjà dans Sage, les importer à nouveau les compterait deux fois.`,
        confirmLabel: 'Exporter quand même',
      })
      .subscribe((oui) => {
        if (oui) this.telechargerEcritures(d);
      });
  }

  protected exporterBalance(): void {
    const d = this.donnees();
    if (!d || !this.au()) return;
    this.occupe.set(true);
    this.api.exporterBalanceSage(d.exercice.id, this.au()).subscribe({
      next: (blob) => {
        this.occupe.set(false);
        downloadBlob(blob, `balance-sage-${d.exercice.code}-${this.au()}.txt`);
      },
      error: (error: unknown) => {
        this.occupe.set(false);
        this.notify.error(error, 'Export impossible');
      },
    });
  }

  protected comparer(mois: string, event: Event): void {
    const input = event.target as HTMLInputElement;
    const fichier = input.files?.[0];
    input.value = '';
    const d = this.donnees();
    if (!fichier || !d) return;
    this.occupe.set(true);
    this.api.comparerBalanceSage(d.exercice.id, mois, fichier).subscribe({
      next: (c) => {
        this.occupe.set(false);
        this.comparaison.set(c);
        if (c.concordante)
          this.notify.success(`${this.libelleMois(mois)} : les balances concordent.`);
        this.charger(false);
      },
      error: (error: unknown) => {
        this.occupe.set(false);
        this.notify.error(error, 'Comparaison impossible');
      },
    });
  }

  protected voir(id: string): void {
    this.lecture.set(true);
    this.api.comparaisonSage(id).subscribe({
      next: (c) => {
        this.lecture.set(false);
        this.comparaison.set(c);
      },
      error: (error: unknown) => {
        this.lecture.set(false);
        this.notify.error(error, 'Chargement impossible');
      },
    });
  }

  private telechargerEcritures(d: TableauSage): void {
    this.occupe.set(true);
    this.api
      .exporterEcrituresSage({
        exerciceId: d.exercice.id,
        du: this.du(),
        au: this.au(),
        journaux: this.journaux(),
        aNouveaux: this.aNouveaux(),
      })
      .subscribe({
        next: (blob) => {
          this.occupe.set(false);
          downloadBlob(blob, `ecritures-sage-${d.exercice.code}-${this.du()}-${this.au()}.txt`);
          this.charger(false);
        },
        error: (error: unknown) => {
          this.occupe.set(false);
          // La réponse d'erreur arrive en Blob : on la relit pour en montrer le message.
          const corps = (error as { error?: unknown }).error;
          if (corps instanceof Blob) {
            void corps.text().then((texte) => {
              let message = 'Export impossible';
              try {
                message = (JSON.parse(texte) as { message?: string }).message ?? message;
              } catch {
                /* le texte n'est pas du JSON */
              }
              this.notify.error(null, message);
            });
          } else this.notify.error(error, 'Export impossible');
        },
      });
  }

  private memoriser(): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { exercice: this.exerciceId(), vue: this.vue() },
      replaceUrl: true,
    });
  }

  /** Recharge le tableau ; la première fois, propose la période qui suit le dernier export. */
  private charger(proposerPeriode: boolean): void {
    this.memoriser();
    this.lecture.set(true);
    this.api.tableauSage(this.exerciceId()).subscribe({
      next: (d) => {
        this.donnees.set(d);
        if (proposerPeriode) {
          const dernier = d.exports.reduce<string | null>(
            (max, e) => (!max || e.au > max ? e.au : max),
            null,
          );
          // Après un export : le mois qui suit. Sans export : du début de l'exercice à la fin du mois dernier.
          const du = dernier && dernier < d.exercice.fin ? lendemain(dernier) : d.exercice.debut;
          const moisDernier = new Date();
          moisDernier.setUTCDate(0);
          const finMoisDernier = moisDernier.toISOString().slice(0, 10);
          let fin = finDuMois(du);
          if (!dernier && finMoisDernier > fin) fin = finMoisDernier;
          this.du.set(du);
          this.au.set(fin > d.exercice.fin ? d.exercice.fin : fin);
          this.journaux.set([]);
        }
        this.loading.set(false);
        this.lecture.set(false);
      },
      error: (error: unknown) => {
        this.loading.set(false);
        this.lecture.set(false);
        this.notify.error(error, 'Chargement impossible');
      },
    });
  }
}
