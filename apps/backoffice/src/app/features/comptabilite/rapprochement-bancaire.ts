import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  LucideFileText,
  LucideLandmark,
  LucideLink,
  LucideUnlink,
  LucideWandSparkles,
} from '@lucide/angular';
import type { AvecModifications } from '../../core/guards/modifications-non-enregistrees.guard';
import {
  ComptabiliteApiService,
  type CompteRapprochement,
  type EcritureBanque,
  type EtatRapprochement,
  type LigneReleveCompta,
  type SectionAnalytique,
} from '../../core/services/api/comptabilite-api.service';
import { SessionService } from '../../core/services/session.service';
import { NotificationService } from '../../shared/services/notification.service';
import { downloadBlob } from '../../shared/utils/download';
import { ChoixCompte } from './choix-compte';
import { montantEtat } from './etats.regles';
import { finDeMois, moisPrecedent, refusPointage } from './rapprochement-bancaire.regles';

const MODES: Partial<Record<string, string>> = {
  automatique: 'Automatique',
  manuel: 'À la main',
  comptabilise: 'Comptabilisée ici',
};

/**
 * Le rapprochement bancaire en comptabilité. Le relevé est importé dans Finances ; ici, chaque ligne du relevé est
 * pointée sur l'écriture du compte 52x ou 55x de la banque qui lui répond. Une ligne sans écriture (frais, agios) se
 * comptabilise directement. À la fin du mois, on saisit le solde du relevé : l'état de rapprochement se calcule, et se
 * conserve.
 */
