import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import {
  LucideArrowLeft,
  LucideExternalLink,
  LucideFileText,
  LucideMoon,
  LucideSun,
} from '@lucide/angular';
import { of, switchMap } from 'rxjs';
import type { AvecModifications } from '../../core/guards/modifications-non-enregistrees.guard';
import {
  ComptabiliteApiService,
  MODES_REGLEMENT,
  TYPES_TIERS,
  type CompteTiersDetail,
  type ModeReglement,
  type TypeTiers,
} from '../../core/services/api/comptabilite-api.service';
import { SessionService } from '../../core/services/session.service';
import { NotificationService } from '../../shared/services/notification.service';
import { downloadBlob } from '../../shared/utils/download';
import { ChoixCompte } from './choix-compte';

/** Où ouvrir la fiche d'un tiers dans l'ERP. */
export function lienFiche(fiche: CompteTiersDetail['fiche']): string[] | null {
  if (!fiche) return null;
  const chemins: Partial<Record<TypeTiers, string[]>> = {
    proprietaire: ['/proprietaires', fiche.id],
    locataire: ['/locatif/locataires', fiche.id],
    client: ['/crm/prospects', fiche.id],
    salarie: ['/users'],
  };
  return chemins[fiche.type] ?? null;
}

/**
 * Fiche d'un compte tiers : ses conditions de règlement, son compte collectif (celui de son type, ou un compte propre),
 * et, pour un fournisseur, ses coordonnées. Le code ne change jamais.
 */
@Component({
  selector: 'app-tiers-fiche',
  standalone: true,
  imports: [
    DatePipe,
    ReactiveFormsModule,
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    ChoixCompte,
    LucideArrowLeft,
    LucideExternalLink,
    LucideFileText,
    LucideMoon,
    LucideSun,
  ],
  templateUrl: './tiers-fiche.html',
  styleUrls: ['./comptabilite.scss', './parametres-comptables.scss'],
  styles: `
    .collectif-du-type {
      margin: 0;
    }
    .collectif-du-type .sous-texte {
      display: block;
    }
  `,
})
export class TiersFichePage implements OnInit, AvecModifications {
  private readonly api = inject(ComptabiliteApiService);
  private readonly notify = inject(NotificationService);
  private readonly session = inject(SessionService);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly fb = inject(FormBuilder);

  protected readonly peutModifier = this.session.hasPermission('comptabilite:modifier');
  protected readonly peutExporter = this.session.hasPermission('comptabilite:exporter');
  /** Le relevé est en cours de téléchargement. */
  protected readonly releve = signal(false);
  protected readonly modes = MODES_REGLEMENT;

  protected readonly loading = signal(true);
  protected readonly occupe = signal(false);
  protected readonly tiers = signal<CompteTiersDetail | null>(null);
  /** Le compte propre choisi (null : celui du type). */
  protected readonly compteChoisi = signal<string | null>(null);
  protected readonly collectifPropre = signal(false);
  /** Change à chaque chargement : recrée le champ de compte avec sa valeur de départ. */
  protected readonly version = signal(0);

  protected readonly form = this.fb.group({
    delaiReglementJours: this.fb.control<number | null>(null, [
      Validators.min(0),
      Validators.max(365),
    ]),
    modeReglement: this.fb.control<ModeReglement | null>(null),
  });
  protected readonly formFournisseur = this.fb.nonNullable.group({
    nom: ['', [Validators.required, Validators.minLength(2)]],
    ninea: [''],
    rccm: [''],
    telephone: [''],
    email: ['', Validators.email],
    adresse: [''],
    notes: [''],
  });

  protected readonly typeLibelle = computed(() => {
    const t = this.tiers();
    return TYPES_TIERS.find((x) => x.valeur === t?.type)?.pluriel.toLowerCase() ?? 'tiers';
  });
  protected readonly collectifDuType = computed(() => this.tiers()?.collectifDuType ?? null);
  protected readonly lien = computed(() => lienFiche(this.tiers()?.fiche ?? null));
  /** Le compte collectif a-t-il changé par rapport à l'enregistré ? */
  private readonly collectifModifie = computed(() => {
    const t = this.tiers();
    if (!t) return false;
    const enregistre = t.collectifPropre ? (t.collectif?.numero ?? null) : null;
    const choisi = this.collectifPropre() ? this.compteChoisi() : null;
    return enregistre !== choisi;
  });

