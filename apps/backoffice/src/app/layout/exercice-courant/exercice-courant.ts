import { Component, OnInit, inject } from '@angular/core';
import { MatMenuModule } from '@angular/material/menu';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RouterLink } from '@angular/router';
import { LucideCalendarRange, LucideCheck, LucideChevronDown } from '@lucide/angular';
import { ExerciceCourantService } from '../../core/services/exercice-courant.service';

/**
 * L'exercice en cours, dans l'en-tête de l'espace Comptabilité : on le voit sur chaque page, et on en change ici,
 * une seule fois pour tout l'espace.
 */
@Component({
  selector: 'app-exercice-courant',
  imports: [
    MatMenuModule,
    MatTooltipModule,
    RouterLink,
    LucideCalendarRange,
    LucideCheck,
    LucideChevronDown,
  ],
  templateUrl: './exercice-courant.html',
  styleUrl: './exercice-courant.scss',
})
export class ExerciceCourant implements OnInit {
  protected readonly service = inject(ExerciceCourantService);
  protected readonly courant = this.service.courant;
  protected readonly exercices = this.service.exercices;

  ngOnInit(): void {
    this.service.charger();
  }

  /** À l'ouverture du menu, la liste est relue : un exercice vient peut-être d'être créé ou clôturé. */
  protected relire(): void {
    this.service.charger(true);
  }

  protected choisir(id: string): void {
    if (id !== this.courant()?.id) this.service.choisir(id);
  }
}
