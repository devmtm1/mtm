import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { NgTemplateOutlet } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatSelectModule } from '@angular/material/select';
import {
  LucideBookOpen,
  LucideCheck,
  LucideCircleAlert,
  LucideCircleCheck,
  LucideEllipsis,
  LucideLandmark,
  LucideLink,
  LucideMoon,
  LucidePencil,
  LucidePercent,
  LucidePlus,
  LucideSettings2,
  LucideSparkles,
  LucideSun,
  LucideTag,
  LucideTags,
  LucideUsers,
  LucideWallet,
} from '@lucide/angular';
import { forkJoin, type Observable } from 'rxjs';
import {
  ACTIVITES,
  ComptabiliteApiService,
  TYPES_JOURNAL,
  TYPES_TAXE,
  type Activite,
  type ArticleComptable,
  type CodeTaxe,
  type CompteLie,
  type EtatRattachement,
  type JournalComptable,
  type RattachementCategorie,
  type RattachementCollectif,
  type RattachementTresorerie,
  type Rattachements,
  type SectionAnalytique,
  type StatutReferentiel,
  type TypeJournal,
  type TypeTaxe,
} from '../../core/services/api/comptabilite-api.service';
import { SessionService } from '../../core/services/session.service';
import { NotificationService } from '../../shared/services/notification.service';
import { ChoixCompte } from './choix-compte';
import { ParametrageMtmPanel } from './parametrage-mtm';

export type OngletParametres = 'rattachements' | 'journaux' | 'taxes' | 'sections' | 'articles';

const ONGLETS: { valeur: OngletParametres; libelle: string }[] = [
  { valeur: 'rattachements', libelle: 'À rattacher' },
  { valeur: 'journaux', libelle: 'Journaux' },
  { valeur: 'taxes', libelle: 'Taxes' },
  { valeur: 'sections', libelle: 'Analytique' },
  { valeur: 'articles', libelle: 'Articles' },
];

export const LIBELLES_ETAT: Record<EtatRattachement, string> = {
  ok: 'Rattaché',
  a_rattacher: 'À rattacher',
  compte_en_sommeil: 'Compte en sommeil',
};

const LIBELLES_TYPE_TRESORERIE: Partial<Record<string, string>> = {
  caisse: 'Caisse',
  banque: 'Banque',
  wave: 'Wave',
  orange_money: 'Orange Money',
  autre: 'Autre',
};

/** Le formulaire ouvert : quel onglet, et quel élément (null pour un nouveau). */
interface Formulaire {
  onglet: Exclude<OngletParametres, 'rattachements'>;
  id: string | null;
}

/**
 * Les paramètres qui pilotent la saisie, comme les structures de Sage 100 : le rattachement au plan des comptes de
 * trésorerie et des catégories de Finances, les journaux, les codes taxes, les sections analytiques et les articles
 * facturés. Rien ne se supprime : ce qui ne sert plus se met en sommeil.
 */