@Component({
  selector: 'app-rapprochement-bancaire',
  standalone: true,
  imports: [
    DatePipe,
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatSelectModule,
    ChoixCompte,
    LucideFileText,
    LucideLandmark,
    LucideLink,
    LucideUnlink,
    LucideWandSparkles,
  ],
  templateUrl: './rapprochement-bancaire.html',
  styleUrls: ['./comptabilite.scss', './etats-comptables.scss', './rapprochement-bancaire.scss'],
})
export class RapprochementBancairePage implements OnInit, AvecModifications {
  private readonly api = inject(ComptabiliteApiService);
  private readonly notify = inject(NotificationService);
  private readonly session = inject(SessionService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  protected readonly peutValider = this.session.hasPermission('comptabilite:valider');
  protected readonly peutExporter = this.session.hasPermission('comptabilite:exporter');
  protected readonly peutImporter = this.session.hasPermission('finances:creer');
  protected readonly montant = montantEtat;
  protected readonly modes = MODES;

  protected readonly loading = signal(true);
  protected readonly lecture = signal(false);
  protected readonly occupe = signal(false);
  protected readonly comptes = signal<CompteRapprochement[]>([]);
  protected readonly sections = signal<SectionAnalytique[]>([]);
  protected readonly compteId = signal<string | null>(null);
  protected readonly mois = signal(moisPrecedent());
  protected readonly etat = signal<EtatRapprochement | null>(null);

  protected readonly releveChoisi = signal<LigneReleveCompta | null>(null);
  protected readonly ecritureChoisie = signal<EcritureBanque | null>(null);
  /** La ligne du relevé qu'on comptabilise, et sa saisie. */
  protected readonly aComptabiliser = signal<LigneReleveCompta | null>(null);
  protected readonly contrepartie = signal<string | null>(null);
  protected readonly section = signal<string | null>(null);
  protected readonly libelle = signal('');
  /** Le solde du relevé saisi, pas encore enregistré. */
  protected readonly soldeSaisi = signal('');

  protected readonly au = computed(() => finDeMois(this.mois()));
  protected readonly refus = computed(() =>
    refusPointage(this.releveChoisi(), this.ecritureChoisie()),
  );
  protected readonly soldeReleve = computed(() => {
    const brut = this.soldeSaisi().replace(/\s/g, '').replace(',', '.');
    if (!brut) return null;
    const n = Number(brut);
    return Number.isFinite(n) ? n : null;
  });
  /** L'écart avec le solde saisi (ou celui de l'état enregistré). */
  protected readonly ecart = computed(() => {
    const c = this.etat()?.calcul;
    if (!c) return null;
    const saisi = this.soldeReleve();
    if (saisi !== null) return Math.round((saisi - c.soldeReleveAttendu) * 100) / 100;
    return this.etat()?.enregistre?.ecart ?? null;
  });

  ngOnInit(): void {
    const q = this.route.snapshot.queryParamMap;
    const mois = q.get('mois');
    if (mois && /^\d{4}-\d{2}$/.test(mois)) this.mois.set(mois);
    this.api
      .sections()
      .subscribe({ next: (s) => this.sections.set(s.filter((x) => x.statut === 'actif')) });
    this.api.comptesRapprochement().subscribe({
      next: (comptes) => {
        this.comptes.set(comptes);
        const voulu = q.get('compte');
        const choisi =
          comptes.find((c) => c.id === voulu) ??
          comptes.find((c) => c.actif && c.compte) ??
          comptes[0];
        this.compteId.set(choisi?.id ?? null);
        this.loading.set(false);
        this.charger();
      },
      error: (error: unknown) => {
        this.loading.set(false);
        this.notify.error(error, 'Impossible de charger les comptes bancaires');
      },
    });
  }

  aDesModifications(): boolean {
    return (
      (this.aComptabiliser() !== null && !!this.contrepartie()) ||
      (this.soldeSaisi().trim() !== '' &&
        this.soldeReleve() !== this.etat()?.enregistre?.soldeReleve)
    );
  }

  protected choisirCompte(id: string): void {
    this.compteId.set(id);
    this.charger();
  }

  protected changerMois(evenement: Event): void {
    const valeur = (evenement.target as HTMLInputElement).value;
    if (!valeur) return;
    this.mois.set(valeur);
    this.charger();
  }

  protected choisirReleve(l: LigneReleveCompta): void {
    this.releveChoisi.set(this.releveChoisi()?.id === l.id ? null : l);
  }

  protected choisirEcriture(e: EcritureBanque): void {
    this.ecritureChoisie.set(this.ecritureChoisie()?.id === e.id ? null : e);
  }

  protected saisirSolde(evenement: Event): void {
    this.soldeSaisi.set((evenement.target as HTMLInputElement).value);
  }

  protected saisirLibelle(evenement: Event): void {
    this.libelle.set((evenement.target as HTMLInputElement).value);
  }

  protected automatique(): void {
    const id = this.compteId();
    if (!id) return;
    this.occupe.set(true);
    this.api.pointageAutomatique(id, this.au()).subscribe({
      next: (r) => {
        this.occupe.set(false);
        if (r.pointees === 0)
          this.notify.info('Rien à pointer automatiquement : le reste est ambigu ou manque');
        else
          this.notify.success(`${r.pointees} ligne${r.pointees > 1 ? 's pointées' : ' pointée'}`);
        this.charger();
      },
      error: (error: unknown) => this.echec(error, 'Pointage automatique impossible'),
    });
  }

  protected pointer(): void {
    const r = this.releveChoisi();
    const e = this.ecritureChoisie();
    if (!r || !e || this.refus()) return;
    this.occupe.set(true);
    this.api.pointer(r.id, e.id).subscribe({
      next: () => {
        this.occupe.set(false);
        this.notify.success('Ligne pointée');
        this.charger();
      },
      error: (error: unknown) => this.echec(error, 'Pointage impossible'),
    });
  }

  protected depointer(releve: LigneReleveCompta): void {
    this.occupe.set(true);
    this.api.depointer(releve.id).subscribe({
      next: () => {
        this.occupe.set(false);
        this.notify.success('Pointage défait : les deux lignes reviennent en suspens');
        this.charger();
      },
      error: (error: unknown) => this.echec(error, 'Dépointage impossible'),
    });
  }

  protected ouvrirComptabilisation(l: LigneReleveCompta): void {
    this.aComptabiliser.set(l);
    this.contrepartie.set(null);
    this.section.set(null);
    this.libelle.set(l.libelle);
  }

  protected fermerComptabilisation(): void {
    this.aComptabiliser.set(null);
    this.contrepartie.set(null);
  }

  protected comptabiliser(): void {
    const l = this.aComptabiliser();
    const compte = this.contrepartie();
    if (!l || !compte) return;
    this.occupe.set(true);
    this.api
      .comptabiliserReleve(l.id, {
        compteNumero: compte,
        sectionCode: this.section(),
        libelle: this.libelle().trim() || null,
      })
      .subscribe({
        next: (r) => {
          this.occupe.set(false);
          this.fermerComptabilisation();
          this.notify.success(`Pièce ${r.numero} validée et pointée`);
          this.charger();
        },
        error: (error: unknown) => this.echec(error, 'Comptabilisation impossible'),
      });
  }

  protected enregistrer(): void {
    const id = this.compteId();
    const solde = this.soldeReleve();
    if (!id || solde === null) return;
    this.occupe.set(true);
    this.api.enregistrerEtatRapprochement(id, this.au(), solde).subscribe({
      next: (e) => {
        this.occupe.set(false);
        this.soldeSaisi.set('');
        if (e.ecart === 0) this.notify.success('État enregistré : le compte est rapproché');
        else
          this.notify.info(
            `État enregistré avec un écart de ${montantEtat(e.ecart, false)} F à expliquer`,
          );
        this.charger();
      },
      error: (error: unknown) => this.echec(error, 'Enregistrement impossible'),
    });
  }

  protected telecharger(id: string, au: string): void {
    this.api.pdfEtatRapprochement(id).subscribe({
      next: (blob) =>
        downloadBlob(blob, `rapprochement-${this.compteChoisi()?.code ?? ''}-${au}.pdf`),
      error: (error: unknown) => this.notify.error(error, 'PDF impossible'),
    });
  }

  protected compteChoisi(): CompteRapprochement | null {
    return this.comptes().find((c) => c.id === this.compteId()) ?? null;
  }

  private charger(): void {
    const id = this.compteId();
    if (!id) return;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { compte: id, mois: this.mois() },
      replaceUrl: true,
    });
    this.lecture.set(true);
    this.api.etatRapprochement(id, this.au()).subscribe({
      next: (etat) => {
        this.lecture.set(false);
        this.etat.set(etat);
        // Ce qui a été pointé ou comptabilisé entre-temps quitte la sélection.
        const releve = new Set(etat.releve.map((l) => l.id));
        const ecritures = new Set(etat.ecritures.map((e) => e.id));
        if (!releve.has(this.releveChoisi()?.id ?? '')) this.releveChoisi.set(null);
        if (!ecritures.has(this.ecritureChoisie()?.id ?? '')) this.ecritureChoisie.set(null);
        if (!releve.has(this.aComptabiliser()?.id ?? '')) this.aComptabiliser.set(null);
      },
      error: (error: unknown) => {
        this.lecture.set(false);
        this.notify.error(error, 'Impossible de charger le rapprochement');
      },
    });
  }

  private echec(error: unknown, message: string): void {
    this.occupe.set(false);
    this.notify.error(error, message);
  }
}
