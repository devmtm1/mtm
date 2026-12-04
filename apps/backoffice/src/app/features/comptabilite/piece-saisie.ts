import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DatePipe, DecimalPipe } from '@angular/common';
import { FormArray, FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import {
  LucideArrowLeft,
  LucideCheck,
  LucideCopy,
  LucidePaperclip,
  LucidePlus,
  LucideSave,
  LucideTrash2,
  LucideUndo2,
  LucideX,
} from '@lucide/angular';
import { Observable, Subject, of } from 'rxjs';
import { catchError, debounceTime, map, switchMap } from 'rxjs/operators';
import type { AvecModifications } from '../../core/guards/modifications-non-enregistrees.guard';
import {
  ComptabiliteApiService,
  type CompteGeneral,
  type CompteTiers,
  type JournalComptable,
  type LigneSaisie,
  type ModeleSaisie,
  type PieceComptable,
  type PieceSaisie,
  type SectionAnalytique,
} from '../../core/services/api/comptabilite-api.service';
import { SessionService } from '../../core/services/session.service';
import { NotificationService } from '../../shared/services/notification.service';
import {
  ecrireMontant,
  lireMontant,
  montantPourApi,
  soldeAProposer,
  totauxSaisie,
} from './saisie.regles';

type LigneForm = FormGroup<{
  compteNumero: FormControl<string>;
  tiersCode: FormControl<string>;
  sectionCode: FormControl<string>;
  libelle: FormControl<string>;
  debit: FormControl<string>;
  credit: FormControl<string>;
  echeance: FormControl<string>;
}>;

interface InfoCompte {
  intitule: string;
  collectif: boolean;
}

const CLE_DERNIER_JOURNAL = 'mtm.compta.dernierJournal';

function aujourdhui(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Une pièce comptable, sur sa propre page. Au brouillard : la grille de saisie, comme dans Sage (compte, tiers,
 * section, libellé, débit, crédit, échéance), avec les totaux et l'écart en direct ; une nouvelle ligne propose le
 * montant qui équilibre. Validée : la pièce en lecture, son justificatif et sa contre-passation.
 */
@Component({
  selector: 'app-piece-saisie',
  standalone: true,
  imports: [
    DatePipe,
    DecimalPipe,
    ReactiveFormsModule,
    RouterLink,
    MatAutocompleteModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    LucideArrowLeft,
    LucideCheck,
    LucideCopy,
    LucidePaperclip,
    LucidePlus,
    LucideSave,
    LucideTrash2,
    LucideUndo2,
    LucideX,
  ],
  templateUrl: './piece-saisie.html',
  styleUrls: ['./comptabilite.scss', './parametres-comptables.scss', './pieces.scss'],
})
export class PieceSaisiePage implements OnInit, AvecModifications {
  private readonly api = inject(ComptabiliteApiService);
  private readonly notify = inject(NotificationService);
  private readonly session = inject(SessionService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly peutCreer = this.session.hasPermission('comptabilite:creer');
  protected readonly peutModifier = this.session.hasPermission('comptabilite:modifier');
  protected readonly peutValider = this.session.hasPermission('comptabilite:valider');
  protected readonly ecrireMontant = ecrireMontant;

  protected readonly loading = signal(true);
  protected readonly occupe = signal(false);
  protected readonly piece = signal<PieceComptable | null>(null);
  protected readonly journaux = signal<JournalComptable[]>([]);
  protected readonly sections = signal<SectionAnalytique[]>([]);
  protected readonly modeles = signal<ModeleSaisie[]>([]);
  protected readonly comptesProposes = signal<CompteGeneral[]>([]);
  protected readonly tiersProposes = signal<CompteTiers[]>([]);
  /** L'intitulé (et le caractère collectif) des comptes déjà vus, pour les afficher sous le numéro. */
  protected readonly comptes = signal<ReadonlyMap<string, InfoCompte>>(new Map());
  protected readonly nomsTiers = signal<ReadonlyMap<string, string>>(new Map());
  protected readonly nomModele = new FormControl('', { nonNullable: true });
  protected readonly modeleOuvert = signal(false);
  protected readonly contrePassation = new FormGroup({
    date: new FormControl(aujourdhui(), { nonNullable: true, validators: Validators.required }),
    motif: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(3)],
    }),
  });
  protected readonly contrePassationOuverte = signal(false);

  protected readonly lignes = new FormArray<LigneForm>([]);
  protected readonly form = new FormGroup({
    journalId: new FormControl('', { nonNullable: true, validators: Validators.required }),
    date: new FormControl(aujourdhui(), { nonNullable: true, validators: Validators.required }),
    libelle: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(2)],
    }),
    reference: new FormControl('', { nonNullable: true }),
    lignes: this.lignes,
  });
  /** Le reflet des montants de la grille, pour recalculer totaux et écart à chaque frappe. */
  private readonly montants = signal<{ debit: string; credit: string }[]>([]);

  protected readonly totaux = computed(() => totauxSaisie(this.montants()));
  protected readonly enSaisie = computed(() => {
    const p = this.piece();
    if (!p) return this.peutCreer;
    return p.statut === 'brouillard' && this.peutModifier;
  });
  protected readonly peutContrePasser = computed(() => {
    const p = this.piece();
    return (
      !!p && p.statut === 'validee' && !p.contrePassePar && !p.contrePasseDe && this.peutValider
    );
  });

  private readonly rechercheCompte = new Subject<string>();
  private readonly rechercheTiers = new Subject<string>();

  ngOnInit(): void {
    this.api.journaux().subscribe({
      next: (j) => {
        const actifs = j.filter((x) => x.statut === 'actif');
        this.journaux.set(actifs);
        if (!this.form.controls.journalId.value && !this.piece()) {
          // Le dernier journal utilisé ; sinon un journal d'achats, de ventes ou d'opérations diverses, jamais d'emblée
          // celui des à-nouveaux ni un journal de caisse ou de banque (qui impose son compte).
          const dernier = localStorage.getItem(CLE_DERNIER_JOURNAL);
          const choisi =
            actifs.find((x) => x.id === dernier) ??
            actifs.find((x) => x.type !== 'a_nouveaux' && x.type !== 'tresorerie') ??
            actifs[0];
          if (choisi) this.form.controls.journalId.setValue(choisi.id, { emitEvent: false });
        }
      },
    });
    this.api.sections().subscribe({
      next: (s) => this.sections.set(s.filter((x) => x.statut === 'actif')),
    });
    this.api.modelesSaisie().subscribe({ next: (m) => this.modeles.set(m) });

    this.lignes.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.refleter());
    this.rechercheCompte
      .pipe(
        debounceTime(200),
        switchMap((q) => this.chercherComptes(q)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((c) => this.comptesProposes.set(c));
    this.rechercheTiers
      .pipe(
        debounceTime(200),
        switchMap((q) =>
          q
            ? this.api.tiers({ q, taille: 10 }).pipe(
                map((r) => r.elements.filter((t) => t.statut === 'actif')),
                catchError(() => of([] as CompteTiers[])),
              )
            : of([] as CompteTiers[]),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((t) => this.tiersProposes.set(t));

    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const id = params.get('id');
      if (id) this.charger(id);
      else {
        this.piece.set(null);
        this.remplirLignes([]);
        this.loading.set(false);
      }
    });
  }

  aDesModifications(): boolean {
    return this.enSaisie() && this.form.dirty;
  }

  // ---------------------------------------------------------------- la grille

  protected ajouterLigne(): void {
    this.lignes.push(this.nouvelleLigne());
    this.form.markAsDirty();
  }

  protected retirerLigne(index: number): void {
    this.lignes.removeAt(index);
    if (this.lignes.length === 0 || this.lignes.at(this.lignes.length - 1).value.compteNumero) {
      this.lignes.push(this.nouvelleLigne());
    }
    this.form.markAsDirty();
  }

  protected chercherCompte(valeur: string): void {
    this.rechercheCompte.next(valeur.trim());
  }

  protected chercherTiers(valeur: string): void {
    this.rechercheTiers.next(valeur.trim());
  }

  protected choisirCompte(index: number, compte: CompteGeneral): void {
    this.retenirCompte(compte);
    const ligne = this.lignes.at(index);
    ligne.controls.compteNumero.setValue(compte.numero);
    if (!this.classeAnalytique(compte.numero)) ligne.controls.sectionCode.setValue('');
    this.assurerLigneVide();
  }

  /** Le numéro tapé sans passer par la liste : on va chercher son intitulé. */
  protected compteQuitte(index: number): void {
    const ctrl = this.lignes.at(index).controls.compteNumero;
    const numero = ctrl.value.replace(/\s/g, '');
    if (numero !== ctrl.value) ctrl.setValue(numero);
    if (!numero) return;
    this.assurerLigneVide();
    if (this.comptes().has(numero)) return;
    this.api.comptes({ q: numero }).subscribe({
      next: (liste) => {
        const exact = liste.find((c) => c.numero === numero);
        if (exact) this.retenirCompte(exact);
      },
    });
  }

  protected choisirTiers(index: number, tiers: CompteTiers): void {
    const ligne = this.lignes.at(index);
    ligne.controls.tiersCode.setValue(tiers.code);
    this.nomsTiers.update((m) => new Map(m).set(tiers.code, tiers.intitule));
    // Un tiers passe par son compte collectif : on le propose si la ligne n'a pas encore de compte de tiers.
    const actuel = this.comptes().get(ligne.controls.compteNumero.value);
    if (tiers.collectif && (!ligne.controls.compteNumero.value || actuel?.collectif === false)) {
      ligne.controls.compteNumero.setValue(tiers.collectif.numero);
      this.comptes.update((m) =>
        new Map(m).set(tiers.collectif!.numero, {
          intitule: tiers.collectif!.intitule,
          collectif: true,
        }),
      );
    }
    this.assurerLigneVide();
  }

  /** En entrant dans un montant vide, la ligne reçoit ce qui équilibre la pièce (comme dans Sage). */
  protected proposerSolde(index: number, sens: 'debit' | 'credit'): void {
    const ligne = this.lignes.at(index);
    if (ligne.controls.debit.value || ligne.controls.credit.value) return;
    if (!ligne.controls.compteNumero.value) return;
    const autres = this.lignes.getRawValue().filter((_, i) => i !== index);
    const solde = soldeAProposer(autres);
    if (solde && solde.sens === sens) {
      ligne.controls[sens].setValue(ecrireMontant(solde.montant));
    }
  }

  /** « 150000 » devient « 150 000 » en quittant la case ; un débit efface le crédit de la ligne, et inversement. */
  protected montantQuitte(index: number, sens: 'debit' | 'credit'): void {
    const ligne = this.lignes.at(index);
    const valeur = lireMontant(ligne.controls[sens].value);
    if (valeur === null) return;
    ligne.controls[sens].setValue(ecrireMontant(valeur));
    if (valeur > 0) ligne.controls[sens === 'debit' ? 'credit' : 'debit'].setValue('');
  }

  protected montantIllisible(index: number, sens: 'debit' | 'credit'): boolean {
    return lireMontant(this.lignes.at(index).controls[sens].value) === null;
  }

  protected intituleCompte(numero: string): string | null {
    return this.comptes().get(numero)?.intitule ?? null;
  }

  protected nomTiers(code: string): string | null {
    return this.nomsTiers().get(code.toUpperCase()) ?? null;
  }

  protected classeAnalytique(numero: string): boolean {
    return numero.startsWith('6') || numero.startsWith('7');
  }

  protected readonly libelleCompte = (c: CompteGeneral | string | null): string =>
    typeof c === 'string' ? c : (c?.numero ?? '');
  protected readonly libelleTiers = (t: CompteTiers | string | null): string =>
    typeof t === 'string' ? t : (t?.code ?? '');

  // ---------------------------------------------------------------- modèles

  protected appliquerModele(modele: ModeleSaisie): void {
    if (modele.journal) this.form.controls.journalId.setValue(modele.journal.id);
    if (modele.libelle && !this.form.controls.libelle.value)
      this.form.controls.libelle.setValue(modele.libelle);
    const montant = (v: string | null) => (v ? ecrireMontant(lireMontant(v) ?? 0) : '');
    this.remplirLignes(
      modele.lignes.map((l) => ({
        compteNumero: l.compteNumero,
        tiersCode: l.tiersCode ?? '',
        sectionCode: l.sectionCode ?? '',
        libelle: l.libelle ?? '',
        debit: l.sens === 'debit' ? montant(l.montant) : '',
        credit: l.sens === 'credit' ? montant(l.montant) : '',
        echeance: '',
      })),
    );
    for (const l of modele.lignes) this.compteQuitteNumero(l.compteNumero);
    this.form.markAsDirty();
    this.notify.success(`Modèle « ${modele.intitule} » appliqué : complétez les montants`);
  }

  protected enregistrerModele(): void {
    const intitule = this.nomModele.value.trim();
    const lignes = this.lignesSaisies();
    if (intitule.length < 2 || lignes.length < 2) {
      this.notify.info(
        'Donnez un nom au modèle ; il lui faut au moins deux lignes avec leur compte.',
      );
      return;
    }
    this.api
      .creerModele({
        intitule,
        journalId: this.form.controls.journalId.value || null,
        libelle: this.form.controls.libelle.value.trim() || null,
        lignes: lignes.map((l) => ({
          compteNumero: l.compteNumero,
          tiersCode: l.tiersCode ?? null,
          sectionCode: l.sectionCode ?? null,
          libelle: l.libelle ?? null,
          sens: l.credit ? 'credit' : 'debit',
        })),
      })
      .subscribe({
        next: (m) => {
          this.modeles.update((liste) =>
            [...liste, m].sort((a, b) => a.intitule.localeCompare(b.intitule)),
          );
          this.nomModele.setValue('');
          this.modeleOuvert.set(false);
          this.notify.success(`Modèle « ${m.intitule} » enregistré`);
        },
        error: (error: unknown) => this.notify.error(error, 'Modèle non enregistré'),
      });
  }

  // ---------------------------------------------------------------- actions

  protected enregistrer(): void {
    this.sauver()?.subscribe({
      next: (p) => {
        this.notify.success('Pièce enregistrée au brouillard');
        this.apresSauvegarde(p);
      },
      error: (error: unknown) => {
        this.occupe.set(false);
        this.notify.error(error, 'Enregistrement impossible');
      },
    });
  }

  /** Enregistre ce qui est à l'écran, puis valide : la pièce reçoit son numéro. */
  protected valider(): void {
    this.sauver()
      ?.pipe(
        switchMap((p) =>
          this.api.validerPiece(p.id).pipe(
            catchError((e: unknown) => {
              // La pièce est enregistrée même si la validation est refusée : on reste dessus.
              this.apresSauvegarde(p);
              throw e;
            }),
          ),
        ),
      )
      .subscribe({
        next: (p) => {
          this.notify.success(`Pièce ${p.numero} validée`);
          this.apresSauvegarde(p);
        },
        error: (error: unknown) => {
          this.occupe.set(false);
          this.notify.error(error, 'Validation impossible');
        },
      });
  }

  protected supprimer(): void {
    const p = this.piece();
    if (!p) return;
    if (!confirm('Supprimer cette pièce du brouillard ?')) return;
    this.occupe.set(true);
    this.api.supprimerPiece(p.id).subscribe({
      next: () => {
        this.form.markAsPristine();
        this.notify.success('Pièce supprimée');
        void this.router.navigate(['/comptabilite/pieces']);
      },
      error: (error: unknown) => {
        this.occupe.set(false);
        this.notify.error(error, 'Suppression impossible');
      },
    });
  }

  protected joindre(evenement: Event): void {
    const champ = evenement.target as HTMLInputElement;
    const fichier = champ.files?.[0];
    const p = this.piece();
    champ.value = '';
    if (!fichier || !p) return;
    this.occupe.set(true);
    this.api.joindreJustificatif(p.id, fichier).subscribe({
      next: (maj) => {
        this.occupe.set(false);
        this.piece.set(maj);
        this.notify.success('Justificatif joint');
      },
      error: (error: unknown) => {
        this.occupe.set(false);
        this.notify.error(error, 'Justificatif non joint');
      },
    });
  }

  protected contrePasser(): void {
    const p = this.piece();
    if (!p || this.contrePassation.invalid) {
      this.contrePassation.markAllAsTouched();
      return;
    }
    const { date, motif } = this.contrePassation.getRawValue();
    this.occupe.set(true);
    this.api.contrePasser(p.id, date, motif.trim()).subscribe({
      next: (cp) => {
        this.occupe.set(false);
        this.contrePassationOuverte.set(false);
        this.notify.success(`${p.numero} contre-passée par ${cp.numero}`);
        void this.router.navigate(['/comptabilite/pieces', cp.id]);
      },
      error: (error: unknown) => {
        this.occupe.set(false);
        this.notify.error(error, 'Contre-passation impossible');
      },
    });
  }

  // ---------------------------------------------------------------- outils

  private charger(id: string): void {
    this.api.piece(id).subscribe({
      next: (p) => this.afficher(p),
      error: (error: unknown) => {
        this.loading.set(false);
        this.notify.error(error, 'Pièce introuvable');
      },
    });
  }

  private afficher(p: PieceComptable): void {
    this.piece.set(p);
    this.form.reset(
      {
        journalId: p.journal.id,
        date: p.date,
        libelle: p.libelle,
        reference: p.reference ?? '',
      },
      { emitEvent: false },
    );
    this.comptes.update((m) => {
      const copie = new Map(m);
      for (const l of p.lignes) {
        if (!copie.has(l.compteNumero))
          copie.set(l.compteNumero, { intitule: l.compteIntitule, collectif: !!l.tiers });
      }
      return copie;
    });
    this.nomsTiers.update((m) => {
      const copie = new Map(m);
      for (const l of p.lignes) if (l.tiers) copie.set(l.tiers.code, l.tiers.intitule);
      return copie;
    });
    this.remplirLignes(
      p.lignes.map((l) => ({
        compteNumero: l.compteNumero,
        tiersCode: l.tiers?.code ?? '',
        sectionCode: l.section?.code ?? '',
        libelle: l.libelle === p.libelle ? '' : l.libelle,
        debit: ecrireMontant(Math.round(l.debit * 100)),
        credit: ecrireMontant(Math.round(l.credit * 100)),
        echeance: l.echeance ?? '',
      })),
    );
    this.form.markAsPristine();
    this.loading.set(false);
  }

  private apresSauvegarde(p: PieceComptable): void {
    this.occupe.set(false);
    const nouvelle = !this.piece();
    this.afficher(p);
    if (nouvelle) {
      void this.router.navigate(['/comptabilite/pieces', p.id], { replaceUrl: true });
    }
  }

  /** Enregistre la pièce telle qu'à l'écran ; null (avec un message) si l'en-tête est incomplet. */
  private sauver(): Observable<PieceComptable> | null {
    if (this.form.controls.journalId.invalid || this.form.controls.date.invalid) {
      this.form.markAllAsTouched();
      this.notify.info('Choisissez le journal et la date de la pièce.');
      return null;
    }
    if (this.form.controls.libelle.invalid) {
      this.form.markAllAsTouched();
      this.notify.info('Donnez un libellé à la pièce.');
      return null;
    }
    const v = this.form.getRawValue();
    const corps: PieceSaisie = {
      journalId: v.journalId,
      date: v.date,
      libelle: v.libelle.trim(),
      reference: v.reference.trim() || null,
      lignes: this.lignesSaisies(),
    };
    // La prochaine pièce s'ouvrira sur le même journal : on saisit souvent par lots (toutes les factures, puis la banque).
    localStorage.setItem(CLE_DERNIER_JOURNAL, v.journalId);
    this.occupe.set(true);
    const p = this.piece();
    return p ? this.api.modifierPiece(p.id, corps) : this.api.creerPiece(corps);
  }

  /** Les lignes remplies de la grille, montants en texte sans séparateur. */
  private lignesSaisies(): LigneSaisie[] {
    return this.lignes
      .getRawValue()
      .filter((l) => l.compteNumero || l.debit || l.credit || l.tiersCode)
      .map((l) => ({
        compteNumero: l.compteNumero.trim(),
        tiersCode: l.tiersCode.trim() || null,
        sectionCode: l.sectionCode || null,
        libelle: l.libelle.trim() || undefined,
        debit: this.pourApi(l.debit),
        credit: this.pourApi(l.credit),
        echeance: l.echeance || null,
      }));
  }

  /** Un montant lisible part sans séparateur ; un montant illisible part tel quel, et l'API dit pourquoi. */
  private pourApi(saisie: string): string | undefined {
    const valeur = lireMontant(saisie);
    if (valeur === null) return saisie;
    return montantPourApi(valeur) || undefined;
  }

  private remplirLignes(
    lignes: {
      compteNumero: string;
      tiersCode: string;
      sectionCode: string;
      libelle: string;
      debit: string;
      credit: string;
      echeance: string;
    }[],
  ): void {
    this.lignes.clear({ emitEvent: false });
    for (const l of lignes) {
      const ligne = this.nouvelleLigne();
      ligne.setValue(l, { emitEvent: false });
      this.lignes.push(ligne, { emitEvent: false });
    }
    if (this.enSaisie()) {
      // Une pièce neuve s'ouvre sur deux lignes ; il reste toujours une ligne vide en bas de la grille.
      while (this.lignes.length < 2) this.lignes.push(this.nouvelleLigne(), { emitEvent: false });
      if (this.lignes.at(this.lignes.length - 1).value.compteNumero)
        this.lignes.push(this.nouvelleLigne(), { emitEvent: false });
    }
    this.refleter();
  }

  private assurerLigneVide(): void {
    const derniere = this.lignes.at(this.lignes.length - 1);
    if (derniere?.value.compteNumero) this.lignes.push(this.nouvelleLigne());
  }

  private nouvelleLigne(): LigneForm {
    return new FormGroup({
      compteNumero: new FormControl('', { nonNullable: true }),
      tiersCode: new FormControl('', { nonNullable: true }),
      sectionCode: new FormControl('', { nonNullable: true }),
      libelle: new FormControl('', { nonNullable: true }),
      debit: new FormControl('', { nonNullable: true }),
      credit: new FormControl('', { nonNullable: true }),
      echeance: new FormControl('', { nonNullable: true }),
    });
  }

  private refleter(): void {
    this.montants.set(this.lignes.getRawValue().map((l) => ({ debit: l.debit, credit: l.credit })));
  }

  private retenirCompte(c: CompteGeneral): void {
    this.comptes.update((m) =>
      new Map(m).set(c.numero, { intitule: c.intitule, collectif: c.collectif }),
    );
  }

  private compteQuitteNumero(numero: string): void {
    if (!numero || this.comptes().has(numero)) return;
    this.api.comptes({ q: numero }).subscribe({
      next: (liste) => {
        const exact = liste.find((c) => c.numero === numero);
        if (exact) this.retenirCompte(exact);
      },
    });
  }

  private chercherComptes(q: string): Observable<CompteGeneral[]> {
    if (!q) return of([]);
    return this.api.comptes({ q }).pipe(
      map((comptes) =>
        comptes
          .filter((c) => c.type === 'detail' && c.statut === 'actif' && c.classe <= 8)
          .slice(0, 30),
      ),
      catchError(() => of([] as CompteGeneral[])),
    );
  }
}
