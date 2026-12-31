import { MessageCircle } from 'lucide-react';
import { compterClicWhatsapp } from '../../api/cooperative';
import { useSiteContact } from '../../hooks/useSiteContact';

interface BoutonWhatsappCoopProps {
  message: string;
  /** Le terrain concerné, pour savoir quels sites suscitent des échanges. */
  offerId?: string;
  libelle?: string;
  /** `plein` : bouton vert ; `contour` : bouton discret sur fond clair. */
  variante?: 'plein' | 'contour';
  className?: string;
}

/** WhatsApp, canal privilégié des présidents de coopérative : chaque clic est compté (cahier des charges, § 6). */
export function BoutonWhatsappCoop({ message, offerId, libelle = 'Discuter sur WhatsApp', variante = 'contour', className = '' }: BoutonWhatsappCoopProps) {
  const { whatsapp } = useSiteContact();
  const style =
    variante === 'plein'
      ? 'bg-mtm-success text-white hover:bg-mtm-success/90'
      : 'border border-mtm-success bg-mtm-success/5 text-mtm-success hover:bg-mtm-success/10';
  return (
    <a
      href={`https://wa.me/${whatsapp}?text=${encodeURIComponent(message)}`}
      target="_blank"
      rel="noopener noreferrer"
      onClick={() => compterClicWhatsapp(offerId)}
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold transition-colors lg:rounded-md lg:py-2.5 ${style} ${className}`}
    >
      <MessageCircle className="h-4 w-4" aria-hidden="true" />
      {libelle}
    </a>
  );
}
