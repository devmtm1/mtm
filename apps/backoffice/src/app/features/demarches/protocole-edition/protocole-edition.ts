import {
  Component,
  Directive,
  ElementRef,
  Injector,
  OnInit,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChildren,
} from '@angular/core';
import { DatePipe } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatTooltipModule } from '@angular/material/tooltip';
import {
  LucideArrowLeft,
  LucideCirclePlus,
  LucideRotateCcw,
  LucideSave,
  LucideTrash2,
  LucideTriangleAlert,
} from '@lucide/angular';
import {
  DemarchesApiService,
  type BlocProtocole,
  type TexteProtocole,
} from '../../../core/services/api/demarches-api.service';
import type { AvecModifications } from '../../../core/guards/modifications-non-enregistrees.guard';
import { ConfirmService } from '../../../shared/dialogs/confirm-dialog';
import { NotificationService } from '../../../shared/services/notification.service';

/**
 * Une zone de texte à la hauteur de son contenu, recalculée à l'affichage et à chaque frappe : aucune ligne coupée.
 * (L'ajustement du CDK suppose des zones sans marge intérieure, ce que la feuille n'est pas.)
 */
@Directive({
  selector: 'textarea[appHauteurAuto]',
  standalone: true,
  host: { '(input)': 'ajuster()' },
})
export class HauteurAutoDirective {
  private readonly element = inject<ElementRef<HTMLTextAreaElement>>(ElementRef);

  ajuster(): void {
    const zone = this.element.nativeElement;
    zone.style.height = 'auto';
    const bordures = zone.offsetHeight - zone.clientHeight;
    zone.style.height = `${zone.scrollHeight + bordures}px`;
  }
}

/** Un bloc en cours de modification : un identifiant stable pour l'affichage, et le texte des listes en lignes. */
type BlocEdition = BlocProtocole & { cle: number; lignesPuces?: string };

let compteur = 0;
const versEdition = (bloc: BlocProtocole): BlocEdition =>
  bloc.type === 'puces'
    ? { ...bloc, cle: ++compteur, lignesPuces: bloc.elements.join('\n') }
    : bloc.type === 'tableau'
      ? { ...bloc, cle: ++compteur, colonnes: bloc.colonnes.map((c) => ({ ...c })), lignes: bloc.lignes.map((l) => [...l]) }
      : { ...bloc, cle: ++compteur };

/** Le bloc tel que l'API l'attend : sans l'identifiant d'affichage, la liste découpée en éléments non vides. */
export function versApi(bloc: BlocEdition): BlocProtocole {
  if (bloc.type === 'puces') {
    return {
      type: 'puces',
      elements: (bloc.lignesPuces ?? '')
        .split('\n')
        .map((ligne) => ligne.trim())
        .filter(Boolean),
    };
  }
  const reste: Partial<BlocEdition> = { ...bloc };
  delete reste.cle;
  delete reste.lignesPuces;
  return reste as BlocProtocole;
}

/**
 * Modifier le protocole dans le back-office, article par article : titres, paragraphes, listes et tableaux. À
 * l'enregistrement, l'API génère une nouvelle version du protocole (PDF et Word) dans les pièces de la mission ; elle
 * se publie ensuite au client comme toute pièce.
 */