  ngOnInit(): void {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      this.charger(params.get('code') ?? '');
    });
  }

  aDesModifications(): boolean {
    return this.form.dirty || this.formFournisseur.dirty || this.collectifModifie();
  }

  /** Le relevé du compte du tiers en PDF ; pour un propriétaire, son compte rendu de gestion. */
  protected telechargerReleve(): void {
    const t = this.tiers();
    if (!t) return;
    this.releve.set(true);
    this.api.releveTiers(t.code).subscribe({
      next: (blob) => {
        this.releve.set(false);
        downloadBlob(blob, `releve-${t.code}.pdf`);
      },
      error: (error: unknown) => {
        this.releve.set(false);
        this.notify.error(error, 'Relevé impossible');
      },
    });
  }

  protected peutEnregistrer(): boolean {
    // Le formulaire du fournisseur ne compte que sur la fiche d'un fournisseur (ailleurs, son nom vide est invalide).
    const fournisseurValide = !this.tiers()?.fournisseur || this.formFournisseur.valid;
    return this.aDesModifications() && !this.occupe() && this.form.valid && fournisseurValide;
  }

  protected basculerCollectifPropre(): void {
    this.collectifPropre.set(!this.collectifPropre());
    if (!this.collectifPropre()) this.compteChoisi.set(null);
  }

  protected enregistrer(): void {
    const t = this.tiers();
    if (!t || !this.peutEnregistrer()) return;
    if (this.collectifPropre() && !this.compteChoisi()) {
      this.notify.error(null, 'Choisissez le compte collectif propre à ce tiers');
      return;
    }
    const v = this.form.getRawValue();
    const f = this.formFournisseur.getRawValue();
    this.occupe.set(true);
    this.api
      .modifierTiers(t.code, {
        delaiReglementJours: v.delaiReglementJours ?? null,
        modeReglement: v.modeReglement ?? null,
        ...(this.collectifModifie()
          ? { compteCollectifNumero: this.collectifPropre() ? this.compteChoisi() : null }
          : {}),
      })
      .pipe(
        switchMap((maj) =>
          t.fournisseur && this.formFournisseur.dirty
            ? this.api.modifierFournisseur(t.code, {
                nom: f.nom,
                ninea: f.ninea || null,
                rccm: f.rccm || null,
                telephone: f.telephone || null,
                email: f.email || null,
                adresse: f.adresse || null,
                notes: f.notes || null,
              })
            : of(maj),
        ),
      )
      .subscribe({
        next: (maj) => {
          this.occupe.set(false);
          this.afficher(maj);
          this.notify.success(`${maj.code} enregistré`);
        },
        error: (error: unknown) => {
          this.occupe.set(false);
          this.notify.error(error, 'Enregistrement impossible');
        },
      });
  }

  protected basculerSommeil(): void {
    const t = this.tiers();
    if (!t) return;
    const statut = t.statut === 'actif' ? 'sommeil' : 'actif';
    this.occupe.set(true);
    this.api.modifierTiers(t.code, { statut }).subscribe({
      next: (maj) => {
        this.occupe.set(false);
        this.afficher(maj);
        this.notify.success(
          statut === 'sommeil' ? `${maj.code} mis en sommeil` : `${maj.code} réactivé`,
        );
      },
      error: (error: unknown) => {
        this.occupe.set(false);
        this.notify.error(error, 'Changement impossible');
      },
    });
  }

  private charger(code: string): void {
    this.loading.set(true);
    this.api.compteTiers(code).subscribe({
      next: (t) => {
        this.afficher(t);
        this.loading.set(false);
      },
      error: (error: unknown) => {
        this.loading.set(false);
        this.notify.error(error, 'Compte tiers introuvable');
      },
    });
  }

  private afficher(t: CompteTiersDetail): void {
    this.tiers.set(t);
    this.form.reset({
      delaiReglementJours: t.delaiReglementJours,
      modeReglement: t.modeReglement,
    });
    this.collectifPropre.set(t.collectifPropre);
    this.compteChoisi.set(t.collectifPropre ? (t.collectif?.numero ?? null) : null);
    this.version.update((v) => v + 1);
    const f = t.fournisseur;
    this.formFournisseur.reset({
      nom: f?.nom ?? '',
      ninea: f?.ninea ?? '',
      rccm: f?.rccm ?? '',
      telephone: f?.telephone ?? '',
      email: f?.email ?? '',
      adresse: f?.adresse ?? '',
      notes: f?.notes ?? '',
    });
    if (!this.peutModifier) {
      this.form.disable();
      this.formFournisseur.disable();
    }
  }
}
