import { Component, OnInit, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import type { Observable } from 'rxjs';
import {
  type Page,
  type PouvoirAutorisation,
  type ReversementLoyer,
  type SituationLoyers,
  type SituationsLoyers,
  TresorerieApiService,
  peutAutoriserMontant,
} from '../../core/services/api/tresorerie-api.service';
import { SessionService } from '../../core/services/session.service';
import { JustificationDialog } from '../../shared/dialogs/justification-dialog';
import { NotificationService } from '../../shared/services/notification.service';
import { Pagination } from '../../shared/components/pagination/pagination';
import { fcfa } from './finances-utils';
import {
  MODES_PAIEMENT,
  aujourdhuiIso,
  dateFr,
  libelleMode,
  nomPersonne,
  selectionnerFichier,
} from './finances-outils';
import { FormDialog } from './form-dialog';

const STATUTS: Record<string, { label: string; ton: string }> = {
  en_attente: { label: 'À autoriser', ton: 'warning' },
  autorise: { label: 'Autorisé : à payer', ton: 'primary' },
  paye: { label: 'Payé', ton: 'success' },
  rejete: { label: 'Rejeté', ton: 'red' },
};

/**
 * Gestion locative : MTM encaisse les loyers et les séjours des biens qu'on lui confie, retient ses honoraires de
 * gestion (au taux de chaque bien, TVA comprise), et reverse le reste au propriétaire. Chaque reversement est demandé,
 * autorisé par une autre personne, puis payé avec sa preuve ; le paiement passe en comptabilité.
 */
@Component({
  selector: 'app-reversements-loyers',
  standalone: true,
  imports: [Pagination, MatButtonModule, RouterLink],
  styleUrl: './finances-pages.scss',
  template: `
    @if (situation(); as s) {
      <section class="tuiles" aria-label="Totaux des loyers">
        <article class="tuile">
          <span>Loyers et séjours encaissés</span>
          <strong>{{ fcfa(s.totaux.encaisse) }}</strong>
          <small>Pour le compte des propriétaires</small>
        </article>
        <article class="tuile">
          <span>Honoraires de gestion</span>
          <strong>{{ fcfa(s.totaux.honoraires) }}</strong>
          <small>{{ s.tauxTva > 0 ? 'TVA de ' + s.tauxTva + ' % comprise' : 'Sans TVA' }}</small>
        </article>
        @if (s.totaux.frais > 0) {
          <article class="tuile">
            <span>Frais avancés par MTM</span>
            <strong>{{ fcfa(s.totaux.frais) }}</strong>
            <small>Déduits des reversements</small>
          </article>
        }
        <article class="tuile">
          <span>Déjà reversé</span>
          <strong>{{ fcfa(s.totaux.reverse) }}</strong>
        </article>
        <article class="tuile" [class.tuile--attention]="s.totaux.disponible > 0">
          <span>À reverser</span>
          <strong>{{ fcfa(s.totaux.disponible) }}</strong>
          <small>Hors demandes en cours ({{ fcfa(s.totaux.enCours) }})</small>
        </article>
      </section>

      @if (s.proprietaires.length === 0) {
        <section class="page-card">
          <p class="vide">Aucun propriétaire n’a de bien en gestion locative.</p>
        </section>
      } @else {
        <section class="page-card">
          <h2>Par propriétaire</h2>
          <div class="tableau-defilant">
            <table>
              <thead>
                <tr>
                  <th>Propriétaire</th>
                  <th class="nombre">Encaissé</th>
                  <th class="nombre">Honoraires</th>
                  <th class="nombre">Frais avancés</th>
                  <th class="nombre">Lui revient</th>
                  <th class="nombre">Reversé</th>
                  <th class="nombre">En cours</th>
                  <th class="nombre">À reverser</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                @for (p of s.proprietaires; track p.proprietaireId) {
                  <tr>
                    <td>
                      <a [routerLink]="['/proprietaires', p.proprietaireId]">{{
                        p.proprietaire
                      }}</a>
                      <br /><span class="meta">{{ p.matricule }} · {{ p.biens }} bien(s)</span>
                    </td>
                    <td class="nombre">{{ fcfa(p.encaisse) }}</td>
                    <td class="nombre">{{ fcfa(p.honoraires) }}</td>
                    <td class="nombre">{{ p.frais > 0 ? '− ' + fcfa(p.frais) : '—' }}</td>
                    <td class="nombre">{{ fcfa(p.du) }}</td>
                    <td class="nombre">{{ fcfa(p.reverse) }}</td>
                    <td class="nombre">{{ fcfa(p.enCours) }}</td>
                    <td class="nombre">
                      <strong>{{ fcfa(p.disponible) }}</strong>
                    </td>
                    <td>
                      @if (peutCreer && p.disponible > 0) {
                        <button mat-stroked-button type="button" (click)="demander(p)">
                          Reverser
                        </button>
                      }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          <p class="aide">
            Ce qui revient au propriétaire : les loyers validés et les règlements de séjours de ses
            biens, moins les honoraires de gestion de MTM au taux de chaque bien, avec la TVA réglée
            en comptabilité (règle « Honoraires de gestion »), et moins les frais que MTM a avancés
            pour lui (saisie « Frais avancés pour un propriétaire »). Les charges communes d’une
            propriété ne sont pas déduites ici : ajustez le montant demandé.
          </p>
        </section>
      }
    } @else {
      <div class="skeleton" style="height: 220px"></div>
    }

    <section class="page-card">
      <h2>Reversements de loyers</h2>
      <div class="filtres">
        @for (f of filtres; track f.code) {
          <button
            mat-stroked-button
            type="button"
            [color]="statut() === f.code ? 'primary' : undefined"
            (click)="filtrer(f.code)"
          >
            {{ f.label }}
          </button>
        }
      </div>
      @if (liste(); as l) {
        @if (l.items.length === 0) {
          <p class="vide">Aucun reversement de loyers dans cette catégorie.</p>
        } @else {
          <ul class="liste">
            @for (r of l.items; track r.id) {
              <li class="element">
                <div class="element__principal">
                  <strong>Reversement à {{ nom(r.proprietaire) }} · {{ r.numero }}</strong>
                  <span class="meta"
                    >Demandé le {{ dateFr(r.createdAt) }} par {{ nom(r.createdBy) }}</span
                  >
                  <span class="meta">{{ r.motif }}</span>
                  @if (r.autorisePar) {
                    <span class="meta">
                      Autorisé par {{ nom(r.autorisePar) }}
                      @if (r.motifAutorisation) {
                        : {{ r.motifAutorisation }}
                      }
                    </span>
                  }
                  @if (r.statut === 'paye') {
                    <span class="meta">
                      Payé le {{ dateFr(r.datePaiement) }} par {{ nom(r.payePar) }} ·
                      {{ libelleMode(r.modePaiement) }} · réf. {{ r.reference }}
                    </span>
                  }
                  @if (r.motifRejet) {
                    <span class="meta">Rejeté : {{ r.motifRejet }}</span>
                  }
                  @if (r.justificatifUrl) {
                    <span class="meta"
                      ><a [href]="r.justificatifUrl" target="_blank" rel="noopener"
                        >Preuve de paiement</a
                      ></span
                    >
                  }
                </div>
                <div class="element__droite">
                  <span class="montant">{{ fcfa(r.montant) }}</span>
                  <span [class]="'mtm-badge mtm-badge--' + etat(r.statut).ton">{{
                    etat(r.statut).label
                  }}</span>
                  <div class="actions">
                    @if (r.statut === 'en_attente' && r.createdById !== moi && peutAutoriserCe(r)) {
                      <button mat-flat-button color="primary" type="button" (click)="autoriser(r)">
                        Autoriser
                      </button>
                    }
                    @if ((r.statut === 'en_attente' || r.statut === 'autorise') && peutValider) {
                      <button mat-stroked-button type="button" (click)="rejeter(r)">Rejeter</button>
                    }
                    @if ((r.statut === 'en_attente' || r.statut === 'autorise') && peutPayer) {
                      <button mat-button type="button" (click)="joindre(r)">
                        {{ r.justificatifUrl ? 'Remplacer la preuve' : 'Joindre la preuve' }}
                      </button>
                    }
                    @if (r.statut === 'autorise' && peutPayer) {
                      <button
                        mat-flat-button
                        color="primary"
                        type="button"
                        (click)="payer(r)"
                        [disabled]="!r.justificatifUrl"
                      >
                        Enregistrer le paiement
                      </button>
                    }
                  </div>
                </div>
              </li>
            }
          </ul>
          <app-pagination
            [page]="page()"
            [pageSize]="pageSize()"
            [total]="l.total"
            nom="reversement"
            (pageChange)="allerPage($event)"
            (pageSizeChange)="changerTaille($event)"
          />
        }
      } @else {
        <div class="skeleton" style="height: 180px"></div>
      }
      <p class="aide">
        Demandé, autorisé par la Direction (ou un délégué habilité), puis payé avec sa preuve. Le
        paiement devient une pièce comptable qui débite le compte du propriétaire : à jour, son
        compte revient à zéro.
      </p>
    </section>
  `,
})
export class ReversementsLoyers implements OnInit {
  private readonly api = inject(TresorerieApiService);
  private readonly dialog = inject(MatDialog);
  private readonly notify = inject(NotificationService);
  private readonly session = inject(SessionService);

  /** Pour ne montrer qu'un propriétaire (lien depuis sa fiche). */
  readonly proprietaireId = input<string | null>(null);

  protected readonly peutCreer = this.session.hasPermission('finances:creer');
  protected readonly peutValider = this.session.hasPermission('finances:valider');
  protected readonly peutPayer = this.session.hasPermission('finances:payer');
  protected readonly moi = this.session.user()?.id;

  protected readonly situation = signal<SituationsLoyers | null>(null);
  protected readonly liste = signal<Page<ReversementLoyer> | null>(null);
  protected readonly page = signal(1);
  protected readonly pageSize = signal(25);
  protected readonly statut = signal('en_attente');
  protected readonly pouvoir = signal<PouvoirAutorisation | null>(null);

  protected readonly filtres = [
    { code: 'en_attente', label: 'À autoriser' },
    { code: 'autorise', label: 'À payer' },
    { code: 'paye', label: 'Payés' },
    { code: 'rejete', label: 'Rejetés' },
    { code: '', label: 'Tous' },
  ];

  protected fcfa = fcfa;
  protected dateFr = dateFr;
  protected nom = nomPersonne;
  protected libelleMode = libelleMode;
  protected etat = (code: string) => STATUTS[code] ?? { label: code, ton: 'neutral' };

  ngOnInit(): void {
    this.api.monPouvoir().subscribe({ next: (p) => this.pouvoir.set(p) });
    this.recharger();
  }

  protected filtrer(statut: string): void {
    this.statut.set(statut);
    this.page.set(1);
    this.chargerListe();
  }

  protected peutAutoriserCe(r: ReversementLoyer): boolean {
    return peutAutoriserMontant(this.pouvoir(), r.montant);
  }

  protected demander(p: SituationLoyers): void {
    FormDialog.ouvrir(this.dialog, {
      titre: 'Demander un reversement de loyers',
      description: `${p.proprietaire} — il lui revient ${fcfa(p.disponible)}.`,
      confirmer: 'Envoyer pour autorisation',
      champs: [
        {
          cle: 'montant',
          label: 'Montant (FCFA)',
          type: 'number',
          requis: true,
          min: 1,
          max: p.disponible,
          valeur: p.disponible,
        },
        {
          cle: 'motif',
          label: 'Motif',
          type: 'textarea',
          requis: true,
          minLength: 3,
          aide: 'Par exemple : loyers de novembre',
        },
      ],
    }).subscribe((v) => {
      if (!v) return;
      this.executer(
        this.api.creerReversementLoyer({
          proprietaireId: p.proprietaireId,
          montant: v['montant'] as number,
          motif: v['motif'] as string,
        }),
        'Demande envoyée : elle attend l’autorisation',
        'Demande impossible',
      );
    });
  }

  protected autoriser(r: ReversementLoyer): void {
    FormDialog.ouvrir(this.dialog, {
      titre: 'Autoriser le reversement',
      description: `${fcfa(r.montant)} à ${nomPersonne(r.proprietaire)} — ${r.motif}`,
      confirmer: 'Autoriser',
      champs: [
        { cle: 'motif', label: 'Motif de l’autorisation', type: 'textarea', aide: 'Facultatif' },
      ],
    }).subscribe((v) => {
      if (!v) return;
      this.executer(
        this.api.autoriserReversementLoyer(r.id, v['motif'] as string | undefined),
        'Reversement autorisé',
        'Autorisation impossible',
      );
    });
  }

  protected rejeter(r: ReversementLoyer): void {
    JustificationDialog.ask(this.dialog, {
      title: 'Rejeter le reversement',
      description: `La demande de ${nomPersonne(r.createdBy)} sera close avec votre motif.`,
      confirmLabel: 'Rejeter',
    }).subscribe((motif) => {
      if (!motif) return;
      this.executer(
        this.api.rejeterReversementLoyer(r.id, motif),
        'Reversement rejeté',
        'Rejet impossible',
      );
    });
  }

  protected async joindre(r: ReversementLoyer): Promise<void> {
    const { file, erreur } = await selectionnerFichier();
    if (erreur) this.notify.error(erreur);
    if (!file) return;
    this.executer(
      this.api.joindreReversementLoyer(r.id, file),
      'Preuve jointe',
      'Envoi impossible',
    );
  }

  protected payer(r: ReversementLoyer): void {
    FormDialog.ouvrir(this.dialog, {
      titre: 'Enregistrer le paiement',
      description: `${fcfa(r.montant)} à ${nomPersonne(r.proprietaire)}. La preuve du paiement est déjà jointe. Le moyen de paiement désigne la caisse ou la banque de la pièce comptable.`,
      confirmer: 'Enregistrer comme payé',
      champs: [
        {
          cle: 'modePaiement',
          label: 'Moyen de paiement',
          type: 'select',
          requis: true,
          options: MODES_PAIEMENT,
          valeur: 'virement',
        },
        { cle: 'reference', label: 'Référence de la transaction', requis: true },
        {
          cle: 'datePaiement',
          label: 'Date du paiement',
          type: 'date',
          requis: true,
          valeur: aujourdhuiIso(),
        },
      ],
    }).subscribe((v) => {
      if (!v) return;
      this.executer(
        this.api.payerReversementLoyer(r.id, {
          modePaiement: v['modePaiement'] as string,
          reference: v['reference'] as string,
          datePaiement: v['datePaiement'] as string,
        }),
        'Paiement enregistré',
        'Enregistrement impossible',
      );
    });
  }

  protected allerPage(page: number): void {
    this.page.set(page);
    this.chargerListe();
  }

  protected changerTaille(taille: number): void {
    this.pageSize.set(taille);
    this.page.set(1);
    this.chargerListe();
  }

  private recharger(): void {
    this.api.situationsLoyers(this.proprietaireId() ?? undefined).subscribe({
      next: (s) => this.situation.set(s),
      error: (e: unknown) => this.notify.error(e, 'Impossible de charger la situation des loyers'),
    });
    this.chargerListe();
  }

  private chargerListe(): void {
    this.api
      .reversementsLoyers({
        statut: this.statut(),
        proprietaireId: this.proprietaireId() ?? undefined,
        page: this.page(),
        pageSize: this.pageSize(),
      })
      .subscribe({
        next: (l) => {
          if (l.items.length === 0 && l.total > 0 && l.page > 1) {
            this.page.set(Math.ceil(l.total / l.pageSize));
            this.chargerListe();
            return;
          }
          this.page.set(l.page);
          this.liste.set(l);
        },
        error: (e: unknown) =>
          this.notify.error(e, 'Impossible de charger les reversements de loyers'),
      });
  }

  private executer<T>(obs: Observable<T>, succes: string, echec: string): void {
    obs.subscribe({
      next: () => {
        this.notify.success(succes);
        this.recharger();
      },
      error: (e: unknown) => this.notify.error(e, echec),
    });
  }
}