@Component({
  selector: 'app-parametres-comptables',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    NgTemplateOutlet,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatMenuModule,
    MatSelectModule,
    ChoixCompte,
    ParametrageMtmPanel,
    LucideBookOpen,
    LucideCheck,
    LucideCircleAlert,
    LucideCircleCheck,
    LucideEllipsis,
    LucideLandmark,
    LucideLink,
    LucideMoon,
    LucidePencil,
    LucidePercent,
    LucidePlus,
    LucideSettings2,
    LucideSparkles,
    LucideSun,
    LucideTag,
    LucideTags,
    LucideUsers,
    LucideWallet,
  ],
  templateUrl: './parametres-comptables.html',
  styleUrls: ['./comptabilite.scss', './parametres-comptables.scss'],
})
export class ParametresComptablesPage implements OnInit {
  private readonly api = inject(ComptabiliteApiService);
  private readonly notify = inject(NotificationService);
  private readonly session = inject(SessionService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly fb = inject(FormBuilder);

  protected readonly peutParametrer = this.session.hasPermission('comptabilite:administrer');
  protected readonly onglets = ONGLETS;
  protected readonly typesJournal = TYPES_JOURNAL;
  protected readonly typesTaxe = TYPES_TAXE;
  protected readonly activites = ACTIVITES;
  protected readonly libellesEtat = LIBELLES_ETAT;
  protected readonly typesTresorerie = LIBELLES_TYPE_TRESORERIE;

  protected readonly loading = signal(true);
  protected readonly onglet = signal<OngletParametres>('rattachements');
  protected readonly occupe = signal(false);

  protected readonly journaux = signal<JournalComptable[]>([]);
  protected readonly taxes = signal<CodeTaxe[]>([]);
  protected readonly sections = signal<SectionAnalytique[]>([]);
  protected readonly articles = signal<ArticleComptable[]>([]);
  protected readonly rattachements = signal<Rattachements | null>(null);

  // ------------------------------------------------------------ rattachements
  protected readonly seulementARattacher = signal(false);
  /** La ligne en cours de rattachement : « t:<id> » ou « c:<sens>:<catégorie> ». */
  protected readonly ligneEnCours = signal<string | null>(null);
  protected readonly compteChoisi = signal<string | null>(null);
  protected readonly sectionChoisie = signal<string | null>(null);

  protected readonly tresorerieAffichee = computed(() => {
    const lignes = this.rattachements()?.tresorerie ?? [];
    return this.seulementARattacher() ? lignes.filter((l) => l.etat !== 'ok') : lignes;
  });
  protected readonly categoriesAffichees = computed(() => {
    const lignes = this.rattachements()?.categories ?? [];
    return this.seulementARattacher() ? lignes.filter((l) => l.etat !== 'ok') : lignes;
  });
  protected readonly collectifsAffiches = computed(() => {
    const lignes = this.rattachements()?.collectifs ?? [];
    return this.seulementARattacher() ? lignes.filter((l) => l.etat !== 'ok') : lignes;
  });
  protected readonly aRattacher = computed(() => this.rattachements()?.aRattacher ?? 0);
  protected readonly journauxActifs = computed(
    () => this.journaux().filter((j) => j.statut === 'actif').length,
  );
  protected readonly taxesActives = computed(
    () => this.taxes().filter((t) => t.statut === 'actif').length,
  );
  protected readonly sectionsActives = computed(() =>
    this.sections().filter((s) => s.statut === 'actif'),
  );
  protected readonly tvaCollectees = computed(() =>
    this.taxes().filter((t) => t.type === 'tva_collectee' && t.statut === 'actif'),
  );
  /** Les journaux usuels manquent-ils ? Le bouton qui les crée ne s'affiche qu'alors. */
  protected readonly journauxUsuelsManquent = computed(() => {
    const codes = new Set(this.journaux().map((j) => j.code));
    return ['VT', 'HA', 'GL', 'OD', 'AN'].some((c) => !codes.has(c));
  });
  protected readonly sectionsUsuellesManquent = computed(() => {
    const codes = new Set(this.sections().map((s) => s.code));
    return ['VEN', 'LOC', 'SEJ', 'DEM', 'LOT', 'CON', 'STR'].some((c) => !codes.has(c));
  });

  // ------------------------------------------------------------ formulaires
  protected readonly formulaire = signal<Formulaire | null>(null);
  /** Clé qui change à chaque ouverture : recrée le champ de compte avec sa valeur de départ. */
  protected readonly cleFormulaire = computed(() => {
    const f = this.formulaire();
    return f ? `${f.onglet}:${f.id ?? 'nouveau'}` : '';
  });
  protected readonly compteFormulaire = signal<string | null>(null);
  protected readonly compteInitial = signal<CompteLie | null>(null);

  protected readonly formJournal = this.fb.nonNullable.group({
    code: ['', [Validators.required, Validators.maxLength(6)]],
    intitule: ['', [Validators.required, Validators.minLength(2)]],
    type: ['operations_diverses' as TypeJournal],
  });
  protected readonly formTaxe = this.fb.nonNullable.group({
    code: ['', [Validators.required, Validators.maxLength(10)]],
    intitule: ['', [Validators.required, Validators.minLength(2)]],
    type: ['tva_collectee' as TypeTaxe],
    taux: [null as number | null, [Validators.required, Validators.min(0), Validators.max(100)]],
  });
  protected readonly formSection = this.fb.nonNullable.group({
    code: ['', [Validators.required, Validators.maxLength(6)]],
    intitule: ['', [Validators.required, Validators.minLength(2)]],
    activite: [null as Activite | null],
  });
  protected readonly formArticle = this.fb.nonNullable.group({
    code: ['', [Validators.required, Validators.maxLength(10)]],
    intitule: ['', [Validators.required, Validators.minLength(2)]],
    taxeId: [null as string | null],
    sectionId: [null as string | null],
  });

  protected readonly typeJournal = signal<TypeJournal>('operations_diverses');
  protected readonly typeTaxe = signal<TypeTaxe>('tva_collectee');
  protected readonly racineTaxe = computed(
    () => TYPES_TAXE.find((t) => t.valeur === this.typeTaxe())?.racine ?? '44',
  );

  ngOnInit(): void {
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const demande = params.get('onglet') as OngletParametres | null;
      this.onglet.set(ONGLETS.some((o) => o.valeur === demande) ? demande! : 'rattachements');
    });
    this.formJournal.controls.type.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((t) => this.typeJournal.set(t));
    this.formTaxe.controls.type.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((t) => this.typeTaxe.set(t));
    this.charger();
  }

  protected choisirOnglet(onglet: OngletParametres): void {
    this.fermer();
    this.ligneEnCours.set(null);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { onglet: onglet === 'rattachements' ? null : onglet },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  /** Après le paramétrage MTM : tout a pu changer. */
  protected rechargerTout(): void {
    this.charger();
  }

  private charger(): void {
    forkJoin({
      journaux: this.api.journaux(),
      taxes: this.api.taxes(),
      sections: this.api.sections(),
      articles: this.api.articles(),
      rattachements: this.api.rattachements(),
    }).subscribe({
      next: (r) => {
        this.journaux.set(r.journaux);
        this.taxes.set(r.taxes);
        this.sections.set(r.sections);
        this.articles.set(r.articles);
        this.rattachements.set(r.rattachements);
        this.loading.set(false);
      },
      error: (error: unknown) => {
        this.loading.set(false);
        this.notify.error(error, 'Chargement impossible');
      },
    });
  }

  // ------------------------------------------------------------ rattachements

  protected cleTresorerie(l: RattachementTresorerie): string {
    return `t:${l.id}`;
  }

  protected cleCategorie(l: RattachementCategorie): string {
    return `c:${l.sens}:${l.categorie}`;
  }

  protected modifierLigne(cle: string, compte: CompteLie | null, sectionId: string | null = null) {
    this.ligneEnCours.set(cle);
    this.compteChoisi.set(compte?.numero ?? null);
    this.compteInitial.set(compte);
    this.sectionChoisie.set(sectionId);
  }

  protected annulerLigne(): void {
    this.ligneEnCours.set(null);
  }

  protected rattacherTresorerie(ligne: RattachementTresorerie, numero: string | null): void {
    if (!numero) return;
    this.executer(this.api.rattacherTresorerie(ligne.id, numero), (r) => {
      this.rattachements.set(r);
      this.ligneEnCours.set(null);
      const journal = r.tresorerie.find((t) => t.id === ligne.id)?.journal;
      this.notify.success(
        journal ? `${ligne.nom} suit le compte ${numero}, journal ${journal.code}` : 'Rattaché',
      );
      // Un journal a pu être créé : la liste des journaux suit.
      this.api.journaux().subscribe((j) => this.journaux.set(j));
    });
  }

  protected rattacherCollectif(ligne: RattachementCollectif, numero: string | null): void {
    if (!numero) return;
    this.executer(this.api.rattacherCollectif(ligne.type, numero), (r) => {
      this.rattachements.set(r);
      this.ligneEnCours.set(null);
      this.notify.success(`${ligne.libelle} : compte collectif ${numero}`);
    });
  }

  protected rattacherCategorie(
    ligne: RattachementCategorie,
    numero: string | null,
    sectionId: string | null,
  ): void {
    if (!numero) return;
    this.executer(
      this.api.rattacherCategorie({
        sens: ligne.sens,
        categorie: ligne.categorie,
        compteNumero: numero,
        sectionId,
      }),
      (r) => {
        this.rattachements.set(r);
        this.ligneEnCours.set(null);
        this.notify.success(`${ligne.libelle} : compte ${numero}`);
      },
    );
  }

  // ------------------------------------------------------------ formulaires

  protected ouvrir(onglet: Formulaire['onglet'], element: { id: string } | null = null): void {
    this.formulaire.set({ onglet, id: element?.id ?? null });
    this.compteFormulaire.set(null);
    this.compteInitial.set(null);
    if (onglet === 'journaux') {
      const j = element as JournalComptable | null;
      this.formJournal.reset({
        code: j?.code ?? '',
        intitule: j?.intitule ?? '',
        type: j?.type ?? 'operations_diverses',
      });
      this.typeJournal.set(j?.type ?? 'operations_diverses');
      this.compteInitial.set(j?.compte ?? null);
      this.compteFormulaire.set(j?.compte?.numero ?? null);
    } else if (onglet === 'taxes') {
      const t = element as CodeTaxe | null;
      this.formTaxe.reset({
        code: t?.code ?? '',
        intitule: t?.intitule ?? '',
        type: t?.type ?? 'tva_collectee',
        taux: t?.taux ?? null,
      });
      this.typeTaxe.set(t?.type ?? 'tva_collectee');
      this.compteInitial.set(t?.compte ?? null);
      this.compteFormulaire.set(t?.compte.numero ?? null);
    } else if (onglet === 'sections') {
      const s = element as SectionAnalytique | null;
      this.formSection.reset({
        code: s?.code ?? '',
        intitule: s?.intitule ?? '',
        activite: s?.activite ?? null,
      });
    } else {
      const a = element as ArticleComptable | null;
      this.formArticle.reset({
        code: a?.code ?? '',
        intitule: a?.intitule ?? '',
        taxeId: a?.taxe?.id ?? null,
        sectionId: a?.section?.id ?? null,
      });
      this.compteInitial.set(a?.compte ?? null);
      this.compteFormulaire.set(a?.compte.numero ?? null);
    }
    // Le code et le type d'un élément existant ne changent pas : ils servent de repère dans les écritures.
    for (const champ of [
      this.formulaireCourant()?.controls.code,
      this.formJournal.controls.type,
      this.formTaxe.controls.type,
    ]) {
      if (element) champ?.disable({ emitEvent: false });
      else champ?.enable({ emitEvent: false });
    }
  }

  protected fermer(): void {
    this.formulaire.set(null);
  }

  private formulaireCourant() {
    switch (this.formulaire()?.onglet) {
      case 'journaux':
        return this.formJournal;
      case 'taxes':
        return this.formTaxe;
      case 'sections':
        return this.formSection;
      case 'articles':
        return this.formArticle;
      default:
        return null;
    }
  }

  protected enregistrer(): void {
    const f = this.formulaire();
    const form = this.formulaireCourant();
    if (!f || !form) return;
    if (form.invalid) {
      form.markAllAsTouched();
      return;
    }
    const id = f.id;
    const compte = this.compteFormulaire();
    if (f.onglet === 'journaux') {
      const v = this.formJournal.getRawValue();
      if (v.type === 'tresorerie' && !compte) {
        this.notify.error(null, 'Choisissez le compte de classe 5 du journal');
        return;
      }
      const corps = {
        intitule: v.intitule,
        ...(v.type === 'tresorerie' && compte ? { compteNumero: compte } : {}),
      };
      this.executer(
        id
          ? this.api.modifierJournal(id, corps)
          : this.api.creerJournal({ ...corps, code: v.code, type: v.type }),
        (j) => {
          this.remplacer(this.journaux, j);
          this.fermer();
          this.notify.success(`Journal ${j.code} enregistré`);
        },
      );
    } else if (f.onglet === 'taxes') {
      const v = this.formTaxe.getRawValue();
      if (!compte) {
        this.notify.error(null, 'Choisissez le compte de classe 4 de la taxe');
        return;
      }
      const corps = { intitule: v.intitule, taux: Number(v.taux), compteNumero: compte };
      this.executer(
        id
          ? this.api.modifierTaxe(id, corps)
          : this.api.creerTaxe({ ...corps, code: v.code, type: v.type }),
        (t) => {
          this.remplacer(this.taxes, t);
          this.fermer();
          this.notify.success(`Code taxe ${t.code} enregistré`);
        },
      );
    } else if (f.onglet === 'sections') {
      const v = this.formSection.getRawValue();
      const corps = { intitule: v.intitule, activite: v.activite };
      this.executer(
        id
          ? this.api.modifierSection(id, corps)
          : this.api.creerSection({ ...corps, code: v.code }),
        (s) => {
          this.remplacer(this.sections, s);
          this.fermer();
          this.notify.success(`Section ${s.code} enregistrée`);
        },
      );
    } else {
      const v = this.formArticle.getRawValue();
      if (!compte) {
        this.notify.error(null, 'Choisissez le compte de produit (classe 7) de l’article');
        return;
      }
      const corps = {
        intitule: v.intitule,
        compteNumero: compte,
        taxeId: v.taxeId,
        sectionId: v.sectionId,
      };
      this.executer(
        id
          ? this.api.modifierArticle(id, corps)
          : this.api.creerArticle({ ...corps, code: v.code }),
        (a) => {
          this.remplacer(this.articles, a);
          this.fermer();
          this.notify.success(`Article ${a.code} enregistré`);
          // Le nombre d'articles par taxe a pu changer.
          this.api.taxes().subscribe((t) => this.taxes.set(t));
        },
      );
    }
  }

  protected changerStatut(
    onglet: Formulaire['onglet'],
    element: { id: string; code: string; statut: StatutReferentiel },
  ): void {
    const statut: StatutReferentiel = element.statut === 'actif' ? 'sommeil' : 'actif';
    const message = statut === 'sommeil' ? 'mis en sommeil' : 'réactivé';
    switch (onglet) {
      case 'journaux':
        this.executer(this.api.modifierJournal(element.id, { statut }), (j) => {
          this.remplacer(this.journaux, j);
          this.notify.success(`Journal ${j.code} ${message}`);
        });
        break;
      case 'taxes':
        this.executer(this.api.modifierTaxe(element.id, { statut }), (t) => {
          this.remplacer(this.taxes, t);
          this.notify.success(`Code taxe ${t.code} ${message}`);
        });
        break;
      case 'sections':
        this.executer(this.api.modifierSection(element.id, { statut }), (s) => {
          this.remplacer(this.sections, s);
          this.notify.success(
            `Section ${s.code} ${statut === 'sommeil' ? 'mise en sommeil' : 'réactivée'}`,
          );
        });
        break;
      case 'articles':
        this.executer(this.api.modifierArticle(element.id, { statut }), (a) => {
          this.remplacer(this.articles, a);
          this.notify.success(`Article ${a.code} ${message}`);
        });
        break;
    }
  }

  protected creerJournauxUsuels(): void {
    this.executer(this.api.creerJournauxUsuels(), (r) => {
      this.notify.success(
        r.crees > 1
          ? `${r.crees} journaux créés`
          : r.crees === 1
            ? '1 journal créé'
            : 'Rien à créer',
      );
      this.api.journaux().subscribe((j) => this.journaux.set(j));
    });
  }

  protected creerSectionsUsuelles(): void {
    this.executer(this.api.creerSectionsUsuelles(), (r) => {
      this.notify.success(
        r.crees > 1
          ? `${r.crees} sections créées`
          : r.crees === 1
            ? '1 section créée'
            : 'Rien à créer',
      );
      this.api.sections().subscribe((s) => this.sections.set(s));
    });
  }

  protected aideType(type: TypeJournal): string {
    return TYPES_JOURNAL.find((t) => t.valeur === type)?.aide ?? '';
  }

  protected tauxEnTexte(taux: number): string {
    return `${String(taux).replace('.', ',')} %`;
  }

  protected modes(ligne: RattachementTresorerie): string {
    return ligne.modes.map((m) => m.replace(/_/g, ' ')).join(', ');
  }

  private executer<T>(requete: Observable<T>, succes: (resultat: T) => void): void {
    this.occupe.set(true);
    requete.subscribe({
      next: (resultat) => {
        this.occupe.set(false);
        succes(resultat);
      },
      error: (error: unknown) => {
        this.occupe.set(false);
        this.notify.error(error, 'Enregistrement impossible');
      },
    });
  }

  private remplacer<T extends { id: string; code: string }>(
    liste: ReturnType<typeof signal<T[]>>,
    element: T,
  ): void {
    const autres = liste().filter((e) => e.id !== element.id);
    liste.set([...autres, element].sort((a, b) => a.code.localeCompare(b.code)));
  }
}
