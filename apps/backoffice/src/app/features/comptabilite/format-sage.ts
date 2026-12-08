import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { RouterLink } from '@angular/router';
import { LucideArrowDown, LucideArrowLeft, LucideArrowUp, LucideX } from '@lucide/angular';
import type { AvecModifications } from '../../core/guards/modifications-non-enregistrees.guard';
import {
  ComptabiliteApiService,
  type ChampSage,
  type FormatSage,
  type FormatSageLu,
} from '../../core/services/api/comptabilite-api.service';
import { SessionService } from '../../core/services/session.service';
import { NotificationService } from '../../shared/services/notification.service';

const SEPARATEURS: Record<FormatSage['separateur'], string> = {
  ';': 'Point-virgule ( ; )',
  ',': 'Virgule ( , )',
  tab: 'Tabulation',
};

const FORMATS_DATE: Record<FormatSage['formatDate'], string> = {
  JJMMAA: 'JJMMAA (051126)',
  JJMMAAAA: 'JJMMAAAA (05112026)',
  'JJ/MM/AAAA': 'JJ/MM/AAAA (05/11/2026)',
  'AAAA-MM-JJ': 'AAAA-MM-JJ (2026-11-05)',
};

/** Les réglages par défaut, les mêmes que ceux de l'API. */
const PAR_DEFAUT: FormatSage = {
  colonnes: [
    'journal',
    'date',
    'piece',
    'reference',
    'compte',
    'tiers',
    'libelle',
    'debit',
    'credit',
    'echeance',
    'section',
  ],
  separateur: ';',
  formatDate: 'JJ/MM/AAAA',
  separateurDecimal: ',',
  entete: false,
  longueurCompte: null,
  encodage: 'windows-1252',
  tronquerTextes: true,
};

/**
 * Le format du fichier d'écritures pour Sage 100 : les colonnes et leur ordre, les séparateurs, les dates, l'encodage.
 * Dans Sage, un format d'import paramétrable reprend les mêmes colonnes dans le même ordre.
 */
@Component({
  selector: 'app-format-sage',
  standalone: true,
  imports: [
    DatePipe,
    ReactiveFormsModule,
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    LucideArrowDown,
    LucideArrowLeft,
    LucideArrowUp,
    LucideX,
  ],
  templateUrl: './format-sage.html',
  styleUrls: ['./comptabilite.scss', './format-sage.scss'],
})
export class FormatSagePage implements OnInit, AvecModifications {
  private readonly api = inject(ComptabiliteApiService);
  private readonly notify = inject(NotificationService);
  private readonly session = inject(SessionService);
  private readonly fb = inject(FormBuilder);

  protected readonly peutParametrer = this.session.hasPermission('comptabilite:administrer');
  protected readonly separateurs = SEPARATEURS;
  protected readonly formatsDate = FORMATS_DATE;

  protected readonly loading = signal(true);
  protected readonly occupe = signal(false);
  protected readonly lu = signal<FormatSageLu | null>(null);

  protected readonly form = this.fb.nonNullable.group({
    colonnes: [[] as ChampSage[]],
    separateur: [';' as FormatSage['separateur']],
    formatDate: ['JJ/MM/AAAA' as FormatSage['formatDate']],
    separateurDecimal: [',' as FormatSage['separateurDecimal']],
    entete: [false],
    /** Vide : les numéros tels quels. */
    longueurCompte: [
      '',
      [Validators.pattern(/^\s*(\d{1,2})?\s*$/), Validators.min(4), Validators.max(13)],
    ],
    encodage: ['windows-1252' as FormatSage['encodage']],
    tronquerTextes: [true],
  });

  private readonly valeurs = toSignal(this.form.valueChanges, {
    initialValue: this.form.getRawValue(),
  });

