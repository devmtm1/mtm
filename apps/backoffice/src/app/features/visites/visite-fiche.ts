import { Component, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { DatePipe } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import {
  LucideArrowLeft,
  LucideDownload,
  LucideExternalLink,
  LucideMapPin,
  LucidePencil,
  LucideTrash2,
  LucideTriangleAlert,
} from '@lucide/angular';
import {
  VisitesTerrainApiService,
  type FichierVisite,
  type OptionsVisites,
  type VisiteDetail,
} from '../../core/services/api/visites-terrain-api.service';
import { SessionService } from '../../core/services/session.service';
import { ConfirmService } from '../../shared/dialogs/confirm-dialog';
import { NotificationService } from '../../shared/services/notification.service';
import { downloadBlob } from '../../shared/utils/download';
import { VisiteFichiers, tailleLisible } from './visite-fichiers';
import { VisiteFormulaire } from './visite-formulaire';
import { LirePieceDirective } from '../../shared/directives/lire-piece.directive';

/**
 * Fiche d'une visite de terrain, sur sa propre page : l'identité de la visite, ce qui a été vu, la conclusion, puis tous les
 * fichiers (photos en galerie, vidéos lisibles sur place, rapports à ouvrir). On y modifie la visite, on y ajoute des fichiers
 * et on en tire le compte rendu PDF.
 */
@Component({
  selector: 'app-visite-fiche',
  standalone: true,
  imports: [
    LirePieceDirective,
    DatePipe,
    RouterLink,
    MatButtonModule,
    VisiteFormulaire,
    VisiteFichiers,
    LucideArrowLeft,
    LucideDownload,
    LucideExternalLink,
    LucideMapPin,
    LucidePencil,
    LucideTrash2,
    LucideTriangleAlert,
  ],
  templateUrl: './visite-fiche.html',
  styleUrl: './visite-fiche.scss',
})
export class VisiteFichePage implements OnInit {
  private readonly api = inject(VisitesTerrainApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly confirmer = inject(ConfirmService);
  private readonly notifications = inject(NotificationService);
  private readonly session = inject(SessionService);

  protected readonly canCreer = this.session.hasPermission('visites:creer');
  protected readonly visite = signal<VisiteDetail | null>(null);
  protected readonly options = signal<OptionsVisites | null>(null);
  protected readonly erreur = signal(false);
  protected readonly enEdition = signal(false);
  protected readonly envoi = signal(false);
  protected readonly rapportEnCours = signal(false);
  protected readonly tailleLisible = tailleLisible;
  private readonly formulaire = viewChild(VisiteFormulaire);
  private id = '';

  protected readonly photos = computed(() => (this.visite()?.fichiers ?? []).filter((f) => f.role === 'photo'));
  protected readonly videos = computed(() => (this.visite()?.fichiers ?? []).filter((f) => f.role === 'video'));
  protected readonly documents = computed(() => (this.visite()?.fichiers ?? []).filter((f) => f.role === 'document'));
  /** Les constats renseignés, dans l'ordre du compte rendu : une ligne vide n'est pas affichée. */
  protected readonly constats = computed(() => {
    const v = this.visite();
    if (!v) return [];
    return [
      { libelle: 'Accès', texte: v.acces },
      { libelle: 'Environnement', texte: v.environnement },
      { libelle: 'Occupation apparente', texte: v.occupation },
      { libelle: 'Constructions', texte: v.constructions },
      { libelle: 'Risques ou points d’attention', texte: v.risques },
    ].filter((c): c is { libelle: string; texte: string } => !!c.texte);
  });
  protected readonly lienCarte = computed(() => {
    const v = this.visite();
    return v && v.latitude !== null && v.longitude !== null ? `https://www.google.com/maps?q=${v.latitude},${v.longitude}` : null;
  });

  ngOnInit(): void {
    this.id = this.route.snapshot.paramMap.get('id') ?? '';
    this.api.options().subscribe({ next: (options) => this.options.set(options) });
    this.recharger();
  }

  protected recharger(): void {
    this.api.detail(this.id).subscribe({
      next: (visite) => {
        this.visite.set(visite);
        this.erreur.set(false);
      },
      error: () => this.erreur.set(true),
    });
  }

  protected modifier(): void {
    this.enEdition.set(true);
  }

  protected annuler(): void {
    this.enEdition.set(false);
  }

  protected enregistrer(): void {
    const formulaire = this.formulaire();
    if (!formulaire || !formulaire.valide || this.envoi()) return;
    this.envoi.set(true);
    this.api.modifier(this.id, formulaire.valeur()).subscribe({
      next: (visite) => {
        this.envoi.set(false);
        this.visite.set(visite);
        this.enEdition.set(false);
        this.notifications.success('Visite mise à jour');
      },
      error: (error: unknown) => {
        this.envoi.set(false);
        this.notifications.error(error, 'La visite n’a pas pu être modifiée');
      },
    });
  }

  protected retirer(fichier: FichierVisite): void {
    this.confirmer
      .ask({
        title: 'Retirer ce fichier ?',
        message: `« ${fichier.titre ?? 'Fichier'} » sera supprimé de la visite, définitivement. Cette action est tracée.`,
        confirmLabel: 'Retirer',
        danger: true,
      })
      .subscribe((confirme) => {
        if (!confirme) return;
        this.api.retirerFichier(this.id, fichier.id).subscribe({
          next: () => {
            this.notifications.success('Fichier retiré');
            this.recharger();
          },
          error: (error: unknown) => this.notifications.error(error, 'Le fichier n’a pas pu être retiré'),
        });
      });
  }

  protected telechargerRapport(): void {
    const visite = this.visite();
    if (!visite || this.rapportEnCours()) return;
    this.rapportEnCours.set(true);
    this.api.rapport(this.id).subscribe({
      next: (blob) => {
        this.rapportEnCours.set(false);
        downloadBlob(blob, `compte-rendu-${visite.reference}.pdf`);
      },
      error: (error: unknown) => {
        this.rapportEnCours.set(false);
        this.notifications.error(error, 'Le compte rendu n’a pas pu être préparé');
      },
    });
  }

  protected tonConclusion(conclusion: string): string {
    return conclusion === 'a_traiter' ? 'status-pill--danger' : conclusion === 'a_surveiller' ? 'status-pill--warning' : 'status-pill--success';
  }
}