@Component({
  selector: 'app-protocole-edition',
  standalone: true,
  imports: [
    DatePipe,
    RouterLink,
    HauteurAutoDirective,
    MatButtonModule,
    MatTooltipModule,
    LucideArrowLeft,
    LucideCirclePlus,
    LucideRotateCcw,
    LucideSave,
    LucideTrash2,
    LucideTriangleAlert,
  ],
  template: `
    <section class="edition">
      <a class="back-link" [routerLink]="['/demarches/missions', missionId]" [queryParams]="{ onglet: 'pieces' }">
        <svg lucideArrowLeft aria-hidden="true"></svg>Retour aux pièces de la mission
      </a>
      <header class="page-header">
        <div>
          <p class="eyebrow">Protocole de prestation</p>
          <h1 class="page-header__title">Modifier le protocole</h1>
          <p class="page-header__subtitle">
            Modifiez le texte article par article. À l’enregistrement, une nouvelle version (PDF et Word) est créée dans les
            pièces de la mission ; rendez-la ensuite visible au client.
          </p>
        </div>
      </header>

      @if (texte()?.modifie) {
        <p class="bandeau">
          <svg lucideTriangleAlert aria-hidden="true"></svg>
          <span>
            Texte modifié à la main{{ texte()?.modifieLe ? ' le ' + (texte()?.modifieLe | date: 'dd/MM/yyyy à HH:mm') : '' }}.
            Les changements faits ensuite sur la fiche (prix, dates, client…) ne s’y reportent plus.
          </span>
          <button mat-stroked-button type="button" (click)="repartirDeLaFiche()" [disabled]="occupe()">
            <svg class="btn-icon" lucideRotateCcw aria-hidden="true"></svg>Repartir du texte de la fiche
          </button>
        </p>
      }

      @if (erreur()) {
        <div class="empty-state">
          <svg lucideTriangleAlert aria-hidden="true"></svg>
          <h3>Le texte du protocole ne se charge pas</h3>
          <p>{{ erreur() }}</p>
        </div>
      } @else if (!blocs().length) {
        <div class="feuille skeleton" aria-busy="true"></div>
      } @else {
        <div class="feuille">
          @for (bloc of blocs(); track bloc.cle; let i = $index) {
            <div class="bloc" [class]="'bloc bloc--' + bloc.type">
              @switch (bloc.type) {
                @case ('titre') {
                  <input class="champ champ--titre" [value]="bloc.texte" (input)="modifier(bloc, 'texte', $event)" aria-label="Titre" />
                }
                @case ('sousTitre') {
                  <input class="champ champ--sous-titre" [value]="bloc.texte" (input)="modifier(bloc, 'texte', $event)" aria-label="Sous-titre" />
                }
                @case ('article') {
                  <input class="champ champ--article" [value]="bloc.titre" (input)="modifier(bloc, 'titre', $event)" aria-label="Titre de l’article" />
                }
                @case ('texte') {
                  <textarea
                    class="champ champ--texte"
                    [class.champ--gras]="bloc.gras"
                    appHauteurAuto
                    [value]="bloc.texte"
                    (input)="modifier(bloc, 'texte', $event)"
                    aria-label="Paragraphe"
                  ></textarea>
                }
                @case ('puces') {
                  <textarea
                    class="champ champ--texte champ--puces"
                    appHauteurAuto
                    [value]="bloc.lignesPuces ?? ''"
                    (input)="modifier(bloc, 'lignesPuces', $event)"
                    aria-label="Liste, un élément par ligne"
                  ></textarea>
                  <small class="aide">Liste : un élément par ligne.</small>
                }
                @case ('tableau') {
                  @if (bloc.titre !== undefined) {
                    <input class="champ champ--article" [value]="bloc.titre" (input)="modifier(bloc, 'titre', $event)" aria-label="Titre du tableau" />
                  }
                  <div class="tableau-defile">
                    <table class="tableau">
                      <thead>
                        <tr>
                          @for (colonne of bloc.colonnes; track $index) {
                            <th>{{ colonne.label }}</th>
                          }
                          <th class="tableau__actions"><span class="sr-only">Actions</span></th>
                        </tr>
                      </thead>
                      <tbody>
                        @for (ligne of bloc.lignes; track $index; let l = $index) {
                          <tr>
                            @for (cellule of ligne; track $index; let c = $index) {
                              <td>
                                <textarea
                                  class="cellule"
                                  appHauteurAuto
                                  [value]="cellule"
                                  (input)="modifierCellule(bloc, l, c, $event)"
                                  [attr.aria-label]="bloc.colonnes[c].label + ', ligne ' + (l + 1)"
                                ></textarea>
                              </td>
                            }
                            <td class="tableau__actions">
                              @if (bloc.lignes.length > 1) {
                                <button type="button" class="icone" (click)="retirerLigne(bloc, l)" matTooltip="Retirer cette ligne" aria-label="Retirer cette ligne">
                                  <svg lucideTrash2 aria-hidden="true"></svg>
                                </button>
                              }
                            </td>
                          </tr>
                        }
                      </tbody>
                    </table>
                  </div>
                  @if (bloc.colonnes[0]?.label !== 'Référence du protocole') {
                    <button mat-button type="button" class="ajout-ligne" (click)="ajouterLigne(bloc)">
                      <svg class="btn-icon" lucideCirclePlus aria-hidden="true"></svg>Ajouter une ligne
                    </button>
                  }
                }
              }
              @if (bloc.type !== 'titre' && bloc.type !== 'sousTitre') {
                <span class="bloc__actions">
                  <button type="button" class="icone" (click)="ajouterParagraphe(i)" matTooltip="Ajouter un paragraphe dessous" aria-label="Ajouter un paragraphe dessous">
                    <svg lucideCirclePlus aria-hidden="true"></svg>
                  </button>
                  <button type="button" class="icone icone--danger" (click)="supprimer(i)" matTooltip="Supprimer ce bloc" aria-label="Supprimer ce bloc">
                    <svg lucideTrash2 aria-hidden="true"></svg>
                  </button>
                </span>
              }
            </div>
          }
        </div>
      }

      <div class="actions">
        <a mat-button [routerLink]="['/demarches/missions', missionId]" [queryParams]="{ onglet: 'pieces' }">Annuler</a>
        <button mat-flat-button color="primary" type="button" (click)="enregistrer()" [disabled]="occupe() || !blocs().length">
          <svg class="btn-icon" lucideSave aria-hidden="true"></svg>{{ occupe() ? 'Création de la version…' : 'Enregistrer et créer la nouvelle version' }}
        </button>
      </div>
    </section>
  `,
  styles: `
    .edition { display: grid; gap: 16px; }
    .back-link { justify-self: start; }
    .bandeau {
      display: flex; flex-wrap: wrap; align-items: center; gap: 10px 14px; margin: 0; padding: 12px 14px;
      border: 1px solid var(--mtm-border); border-left: 4px solid var(--mtm-warning); border-radius: var(--mtm-radius-md);
      background: var(--mtm-warning-bg); font-size: var(--mtm-fs-sm);
    }
    .bandeau > svg { width: 18px; height: 18px; color: var(--mtm-warning); flex: none; }
    .bandeau > span { flex: 1 1 320px; }
    /* Une feuille blanche, comme le document : on voit ce qu'on modifie. */
    .feuille {
      display: grid; gap: 6px; width: min(100%, 860px); justify-self: center; padding: 40px 48px;
      border: 1px solid var(--mtm-border); border-radius: var(--mtm-radius-lg); background: #fff; box-shadow: var(--mtm-shadow-card);
    }
    .feuille.skeleton { height: 70vh; }
    .bloc { position: relative; display: grid; gap: 4px; padding: 2px 64px 2px 0; }
    .bloc--article { margin-top: 12px; }
    .bloc--tableau { margin: 6px 0 10px; }
    .bloc__actions { position: absolute; top: 2px; right: 0; display: flex; gap: 2px; opacity: 0.35; transition: opacity 0.15s; }
    .bloc:hover .bloc__actions, .bloc:focus-within .bloc__actions { opacity: 1; }
    .champ {
      width: 100%; padding: 6px 8px; border: 1px solid transparent; border-radius: var(--mtm-radius-sm);
      background: transparent; color: #1f2937; font: inherit; font-size: 14px; line-height: 1.55; resize: none;
      field-sizing: content;
    }
    .champ:hover { border-color: var(--mtm-border); }
    .champ:focus { outline: none; border-color: var(--mtm-primary); background: var(--mtm-primary-subtle); }
    .champ--titre { font-size: 20px; font-weight: 700; color: #233d5b; }
    .champ--sous-titre { font-size: 13px; font-weight: 700; color: #b52c36; text-transform: uppercase; }
    .champ--article { font-size: 15px; font-weight: 700; color: #1a4974; }
    .champ--texte { text-align: justify; }
    .champ--gras { font-weight: 700; }
    .aide { color: var(--mtm-text-muted); font-size: var(--mtm-fs-xs); padding-left: 8px; }
    .tableau-defile { overflow-x: auto; }
    .tableau { width: 100%; border-collapse: collapse; font-size: 13px; }
    .tableau th { padding: 6px 8px; background: #1a4974; color: #fff; text-align: left; font-weight: 600; }
    .tableau td { padding: 0; border: 1px solid #c9d3dd; vertical-align: top; }
    .tableau__actions { width: 34px; border: 0 !important; background: transparent !important; }
    .cellule { width: 100%; min-width: 120px; padding: 6px 8px; border: 0; background: transparent; font: inherit; resize: none; field-sizing: content; }
    .cellule:focus { outline: 2px solid var(--mtm-primary); outline-offset: -2px; background: var(--mtm-primary-subtle); }
    .ajout-ligne { justify-self: start; }
    .icone {
      display: grid; place-items: center; width: 28px; height: 28px; border: 0; border-radius: var(--mtm-radius-pill);
      background: transparent; color: var(--mtm-text-muted); cursor: pointer;
    }
    .icone:hover { background: var(--mtm-bg-hover); color: var(--mtm-primary); }
    .icone--danger:hover { color: var(--mtm-error); }
    .icone svg { width: 16px; height: 16px; }
    .actions {
      position: sticky; bottom: 0; z-index: 2; display: flex; justify-content: flex-end; gap: 10px; padding: 12px 0;
      background: linear-gradient(to top, var(--mtm-bg) 70%, transparent);
    }
    @media (max-width: 700px) { .feuille { padding: 20px 14px; } .bloc { padding-right: 0; } .bloc__actions { position: static; opacity: 1; } }
  `,
})
export class ProtocoleEditionPage implements OnInit, AvecModifications {
  private readonly api = inject(DemarchesApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly confirmer = inject(ConfirmService);
  private readonly notifications = inject(NotificationService);
  private readonly injector = inject(Injector);
  /** Les zones de texte prennent la hauteur de leur contenu une fois la feuille affichée : aucune ligne coupée. */
  private readonly zones = viewChildren(HauteurAutoDirective);

  protected missionId = '';
  protected readonly texte = signal<TexteProtocole | null>(null);
  protected readonly blocs = signal<BlocEdition[]>([]);
  protected readonly erreur = signal<string | null>(null);
  protected readonly occupe = signal(false);
  private readonly modifie = signal(false);
  private enregistre = false;
  protected readonly nombreBlocs = computed(() => this.blocs().length);

  ngOnInit(): void {
    this.missionId = this.route.snapshot.paramMap.get('id') ?? '';
    this.charger();
  }

  /** Quitter la page avec des modifications non enregistrées demande confirmation. */
  aDesModifications(): boolean {
    return this.modifie() && !this.enregistre;
  }

  private charger(): void {
    this.api.texteProtocole(this.missionId).subscribe({
      next: (texte) => {
        this.texte.set(texte);
        this.blocs.set(texte.blocs.map(versEdition));
        this.modifie.set(false);
        this.ajusterHauteurs();
      },
      error: () => this.erreur.set('Réessayez dans un instant. Vérifiez aussi que votre rôle permet de valider les protocoles.'),
    });
  }

  private ajusterHauteurs(): void {
    afterNextRender(() => this.zones().forEach((zone) => zone.ajuster()), {
      injector: this.injector,
    });
  }

  protected modifier(bloc: BlocEdition, champ: 'texte' | 'titre' | 'lignesPuces', evenement: Event): void {
    (bloc as Record<string, unknown>)[champ] = (evenement.target as HTMLInputElement | HTMLTextAreaElement).value;
    this.modifie.set(true);
  }

  protected modifierCellule(bloc: BlocEdition, ligne: number, colonne: number, evenement: Event): void {
    if (bloc.type !== 'tableau') return;
    bloc.lignes[ligne][colonne] = (evenement.target as HTMLTextAreaElement).value;
    this.modifie.set(true);
  }

  protected ajouterLigne(bloc: BlocEdition): void {
    if (bloc.type !== 'tableau') return;
    bloc.lignes.push(bloc.colonnes.map(() => ''));
    this.blocs.update((liste) => [...liste]);
    this.modifie.set(true);
  }

  protected retirerLigne(bloc: BlocEdition, ligne: number): void {
    if (bloc.type !== 'tableau') return;
    bloc.lignes.splice(ligne, 1);
    this.blocs.update((liste) => [...liste]);
    this.modifie.set(true);
  }

  protected ajouterParagraphe(index: number): void {
    this.blocs.update((liste) => [
      ...liste.slice(0, index + 1),
      { type: 'texte', texte: '', cle: ++compteur },
      ...liste.slice(index + 1),
    ]);
    this.modifie.set(true);
  }

  protected supprimer(index: number): void {
    this.confirmer.ask('Supprimer ce bloc du protocole ?').subscribe((oui) => {
      if (!oui) return;
      this.blocs.update((liste) => liste.filter((_, i) => i !== index));
      this.modifie.set(true);
    });
  }

  protected repartirDeLaFiche(): void {
    this.confirmer
      .ask({
        title: 'Repartir du texte de la fiche ?',
        message:
          'Le texte modifié à la main est abandonné : le protocole est de nouveau rédigé depuis la fiche de la mission. Les versions déjà générées restent dans les pièces.',
        confirmLabel: 'Repartir de la fiche',
        danger: true,
      })
      .subscribe((oui) => {
        if (!oui) return;
        this.occupe.set(true);
        this.api.reinitialiserTexteProtocole(this.missionId).subscribe({
          next: (texte) => {
            this.occupe.set(false);
            this.texte.set(texte);
            this.blocs.set(texte.blocs.map(versEdition));
            this.modifie.set(false);
            this.ajusterHauteurs();
            this.notifications.success('Le protocole reprend le texte de la fiche');
          },
          error: (erreur: unknown) => {
            this.occupe.set(false);
            this.notifications.error(erreur, 'Le texte n’a pas pu être réinitialisé');
          },
        });
      });
  }

  protected enregistrer(): void {
    if (this.occupe()) return;
    this.occupe.set(true);
    this.api.enregistrerTexteProtocole(this.missionId, this.blocs().map(versApi)).subscribe({
      next: (document) => {
        this.occupe.set(false);
        this.enregistre = true;
        this.notifications.success(`${document.title ?? 'Nouvelle version du protocole'} créée`);
        void this.router.navigate(['/demarches/missions', this.missionId], { queryParams: { onglet: 'pieces' } });
      },
      error: (erreur: unknown) => {
        this.occupe.set(false);
        this.notifications.error(erreur, 'Le protocole n’a pas pu être enregistré');
      },
    });
  }
}
