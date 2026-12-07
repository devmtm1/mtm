import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  LucideArchive,
  LucideCircleAlert,
  LucideCircleCheck,
  LucideCircleX,
  LucideFileSpreadsheet,
  LucideLandmark,
  LucideShieldCheck,
} from '@lucide/angular';
import { ExerciceCourantService } from '../../core/services/exercice-courant.service';
import {
  ComptabiliteApiService,
  type EtatsFinanciers,
  type ExerciceResume,
} from '../../core/services/api/comptabilite-api.service';
import { SessionService } from '../../core/services/session.service';
import { ConfirmService } from '../../shared/dialogs/confirm-dialog';
import { NotificationService } from '../../shared/services/notification.service';
import { downloadBlob } from '../../shared/utils/download';
import { montantEtat } from './etats.regles';

type Vue = 'bilan' | 'resultat' | 'flux' | 'notes';

const VUES: { cle: Vue; libelle: string }[] = [
  { cle: 'bilan', libelle: 'Bilan' },
  { cle: 'resultat', libelle: 'Compte de résultat' },
  { cle: 'flux', libelle: 'Flux de trésorerie' },
  { cle: 'notes', libelle: 'Notes annexes' },
];

/**
 * Les états financiers du SYSCOHADA révisé : le bilan (actif brut, amortissements, net ; passif), le compte de
 * résultat en cascade (marge commerciale… résultat net), le tableau des flux de trésorerie et les notes chiffrées,
 * avec la colonne de l'exercice précédent. Trois contrôles disent si tout tient ; les états d'un exercice clôturé
 * s'archivent, figés avec leur empreinte. Tout part en Excel pour le cabinet.
 */
@Component({
  selector: 'app-etats-financiers',
  standalone: true,
  imports: [
    DatePipe,
    NgTemplateOutlet,
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    LucideArchive,
    LucideCircleAlert,
    LucideCircleCheck,
    LucideCircleX,
    LucideFileSpreadsheet,
    LucideLandmark,
    LucideShieldCheck,
  ],
  templateUrl: './etats-financiers.html',
  styleUrls: ['./comptabilite.scss', './etats-comptables.scss', './etats-financiers.scss'],
})
export class EtatsFinanciersPage implements OnInit {
  private readonly api = inject(ComptabiliteApiService);
  private readonly notify = inject(NotificationService);
  private readonly session = inject(SessionService);
  private readonly confirmer = inject(ConfirmService);
  private readonly route = inject(ActivatedRoute);
  private readonly exerciceCourant = inject(ExerciceCourantService);
  private readonly router = inject(Router);

  protected readonly vues = VUES;
  protected readonly peutExporter = this.session.hasPermission('comptabilite:exporter');
  protected readonly peutArchiver = this.session.hasPermission('comptabilite:administrer');
  protected readonly montant = (v: number | null) => (v === null ? '' : montantEtat(v));
  protected readonly total = (v: number | null) => (v === null ? '' : montantEtat(v, false));

  protected readonly vue = signal<Vue>('bilan');
  protected readonly loading = signal(true);
  protected readonly lecture = signal(false);
  protected readonly occupe = signal(false);
  protected readonly exercices = signal<ExerciceResume[]>([]);
  protected readonly exerciceId = signal<string | null>(null);
  protected readonly au = signal('');
  protected readonly etats = signal<EtatsFinanciers | null>(null);
  protected readonly erreur = signal<string | null>(null);

  protected readonly exercice = computed(
    () => this.exercices().find((e) => e.id === this.exerciceId()) ?? null,
  );
  /** Les trois contrôles, au vert ou au rouge. */
  protected readonly controles = computed(() => {
    const e = this.etats();
    if (!e) return [];
    const c = e.controles;
    return [
      {
        juste: c.equilibre.juste,
        texte: c.equilibre.juste
          ? `Total actif = total passif : ${montantEtat(c.equilibre.actif, false)} F`
          : `Actif ${montantEtat(c.equilibre.actif, false)} F ≠ passif ${montantEtat(c.equilibre.passif, false)} F`,
      },
      {
        juste: c.resultat.juste,
        texte: c.resultat.juste
          ? `Résultat du compte de résultat = résultat du bilan : ${montantEtat(c.resultat.compteDeResultat, false)} F`
          : `Résultat : ${montantEtat(c.resultat.compteDeResultat, false)} F au compte de résultat, ${montantEtat(c.resultat.comptes, false)} F dans les comptes`,
      },
      {
        juste: c.tresorerie.juste,
        texte: c.tresorerie.juste
          ? `Trésorerie de fin du tableau des flux = trésorerie du bilan : ${montantEtat(c.tresorerie.bilan, false)} F`
          : `${montantEtat(c.tresorerie.nonVentile, false)} F de flux restent à analyser (ligne FZ)`,
      },
    ];
  });

  ngOnInit(): void {
    const q = this.route.snapshot.queryParamMap;
    const vue = q.get('vue');
    if (VUES.some((v) => v.cle === vue)) this.vue.set(vue as Vue);
    this.au.set(q.get('au') ?? '');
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
        this.charger();
      },
      error: (error: unknown) => {
        this.loading.set(false);
        this.notify.error(error, 'Chargement impossible');
      },
    });
  }

  protected choisirVue(vue: Vue): void {
    this.vue.set(vue);
    this.memoriser();
  }


  protected changerDate(au: string): void {
    this.au.set(au);
    this.charger();
  }

  protected exporter(): void {
    const e = this.etats();
    if (!e) return;
    this.occupe.set(true);
    this.api.exporterEtatsFinanciers(e.periode.exercice.id, this.au() || null).subscribe({
      next: (blob) => {
        this.occupe.set(false);
        downloadBlob(blob, `etats-financiers-${e.periode.exercice.code}-${e.periode.au}.xlsx`);
      },
      error: (error: unknown) => {
        this.occupe.set(false);
        this.notify.error(error, 'Export impossible');
      },
    });
  }

  protected archiver(): void {
    const e = this.etats();
    if (!e || !e.definitif || e.archive) return;
    this.confirmer
      .ask({
        title: `Archiver les états ${e.periode.exercice.code}`,
        message:
          'Les états définitifs sont figés tels qu’ils sont, avec leur empreinte : ils seront relus à l’identique, et toute retouche en base se verra. L’archivage ne se défait pas.',
        confirmLabel: 'Archiver',
      })
      .subscribe((ok) => {
        if (!ok) return;
        this.occupe.set(true);
        this.api.archiverEtatsFinanciers(e.periode.exercice.id).subscribe({
          next: (archives) => {
            this.occupe.set(false);
            this.etats.set(archives);
            this.notify.success(`États ${e.periode.exercice.code} archivés`);
          },
          error: (error: unknown) => {
            this.occupe.set(false);
            this.notify.error(error, 'Archivage impossible');
          },
        });
      });
  }

  private memoriser(): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { exercice: this.exerciceId(), au: this.au() || null, vue: this.vue() },
      replaceUrl: true,
    });
  }

  private charger(): void {
    const id = this.exerciceId();
    if (!id) return;
    this.memoriser();
    this.lecture.set(true);
    this.api.etatsFinanciers(id, this.au() || null).subscribe({
      next: (e) => {
        this.etats.set(e);
        this.erreur.set(null);
        this.loading.set(false);
        this.lecture.set(false);
      },
      error: (error: unknown) => {
        this.loading.set(false);
        this.lecture.set(false);
        const message = (error as { error?: { message?: string } }).error?.message;
        if (message) this.erreur.set(message);
        else this.notify.error(error, 'Chargement impossible');
      },
    });
  }
}
