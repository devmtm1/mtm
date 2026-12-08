import { inject } from '@angular/core';
import { CanActivateChildFn, Router } from '@angular/router';
import { environment } from '../../../environments/environment';

/**
 * Tant que l'espace Comptabilité n'est pas ouvert aux utilisateurs
 * (`comptabiliteOuverte: false`), toute adresse `/comptabilite…` renvoie au
 * tableau de bord : le menu est grisé, mais une adresse tapée à la main ou
 * un favori ne doit pas non plus y mener.
 */
export const comptabiliteOuverteGuard: CanActivateChildFn = (_route, state) => {
  if (environment.comptabiliteOuverte || !/^\/comptabilite(\/|\?|$)/.test(state.url)) return true;
  return inject(Router).createUrlTree(['/dashboard']);
};
