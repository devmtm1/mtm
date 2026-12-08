import { MessageCircle } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { useSiteContact } from '../../hooks/useSiteContact';
import { useIsMobile } from '../../hooks/useMediaQuery';
import { ROUTES } from '../../routes';
import { isDetailRoute, showsQuickActions } from '../mobile/mobile-routes';

/**
 * Bouton WhatsApp du site : il suit le visiteur sur toutes les pages, sur
 * ordinateur comme sur téléphone. Sur téléphone, il se pose au-dessus de ce qui
 * occupe déjà le bas de l'écran : la barre d'action des fiches, la barre
 * d'onglets de l'espace client. Sur les écrans principaux, il laisse la place au bouton « + », qui le contient déjà.
 */
export function WhatsAppButton() {
  const { whatsapp } = useSiteContact();
  const isMobile = useIsMobile();
  const { pathname } = useLocation();

  // Sur les écrans principaux du téléphone, WhatsApp est déjà dans le bouton « + » d'actions rapides.
  if (isMobile && showsQuickActions(pathname)) return null;

  // La barre d'action d'une fiche de location a déjà son propre bouton WhatsApp.
  if (isMobile && /^\/locations\/[^/]+\/?$/.test(pathname)) return null;

  // La connexion est un formulaire court : le bouton y masquerait le lien « Mot de passe oublié ».
  if (isMobile && pathname === ROUTES.clientLogin) return null;

  const position = isMobile ? positionMobile(pathname) : 'bottom-5 right-5';

  return (
    <a
      href={`https://wa.me/${whatsapp}`}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Discuter sur WhatsApp"
      title="Discuter sur WhatsApp"
      className={`fixed ${position} z-40 flex h-12 w-12 items-center justify-center rounded-full bg-mtm-success text-white shadow-card transition-transform hover:scale-105 active:scale-90`}
    >
      <MessageCircle className="h-6 w-6" aria-hidden="true" />
    </a>
  );
}

/** Position du bouton sur téléphone, selon ce qui occupe le bas de l'écran. */
function positionMobile(pathname: string): string {
  const racine = pathname.split('/').filter(Boolean)[0];
  // Barre d'onglets de l'espace client : un peu plus haute que celle du site.
  if (racine === 'espace-client') return 'bottom-[calc(5.5rem+env(safe-area-inset-bottom))] right-4';
  // Fiche d'un bien : la barre d'action fixe (prix, appel, bouton principal) occupe le bas.
  if (isDetailRoute(pathname)) return 'bottom-[calc(6rem+env(safe-area-inset-bottom))] right-4';
  // Les autres pages : au-dessus de la barre d'onglets.
  return 'bottom-[calc(4.75rem+env(safe-area-inset-bottom)+0.9rem)] right-4';
}
