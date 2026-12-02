import { Directive, ElementRef, inject, input } from '@angular/core';
import { Router } from '@angular/router';
import { estLienLisible } from '../../features/demarches/piece-lecteur/piece-lecteur';

/**
 * Sur un lien de pièce (`<a [href]="piece.secureUrl" appLirePiece="Titre">`) : un clic ouvre la pièce dans le
 * back-office (Word mis en page, PDF, image) au lieu de la télécharger. Ctrl/Cmd-clic ou clic du milieu gardent le
 * comportement du navigateur (nouvel onglet), et un lien que la page de lecture ne sait pas ouvrir reste inchangé.
 */
@Directive({
  selector: 'a[appLirePiece]',
  standalone: true,
  host: { '(click)': 'ouvrir($event)' },
})
export class LirePieceDirective {
  /** Titre affiché en tête de la page de lecture. */
  readonly appLirePiece = input<string | null | undefined>('');
  private readonly router = inject(Router);
  private readonly element = inject<ElementRef<HTMLAnchorElement>>(ElementRef);

  protected ouvrir(evenement: MouseEvent): void {
    const lien = this.element.nativeElement.href;
    if (
      !estLienLisible(lien) ||
      evenement.button !== 0 ||
      evenement.ctrlKey ||
      evenement.metaKey ||
      evenement.shiftKey ||
      evenement.altKey
    ) {
      return;
    }
    evenement.preventDefault();
    evenement.stopPropagation();
    void this.router.navigate(['/lecture'], {
      queryParams: {
        lien,
        titre: this.appLirePiece() || undefined,
        retour: this.router.url,
      },
    });
  }
}
