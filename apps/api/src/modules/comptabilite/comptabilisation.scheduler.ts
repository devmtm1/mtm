import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { ComptabilisationService } from './comptabilisation.service';

/**
 * Toutes les minutes, les événements comptables en attente deviennent des pièces au brouillard. Le bouton « Traiter
 * maintenant » de l'écran À comptabiliser fait la même chose sans attendre.
 */
@Injectable()
export class ComptabilisationScheduler {
  private readonly logger = new Logger(ComptabilisationScheduler.name);

  constructor(private readonly moteur: ComptabilisationService) {}

  @Cron(CronExpression.EVERY_MINUTE)
  async traiter(): Promise<void> {
    const r = await this.moteur.traiter();
    if (r.comptabilises || r.erreurs) {
      this.logger.log(
        `Comptabilisation : ${r.comptabilises} pièce(s) proposée(s), ${r.erreurs} événement(s) en erreur.`,
      );
    }
  }
}
