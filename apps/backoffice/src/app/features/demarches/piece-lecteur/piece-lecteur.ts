import {
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { DatePipe } from '@angular/common';
import { DomSanitizer, type SafeResourceUrl } from '@angular/platform-browser';
import { HttpClient } from '@angular/common/http';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { LucideArrowLeft, LucideDownload, LucideFileText, LucideInfo, LucidePencil, LucideTriangleAlert } from '@lucide/angular';
import { SessionService } from '../../../core/services/session.service';
import { DemarchesApiService } from '../../../core/services/api/demarches-api.service';
import type { DocumentMission } from '../../../core/models/mission.model';
import { TYPES_DOCUMENT, label } from '../mission-status';

type Genre = 'word' | 'pdf' | 'image' | 'word-ancien' | 'autre';

/** Le genre d'un fichier d'après son type : décide comment l'afficher. */
export function genreDuFichier(type: string): Genre {
  if (type.includes('wordprocessingml')) return 'word';
  if (type === 'application/msword') return 'word-ancien';
  if (type === 'application/pdf') return 'pdf';
  if (type.startsWith('image/')) return 'image';
  return 'autre';
}

/** Lien de pièce privé, signé par l'API (« /files/private?… »). */
export function estLienPrive(lien: string): boolean {
  return /\/files\/private\?/.test(lien);
}

/** Les liens que la page de lecture sait ouvrir : pièces privées signées, et documents publics de Cloudinary. */
export function estLienLisible(lien: string | null | undefined): boolean {
  if (!lien) return false;
  return estLienPrive(lien) || /^https:\/\/res\.cloudinary\.com\/.+\.(pdf|docx|jpe?g|png|webp)(\?|$)/i.test(lien);
}

/**
 * Le type d'un fichier d'après ses premiers octets, quand le serveur ne l'a pas donné (« application/octet-stream ») :
 * signature d'un PDF, d'une image, ou archive ZIP contenant « word/ » pour un Word.
 */
export function typeParContenu(octets: Uint8Array): string | null {
  const texte = (debut: number, fin: number) => String.fromCharCode(...octets.subarray(debut, fin));
  if (texte(0, 4) === '%PDF') return 'application/pdf';
  if (octets[0] === 0xff && octets[1] === 0xd8 && octets[2] === 0xff) return 'image/jpeg';
  if (octets[0] === 0x89 && texte(1, 4) === 'PNG') return 'image/png';
  if (texte(0, 4) === 'RIFF' && texte(8, 12) === 'WEBP') return 'image/webp';
  if (texte(0, 4) === 'PK') {
    let contenu = '';
    for (let i = 0; i < octets.length; i += 8192) contenu += String.fromCharCode(...octets.subarray(i, i + 8192));
    if (contenu.includes('word/')) return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  }
  return null;
}

/** Le fichier avec un type exploitable : celui annoncé s'il est connu, sinon celui que révèle son contenu. */
export async function avecTypeReconnu(fichier: Blob): Promise<Blob> {
  if (genreDuFichier(fichier.type) !== 'autre') return fichier;
  const type = typeParContenu(new Uint8Array(await fichier.slice(0, 64 * 1024).arrayBuffer()));
  return type ? new Blob([fichier], { type }) : fichier;
}

const EXTENSIONS: Record<Genre, string> = {
  word: 'docx',
  'word-ancien': 'doc',
  pdf: 'pdf',
  image: 'jpg',
  autre: 'bin',
};

/**
 * Lecture d'une pièce de mission dans le back-office, sans quitter l'application : le Word est mis en page comme dans
 * Word (pages, en-tête, pied), le PDF s'affiche dans la page, les images directement. Pour modifier un document, on le
 * télécharge, on le retouche, puis on redépose la version finale depuis les pièces de la mission.
 */
@Component({
  selector: 'app-piece-lecteur',
  standalone: true,
  imports: [DatePipe, RouterLink, MatButtonModule, LucideArrowLeft, LucideDownload, LucideFileText, LucideInfo, LucidePencil, LucideTriangleAlert],
  template: `
    <section class="lecteur">
      @if (missionId) {
        <a class="back-link" [routerLink]="['/demarches/missions', missionId]" [queryParams]="{ onglet: 'pieces' }">
          <svg lucideArrowLeft aria-hidden="true"></svg>Retour aux pièces de la mission
        </a>
      } @else {
        <button type="button" class="back-link back-link--bouton" (click)="revenir()">
          <svg lucideArrowLeft aria-hidden="true"></svg>Retour
        </button>
      }

      <header class="page-header">
        <div>
          <p class="eyebrow">{{ libelleType() }}</p>
          <h1 class="page-header__title">{{ titre() }}</h1>
          @if (piece(); as p) {
            <p class="page-header__subtitle">Ajoutée le {{ p.createdAt | date: 'dd/MM/yyyy' }}</p>
          }
        </div>
        <div class="page-header__actions">
          @if (peutModifierProtocole()) {
            <a mat-flat-button color="primary" [routerLink]="['/demarches/missions', missionId, 'protocole', 'edition']">
              <svg class="btn-icon" lucidePencil aria-hidden="true"></svg>Modifier le texte
            </a>
          }
          <button mat-stroked-button type="button" (click)="telecharger()" [disabled]="!fichier()">
            <svg class="btn-icon" lucideDownload aria-hidden="true"></svg>Télécharger
          </button>
        </div>
      </header>

      @if (estProtocoleWord()) {
        <p class="aide">
          <svg lucideInfo aria-hidden="true"></svg>
          <span>
            @if (peutModifierProtocole()) {
              Pour modifier ce protocole sans quitter le back-office : « Modifier le texte ». Une nouvelle version (PDF et
              Word) est créée dans les pièces de la mission ; rendez-la ensuite visible au client.
            } @else {
              Pour modifier ce protocole : téléchargez-le, modifiez-le dans Word, puis déposez-le dans les pièces de la
              mission avec « Déposer le protocole modifié ».
            }
          </span>
        </p>
      }

      @if (erreur()) {
        <div class="empty-state">
          <svg lucideTriangleAlert aria-hidden="true"></svg>
          <h3>Cette pièce ne s’affiche pas</h3>
          <p>{{ erreur() }}</p>
        </div>
      } @else if (!fichier()) {
        <div class="chargement skeleton" aria-busy="true" aria-label="Chargement de la pièce"></div>
      } @else {
        @switch (genre()) {
          @case ('word') {
            @if (rendu() === 'en_cours') {
              <div class="chargement skeleton" aria-hidden="true"></div>
            }
            <div class="word" #conteneurWord></div>
          }
          @case ('pdf') {
            <iframe class="pdf" [src]="lienPdf()" [title]="titre()"></iframe>
          }
          @case ('image') {
            <img class="image" [src]="lienImage()" [alt]="titre()" />
          }
          @default {
            <div class="empty-state">
              <svg lucideFileText aria-hidden="true"></svg>
              <h3>Aperçu indisponible pour ce format</h3>
              <p>
                @if (genre() === 'word-ancien') {
                  Les anciens fichiers Word (.doc) ne s’affichent pas dans le navigateur.
                } @else {
                  Ce type de fichier ne s’affiche pas dans le navigateur.
                }
                Téléchargez-le pour l’ouvrir.
              </p>
            </div>
          }
        }
      }
    </section>
  `,
  styles: `
    .lecteur { display: grid; gap: 14px; min-width: 0; }
    .back-link { justify-self: start; }
    .back-link--bouton { border: 0; padding: 0; background: none; font: inherit; cursor: pointer; }
    .aide {
      display: flex;
      gap: 10px;
      align-items: flex-start;
      margin: 0;
      padding: 12px 14px;
      border: 1px solid var(--mtm-border);
      border-left: 4px solid var(--mtm-primary);
      border-radius: var(--mtm-radius-md);
      background: var(--mtm-primary-subtle);
      font-size: var(--mtm-fs-sm);
    }
    .aide svg { flex: none; width: 18px; height: 18px; margin-top: 1px; color: var(--mtm-primary); }
    .chargement { height: 70vh; border-radius: var(--mtm-radius-lg); }
    /* Les pages Word sur un fond gris, comme dans Word ; elles défilent dans la page. */
    .word { overflow-x: auto; border-radius: var(--mtm-radius-lg); background: #e9ecef; }
    .word ::ng-deep .docx-wrapper { padding: 24px 16px; background: #e9ecef; }
    .word ::ng-deep .docx-wrapper > section.docx { box-shadow: var(--mtm-shadow-card); margin-bottom: 24px; }
    .pdf { width: 100%; height: calc(100vh - 230px); min-height: 520px; border: 1px solid var(--mtm-border); border-radius: var(--mtm-radius-lg); background: #fff; }
    .image { max-width: 100%; border-radius: var(--mtm-radius-lg); justify-self: center; }
  `,
})
export class PieceLecteurPage implements OnInit, OnDestroy {
  private readonly api = inject(DemarchesApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly session = inject(SessionService);

  protected missionId = '';
  private documentId = '';
  protected readonly piece = signal<DocumentMission | null>(null);
  protected readonly fichier = signal<Blob | null>(null);
  protected readonly erreur = signal<string | null>(null);
  protected readonly rendu = signal<'en_cours' | 'fait'>('en_cours');
  private readonly conteneurWord = viewChild<ElementRef<HTMLElement>>('conteneurWord');
  private lienObjet: string | null = null;
  private misEnPage = false;
  /** Lecture d'un lien de pièce venu de n'importe quel écran (chantier, bien, mandat…) : son titre et la page de retour. */
  private readonly titreLien = signal<string | null>(null);
  private retour: string | null = null;

  /** Un protocole de mission se modifie dans le back-office, pour qui a le droit de valider les protocoles. */
  protected readonly peutModifierProtocole = computed(
    () =>
      Boolean(this.missionId) &&
      ['protocole', 'protocole_word'].includes(this.piece()?.type ?? '') &&
      this.session.hasPermission('demarches:valider'),
  );
  protected readonly titre = computed(() => this.piece()?.title ?? this.titreLien() ?? 'Pièce du dossier');
  protected readonly estProtocoleWord = computed(
    () => this.piece()?.type === 'protocole_word' || (this.titreLien() ?? '').includes('Word modifiable'),
  );

  protected readonly genre = computed<Genre>(() => genreDuFichier(this.fichier()?.type ?? ''));
  protected readonly libelleType = computed(() => {
    const type = this.piece()?.type;
    return type ? label(TYPES_DOCUMENT, type) : 'Pièce du dossier';
  });
  protected readonly lienPdf = computed<SafeResourceUrl | null>(() => {
    const lien = this.lien();
    return lien && this.genre() === 'pdf' ? this.sanitizer.bypassSecurityTrustResourceUrl(lien) : null;
  });
  protected readonly lienImage = computed(() => (this.genre() === 'image' ? this.lien() : null));
  private readonly lien = computed(() => {
    const fichier = this.fichier();
    if (!fichier) return null;
    if (this.lienObjet) URL.revokeObjectURL(this.lienObjet);
    this.lienObjet = URL.createObjectURL(fichier);
    return this.lienObjet;
  });

  constructor() {
    // Le Word se met en page dès que le fichier et son emplacement sont là ; une seule fois.
    effect(() => {
      const fichier = this.fichier();
      const conteneur = this.conteneurWord()?.nativeElement;
      if (!fichier || !conteneur || this.genre() !== 'word' || this.misEnPage) return;
      this.misEnPage = true;
      void this.mettreEnPage(fichier, conteneur);
    });
  }

  ngOnInit(): void {
    this.missionId = this.route.snapshot.paramMap.get('id') ?? '';
    this.documentId = this.route.snapshot.paramMap.get('documentId') ?? '';
    if (!this.missionId) {
      this.lireLien();
      return;
    }
    this.api.getDocuments(this.missionId).subscribe({
      next: (documents) => this.piece.set(documents.find((d) => d.id === this.documentId) ?? null),
    });
    this.api.contenuDocument(this.missionId, this.documentId).subscribe({
      next: (blob) => void avecTypeReconnu(blob).then((fichier) => this.fichier.set(fichier)),
      error: () =>
        this.erreur.set('Le fichier n’a pas pu être récupéré. Réessayez dans un instant, ou téléchargez-le depuis la mission.'),
    });
  }

  /**
   * « /lecture?lien=…&titre=…&retour=… » : un lien de pièce privé (signé par l'API) est relu par l'API avec
   * « contenu=1 » ; un lien public de Cloudinary est lu directement.
   */
  private lireLien(): void {
    const parametres = this.route.snapshot.queryParamMap;
    const lien = parametres.get('lien');
    this.titreLien.set(parametres.get('titre'));
    this.retour = parametres.get('retour');
    if (!lien || !estLienLisible(lien)) {
      this.erreur.set('Lien de pièce absent ou non pris en charge.');
      return;
    }
    const echec = () =>
      this.erreur.set('Le fichier n’a pas pu être récupéré. Le lien a peut-être expiré : revenez en arrière et rouvrez la pièce.');
    if (estLienPrive(lien)) {
      this.http.get(`${lien}&contenu=1`, { responseType: 'blob' }).subscribe({
        next: (blob) => void avecTypeReconnu(blob).then((fichier) => this.fichier.set(fichier)),
        error: echec,
      });
    } else {
      fetch(lien)
        .then((reponse) => (reponse.ok ? reponse.blob() : Promise.reject(new Error(String(reponse.status)))))
        .then((blob) => avecTypeReconnu(blob))
        .then((fichier) => this.fichier.set(fichier))
        .catch(echec);
    }
  }

  protected revenir(): void {
    if (this.retour?.startsWith('/')) void this.router.navigateByUrl(this.retour);
    else history.back();
  }

  ngOnDestroy(): void {
    if (this.lienObjet) URL.revokeObjectURL(this.lienObjet);
  }

  private async mettreEnPage(fichier: Blob, conteneur: HTMLElement): Promise<void> {
    try {
      // Chargé à la demande : la bibliothèque ne pèse rien tant qu'on n'ouvre pas de Word.
      const { renderAsync } = await import('docx-preview');
      await renderAsync(fichier, conteneur, undefined, {
        inWrapper: true,
        breakPages: true,
        ignoreLastRenderedPageBreak: true,
        renderHeaders: true,
        renderFooters: true,
        className: 'docx',
      });
      this.rendu.set('fait');
    } catch {
      this.erreur.set('Ce document Word n’a pas pu être mis en page. Téléchargez-le pour l’ouvrir dans Word.');
    }
  }

  protected telecharger(): void {
    const fichier = this.fichier();
    const lien = this.lien();
    if (!fichier || !lien) return;
    const titre = this.titre().replace(/[\\/:*?"<>|]+/g, '-');
    const extension = EXTENSIONS[this.genre()];
    const ancre = document.createElement('a');
    ancre.href = lien;
    ancre.download = titre.toLowerCase().endsWith(`.${extension}`) ? titre : `${titre}.${extension}`;
    ancre.click();
  }
}