  protected readonly colonnes = computed(() => this.valeurs().colonnes ?? []);
  protected readonly restantes = computed(() => {
    const prises = new Set(this.colonnes());
    return (this.lu()?.champs ?? []).filter((c) => !prises.has(c.code));
  });
  /** Ce qui manque pour que Sage lise le fichier, dit simplement (null : rien). */
  protected readonly probleme = computed(() => {
    const v = this.valeurs();
    const c = v.colonnes ?? [];
    if (c.length === 0) return 'Choisissez au moins une colonne.';
    for (const code of ['journal', 'date', 'compte'] as ChampSage[]) {
      if (!c.includes(code))
        return `Ajoutez la colonne « ${this.libelle(code)} » : Sage en a besoin.`;
    }
    const montants =
      (c.includes('debit') && c.includes('credit')) ||
      (c.includes('montant') && c.includes('sens'));
    if (!montants)
      return 'Ajoutez les montants : « Montant débit » et « Montant crédit », ou « Montant » et « Sens ».';
    if (v.separateur === v.separateurDecimal)
      return 'Le séparateur des colonnes et celui des décimales doivent être différents.';
    return null;
  });

  ngOnInit(): void {
    if (!this.peutParametrer) this.form.disable();
    this.api.formatSage().subscribe({
      next: (lu) => this.afficher(lu),
      error: (error: unknown) => {
        this.loading.set(false);
        this.notify.error(error, 'Chargement impossible');
      },
    });
  }

  aDesModifications(): boolean {
    return this.form.dirty;
  }

  protected libelle(code: ChampSage): string {
    return this.lu()?.champs.find((c) => c.code === code)?.libelle ?? code;
  }

  protected deplacer(index: number, sens: -1 | 1): void {
    const liste = [...this.colonnes()];
    const cible = index + sens;
    if (cible < 0 || cible >= liste.length) return;
    [liste[index], liste[cible]] = [liste[cible], liste[index]];
    this.changerColonnes(liste);
  }

  protected retirer(index: number): void {
    this.changerColonnes(this.colonnes().filter((_, i) => i !== index));
  }

  protected ajouter(code: ChampSage | null): void {
    if (code) this.changerColonnes([...this.colonnes(), code]);
  }

  protected revenirAuxReglagesParDefaut(): void {
    this.form.setValue(this.versFormulaire(PAR_DEFAUT));
    this.form.markAsDirty();
  }

  protected enregistrer(): void {
    if (this.form.invalid || this.probleme()) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    const longueur = v.longueurCompte.trim();
    this.occupe.set(true);
    this.api
      .enregistrerFormatSage({
        colonnes: v.colonnes,
        separateur: v.separateur,
        formatDate: v.formatDate,
        separateurDecimal: v.separateurDecimal,
        entete: v.entete,
        longueurCompte: longueur ? Number(longueur) : null,
        encodage: v.encodage,
        tronquerTextes: v.tronquerTextes,
      })
      .subscribe({
        next: (lu) => {
          this.occupe.set(false);
          this.afficher(lu);
          this.notify.success('Format enregistré : les prochains exports le suivront.');
        },
        error: (error: unknown) => {
          this.occupe.set(false);
          this.notify.error(error, 'Enregistrement impossible');
        },
      });
  }

  private changerColonnes(colonnes: ChampSage[]): void {
    this.form.controls.colonnes.setValue(colonnes);
    this.form.markAsDirty();
  }

  private afficher(lu: FormatSageLu): void {
    this.lu.set(lu);
    this.form.reset(this.versFormulaire(lu.format));
    this.form.markAsPristine();
    this.loading.set(false);
  }

  private versFormulaire(f: FormatSage) {
    return {
      colonnes: [...f.colonnes],
      separateur: f.separateur,
      formatDate: f.formatDate,
      separateurDecimal: f.separateurDecimal,
      entete: f.entete,
      longueurCompte: f.longueurCompte === null ? '' : String(f.longueurCompte),
      encodage: f.encodage,
      tronquerTextes: f.tronquerTextes,
    };
  }
}
