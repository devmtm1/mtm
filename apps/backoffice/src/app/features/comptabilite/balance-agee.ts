import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { LucideBellRing, LucideFileText, LucideHourglass, LucideLink } from '@lucide/angular';
import {
  ComptabiliteApiService,
  type BalanceAgee,
  type LigneBalanceAgee,
  type TypeTiers,
} from '../../core/services/api/comptabilite-api.service';
import { SessionService } from '../../core/services/session.service';
import { NotificationService } from '../../shared/services/notification.service';
import { downloadBlob } from '../../shared/utils/download';
import { montantEtat, soldeEtat } from './etats.regles';
import { LIBELLES_TYPE_TIERS } from './lettrage.regles';

const TYPES = Object.entries(LIBELLES_TYPE_TIERS) as [TypeTiers, string][];

function aujourdhui(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * La balance âgée des tiers : ce que chacun doit (ou ce qui lui est dû) à une date, rangé par ancienneté. Les lignes
 * lettrées sont soldées ; le reste est imputé du plus ancien au plus récent. Pour un locataire, les relances de la
 * gestion locative sont rappelées ; pour un propriétaire, son compte rendu de gestion se télécharge.
 */
@Component({
  selector: 'app-balance-agee',
  standalone: true,
  imports: [
    DatePipe,
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    LucideBellRing,
    LucideFileText,
    LucideHourglass,
    LucideLink,
  ],
  templateUrl: './balance-agee.html',
  styleUrls: ['./comptabilite.scss', './etats-comptables.scss', './balance-agee.scss'],
})
export class BalanceAgeePage implements OnInit {
  private readonly api = inject(ComptabiliteApiService);
  private readonly notify = inject(NotificationService);
  private readonly session = inject(SessionService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  protected readonly peutExporter = this.session.hasPermission('comptabilite:exporter');
  protected readonly types = TYPES;
  protected readonly montant = montantEtat;
  protected readonly solde = soldeEtat;

  protected readonly loading = signal(true);
  protected readonly lecture = signal(false);
  protected readonly au = signal(aujourdhui());
  protected readonly type = signal<TypeTiers | null>(null);
  protected readonly balance = signal<BalanceAgee | null>(null);
  /** Le tiers dont le relevé se télécharge. */
  protected readonly releve = signal<string | null>(null);

  ngOnInit(): void {
    const q = this.route.snapshot.queryParamMap;
    const au = q.get('au');
    if (au && /^\d{4}-\d{2}-\d{2}$/.test(au)) this.au.set(au);
    const type = q.get('type') as TypeTiers | null;
    if (type && type in LIBELLES_TYPE_TIERS) this.type.set(type);
    this.charger();
  }

  protected changerDate(evenement: Event): void {
    const valeur = (evenement.target as HTMLInputElement).value;
    if (!valeur) return;
    this.au.set(valeur);
    this.charger();
  }

  protected changerType(type: TypeTiers | null): void {
    this.type.set(type);
    this.charger();
  }

  protected libelleType(type: TypeTiers): string {
    return LIBELLES_TYPE_TIERS[type];
  }

  /** Le relevé du tiers jusqu'à la date de la balance ; pour un propriétaire, son compte rendu de gestion. */
  protected telechargerReleve(ligne: LigneBalanceAgee): void {
    const code = ligne.tiers.code;
    this.releve.set(code);
    this.api.releveTiers(code, { au: this.au() }).subscribe({
      next: (blob) => {
        this.releve.set(null);
        downloadBlob(blob, `releve-${code}-${this.au()}.pdf`);
      },
      error: (error: unknown) => {
        this.releve.set(null);
        this.notify.error(error, 'Relevé impossible');
      },
    });
  }

  private charger(): void {
    this.lecture.set(true);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { au: this.au() === aujourdhui() ? null : this.au(), type: this.type() },
      replaceUrl: true,
    });
    this.api.balanceAgee({ au: this.au(), type: this.type() }).subscribe({
      next: (b) => {
        this.balance.set(b);
        this.lecture.set(false);
        this.loading.set(false);
      },
      error: (error: unknown) => {
        this.lecture.set(false);
        this.loading.set(false);
        this.notify.error(error, 'Impossible de charger la balance âgée');
      },
    });
  }
}
