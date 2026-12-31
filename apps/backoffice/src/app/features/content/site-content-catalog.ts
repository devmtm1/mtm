/**
 * Catalogue des contenus que le site public lit réellement (apps/public-web).
 * Chaque emplacement a une clé technique, un libellé et une aide : le
 * back-office montre « Titre principal de la page d'accueil », pas
 * « home.hero.title ». Si un emplacement n'est pas renseigné, le site
 * affiche son texte par défaut.
 */
export interface ContentSlot {
  key: string;
  label: string;
  help: string;
  /** Saisie sur plusieurs lignes. */
  multiline?: boolean;
  /** Format attendu pour les listes. */
  format?: 'lines' | 'steps';
  type?: 'text' | 'hero' | 'stat';
  /** `image` : l'emplacement reçoit une image envoyée depuis le poste, pas un texte. */
  kind?: 'image';
  /** `video` : en plus de l'adresse à coller, l'éditeur propose d'envoyer un fichier vidéo depuis le poste. */
  televersement?: 'video';
}

export interface ContentSection {
  id: string;
  title: string;
  /** Où cela apparaît sur le site. */
  where: string;
  slots: ContentSlot[];
}

export const SITE_CONTENT_SECTIONS: ContentSection[] = [
  {
    id: 'home',
    title: 'Page d’accueil',
    where: 'Bandeau d’en-tête de la page d’accueil',
    slots: [
      { key: 'home.hero.title', label: 'Titre principal', help: 'La phrase la plus visible du site, en grand sur la photo d’accueil. Un retour à la ligne coupe le titre en deux lignes.', multiline: true, type: 'hero' },
      { key: 'home.hero.subtitle', label: 'Sous-titre', help: 'Une ou deux phrases sous le titre : ce que MTM propose.', multiline: true, type: 'hero' },
      { key: 'home.cta.title', label: 'Texte du bouton principal', help: 'Ex. « Découvrir nos biens ».', type: 'stat' },
    ],
  },
  {
    id: 'catalogue',
    title: 'Page « Nos biens »',
    where: 'Bandeau en haut de la page « Nos biens » (les biens eux-mêmes se gèrent dans Biens à vendre)',
    slots: [
      { key: 'catalogue.image', label: 'Image du bandeau', help: 'Photo en fond du bandeau, sous un voile bleu marine : le texte blanc se lit sur n’importe quelle image. Format paysage conseillé (au moins 1600 × 900 px).', kind: 'image' },
      { key: 'catalogue.eyebrow', label: 'Mention au-dessus du titre', help: 'Petit libellé précédé d’un trait rouge, affiché en capitales. Par défaut : « Catalogue ».' },
      { key: 'catalogue.title', label: 'Titre', help: 'Le grand titre du bandeau. Par défaut : « Nos biens ».' },
      { key: 'catalogue.intro', label: 'Texte de présentation', help: 'Un court paragraphe sous le titre.', multiline: true },
      { key: 'catalogue.reassurance', label: 'Engagements du bandeau', help: 'Jusqu’à trois lignes courtes, une par engagement (ex. « Titres et documents vérifiés »).', multiline: true },
    ],
  },
  {
    id: 'locations',
    title: 'Page « Locations »',
    where: 'Bandeau en haut de la page « Locations » (les annonces elles-mêmes se gèrent dans Gestion locative)',
    slots: [
      { key: 'locations.image', label: 'Image du bandeau', help: 'Photo en fond du bandeau, sous un voile bleu marine : le texte blanc se lit sur n’importe quelle image. Format paysage conseillé (au moins 1600 × 900 px).', kind: 'image' },
      { key: 'locations.eyebrow', label: 'Mention au-dessus du titre', help: 'Petit libellé précédé d’un trait rouge, affiché en capitales. Par défaut : « Locations ».' },
      { key: 'locations.title', label: 'Titre', help: 'Le grand titre du bandeau. Par défaut : « Trouvez votre prochain logement au Sénégal ».' },
      { key: 'locations.intro', label: 'Texte de présentation', help: 'Un court paragraphe sous le titre.', multiline: true },
      { key: 'locations.reassurance', label: 'Engagements du bandeau', help: 'Jusqu’à trois lignes courtes, une par engagement (ex. « Biens contrôlés par nos équipes »).', multiline: true },
    ],
  },
  {
    id: 'realisations',
    title: 'Page « Nos réalisations »',
    where: 'Grand bandeau en haut de la page « Nos réalisations » (les projets eux-mêmes se gèrent dans Réalisations & projets)',
    slots: [
      { key: 'realisations.image', label: 'Image du bandeau', help: 'Photo en fond du bandeau, assombrie à gauche pour que le texte se lise. Format paysage conseillé (au moins 1600 × 900 px).', kind: 'image' },
      { key: 'realisations.eyebrow', label: 'Mention au-dessus du titre', help: 'Petit libellé précédé d’un trait rouge, affiché en capitales. Par défaut : « Nos réalisations ».' },
      { key: 'realisations.title', label: 'Titre', help: 'Le grand titre du bandeau. Par défaut : « Nos projets immobiliers ».' },
      { key: 'realisations.subtitle', label: 'Phrase d’accroche', help: 'Sous le titre. Par défaut : « Des opportunités foncières et résidentielles au Sénégal ».' },
      { key: 'realisations.texte', label: 'Texte de présentation', help: 'Un court paragraphe sous l’accroche.', multiline: true },
      { key: 'realisations.legende', label: 'Mention sous les projets', help: 'Facultatif : une phrase centrée sous les cartes (ex. « Visuels indicatifs »). Vide, rien n’est affiché.' },
    ],
  },
  {
    id: 'projets-a-venir',
    title: 'Page « Projets à venir »',
    where: 'Grand bandeau en haut de la page « Projets à venir » (les projets eux-mêmes se gèrent dans Réalisations & projets)',
    slots: [
      { key: 'projets-a-venir.image', label: 'Image du bandeau', help: 'Photo en fond du bandeau, assombrie à gauche pour que le texte se lise. Format paysage conseillé (au moins 1600 × 900 px).', kind: 'image' },
      { key: 'projets-a-venir.eyebrow', label: 'Mention au-dessus du titre', help: 'Petit libellé précédé d’un trait rouge, affiché en capitales. Par défaut : « Projets à venir ».' },
      { key: 'projets-a-venir.title', label: 'Titre', help: 'Le grand titre du bandeau. Par défaut : « Nos prochains projets ».' },
      { key: 'projets-a-venir.subtitle', label: 'Phrase d’accroche', help: 'Sous le titre. Par défaut : « Les programmes que MTM Immobilier prépare pour vous ».' },
      { key: 'projets-a-venir.texte', label: 'Texte de présentation', help: 'Un court paragraphe sous l’accroche.', multiline: true },
      { key: 'projets-a-venir.legende', label: 'Mention sous les projets', help: 'Facultatif : une phrase centrée sous les cartes (ex. « Visuels indicatifs — projets présentés à titre d’exemple »). Vide, rien n’est affiché.' },
    ],
  },
  {
    id: 'about',
    title: 'À propos',
    where: 'Page « À propos »',
    slots: [
      { key: 'about.image', label: 'Image du bandeau', help: 'Photo en fond du bandeau, sous un voile bleu marine : le texte blanc se lit sur n’importe quelle image. Format paysage conseillé (au moins 1600 × 900 px). Laisser vide pour la photo par défaut.', kind: 'image' },
      { key: 'about.title', label: 'Accroche', help: 'Phrase d’introduction en haut de la page.' },
      { key: 'about.text', label: 'Présentation de MTM', help: 'Histoire, valeurs, équipe. Un paragraphe par ligne.', multiline: true },
    ],
  },
  {
    id: 'contact',
    title: 'Coordonnées',
    where: 'Pied de page, page Contact (avec la carte), bouton « + » de l’application mobile, bouton WhatsApp et page Démarches',
    slots: [
      { key: 'contact.image', label: 'Image du bandeau', help: 'Photo en fond du bandeau, sous un voile bleu marine : le texte blanc se lit sur n’importe quelle image. Format paysage conseillé (au moins 1600 × 900 px). Laisser vide pour la photo par défaut.', kind: 'image' },
      { key: 'contact.adresse', label: 'Adresse', help: 'Adresse de l’agence, telle qu’affichée aux visiteurs.' },
      { key: 'contact.telephone', label: 'Téléphone', help: 'Numéro affiché (ex. +221 78 366 26 51).' },
      { key: 'contact.email', label: 'E-mail', help: 'Adresse de contact publique.' },
      { key: 'contact.whatsapp', label: 'Numéro WhatsApp', help: 'Numéro du bouton WhatsApp flottant, au format international sans espaces (ex. 221783662651).' },
      { key: 'contact.facebook', label: 'Page Facebook', help: 'Adresse complète de la page (https://www.facebook.com/…). Laissé vide, le bouton Facebook ouvre une recherche « MTM Immobilier ».' },
      { key: 'contact.tiktok', label: 'Compte TikTok', help: 'Adresse complète du compte (https://www.tiktok.com/@…). Laissé vide, le bouton TikTok ouvre une recherche « MTM Immobilier ».' },
      { key: 'contact.latitude', label: 'Position de l’agence — latitude', help: 'Pour la carte et l’itinéraire (ex. 14.7753). Dans Google Maps, un clic droit sur l’agence donne les deux nombres.' },
      { key: 'contact.longitude', label: 'Position de l’agence — longitude', help: 'Ex. -17.4081 (le signe moins compte).' },
      { key: 'contact.whatsapp.demarches', label: 'Numéro WhatsApp — démarches administratives', help: 'Numéro joint depuis la page « Démarches administratives », suivi par la direction. Même format, sans espaces. Laisser vide pour réutiliser le numéro WhatsApp général.' },
    ],
  },
  {
    id: 'legal',
    title: 'Mentions légales',
    where: 'Page « Mentions légales », rubrique « Éditeur du site »',
    slots: [
      { key: 'legal.ninea', label: 'NINEA', help: 'Numéro d’identification de la société. Laissé vide, la ligne n’apparaît pas sur le site.' },
      { key: 'legal.rccm', label: 'RCCM', help: 'Numéro d’immatriculation au registre du commerce. Laissé vide, la ligne n’apparaît pas sur le site.' },
      { key: 'legal.directeur', label: 'Directeur de la publication', help: 'Prénom et nom de la personne responsable du contenu du site. Laissé vide, la ligne n’apparaît pas sur le site.' },
    ],
  },
  {
    id: 'services',
    title: 'Page « Nos services »',
    where: 'Bandeau en haut de la page « Nos services » (les pôles eux-mêmes se gèrent dans Pôles et services)',
    slots: [
      { key: 'services.image', label: 'Image du bandeau', help: 'Photo en fond du bandeau, sous un voile bleu marine : le texte blanc se lit sur n’importe quelle image. Format paysage conseillé (au moins 1600 × 900 px). Laisser vide pour la photo par défaut.', kind: 'image' },
      { key: 'services.eyebrow', label: 'Mention au-dessus du titre', help: 'Petit libellé précédé d’un trait rouge. Par défaut : « Nos services ».' },
      { key: 'services.title', label: 'Titre', help: 'Le grand titre du bandeau. Par défaut : « Nos pôles d’activités ».' },
      { key: 'services.intro', label: 'Texte de présentation', help: 'Un court paragraphe sous le titre.', multiline: true },
      { key: 'services.video', label: 'Vidéo de présentation des services', help: 'Adresse de la vidéo : YouTube (https://www.youtube.com/watch?v=…), Vimeo (https://vimeo.com/…) ou fichier vidéo en .mp4 / .webm (adresse https directe) ; ou envoyez directement un fichier MP4 ou MOV de 50 Mo au maximum. Elle remplace les cartes de la section « Nos services » de la page d’accueil, avec la liste des services à côté. Laisser vide pour garder les cartes.' , televersement: 'video' },
    ],
  },
  {
    id: 'actualites',
    title: 'Page « Actualités et conseils »',
    where: 'Bandeau en haut de la page « Actualités et conseils » (les vidéos se gèrent dans Actualités et conseils)',
    slots: [
      { key: 'actualites.image', label: 'Image du bandeau', help: 'Photo en fond du bandeau, sous un voile bleu marine : le texte blanc se lit sur n’importe quelle image. Format paysage conseillé (au moins 1600 × 900 px). Laisser vide pour la photo par défaut.', kind: 'image' },
    ],
  },
  {
    id: 'espace-client',
    title: 'Espace client',
    where: 'Écrans « Ma location » et « Mes dossiers » de l’espace client',
    slots: [
      {
        key: 'client.paiement',
        label: 'Comment régler ? (modes de règlement)',
        help: 'Ce que le client lit sous son solde à régler : numéros de mobile money, coordonnées bancaires, référence à indiquer. Une consigne par ligne. Laissé vide, un texte générique invite à contacter le conseiller.',
        multiline: true,
        format: 'lines',
      },
    ],
  },
  {
    id: 'gestion-locative',
    title: 'Gestion locative',
    where: 'Page « Gestion locative »',
    slots: [
      { key: 'gestion-locative.image', label: 'Image du bandeau', help: 'Photo en fond du bandeau, sous un voile bleu marine : le texte blanc se lit sur n’importe quelle image. Format paysage conseillé (au moins 1600 × 900 px). Laisser vide pour la photo par défaut.', kind: 'image' },
      { key: 'gestion-locative.eyebrow', label: 'Mention au-dessus du titre', help: 'Petit libellé précédé d’un trait rouge. Par défaut : « Nos services ».' },
      { key: 'gestion-locative.title', label: 'Titre', help: 'Le grand titre du bandeau. Par défaut : « Gestion locative ».' },
      { key: 'gestion-locative.intro', label: 'Texte d’introduction', help: 'Présentation du service, sous le titre.', multiline: true },
      { key: 'gestion-locative.reassurance', label: 'Engagements du bandeau', help: 'Jusqu’à trois lignes courtes, une par engagement (ex. « Un interlocuteur dédié »). Ne jamais y figer un taux ou un montant.', multiline: true },
      { key: 'gestion-locative.prestations', label: 'Ce que nous prenons en charge', help: 'Une prestation par ligne, au format « Titre | Description ». Six cartes s’affichent bien.', multiline: true, format: 'steps' },
      { key: 'gestion-locative.etapes', label: 'Les étapes de la gestion', help: 'Une étape par ligne, au format « Titre | Description ». Quatre étapes s’affichent bien.', multiline: true, format: 'steps' },
      { key: 'gestion-locative.faq', label: 'Questions fréquentes', help: 'Une question par ligne, au format « Question | Réponse ». Ne promettez ni délai ni montant que MTM ne peut pas tenir (le coût se donne sur devis).', multiline: true, format: 'steps' },
    ],
  },
  {
    id: 'construction',
    title: 'Construction',
    where: 'Page « Construction » (les chantiers eux-mêmes se gèrent dans Chantiers)',
    slots: [
      { key: 'construction.image', label: 'Image du bandeau', help: 'Photo en fond du bandeau, sous un voile bleu marine : le texte blanc se lit sur n’importe quelle image. Format paysage conseillé (au moins 1600 × 900 px). Laisser vide pour la photo par défaut.', kind: 'image' },
      { key: 'construction.eyebrow', label: 'Mention au-dessus du titre', help: 'Petit libellé précédé d’un trait rouge. Par défaut : « Nos services ».' },
      { key: 'construction.title', label: 'Titre', help: 'Le grand titre du bandeau. Par défaut : « Construction ».' },
      { key: 'construction.intro', label: 'Texte d’introduction', help: 'Présentation du service, sous le titre.', multiline: true },
      { key: 'construction.reassurance', label: 'Engagements du bandeau', help: 'Jusqu’à trois lignes courtes, une par engagement. Ne jamais y figer un prix ou un délai.', multiline: true },
      { key: 'construction.prestations', label: 'Ce que nous faisons', help: 'Une prestation par ligne, au format « Titre | Description ». Quatre cartes s’affichent bien.', multiline: true, format: 'steps' },
      { key: 'construction.etapes', label: 'Étapes du projet', help: 'Une étape par ligne, au format « Titre | Description ». Quatre étapes s’affichent bien.', multiline: true, format: 'steps' },
      { key: 'construction.faq', label: 'Questions fréquentes', help: 'Une question par ligne, au format « Question | Réponse ». Ne promettez ni délai ni montant que MTM ne peut pas tenir (le coût se donne sur devis).', multiline: true, format: 'steps' },
    ],
  },
  {
    id: 'cooperative',
    title: 'Coopérative d’habitat',
    where: 'Page « Coopérative d’habitat » (terrains, réalisations et demandes se gèrent dans Site web › Coopératives d’habitat)',
    slots: [
      { key: 'cooperative.notification.email', label: 'E-mail qui reçoit les demandes', help: 'Adresse professionnelle prévenue de chaque demande de partenariat. Vide : les demandes suivent le circuit des autres messages du site.' },
      { key: 'cooperative.image', label: 'Image du bandeau', help: 'Affichée à droite de la bannière, fondue dans le bleu. Photo réelle d’un site foncier ou d’une rencontre avec des représentants de coopérative, très panoramique (environ 4 × 1). Vide : le visuel de la maquette.', kind: 'image' },
            { key: 'cooperative.title', label: 'Titre', help: 'Par défaut : « Coopérative d’Habitat ».' },
      { key: 'cooperative.subtitle', label: 'Sous-titre', help: 'Une phrase sous le titre.', multiline: true },
      { key: 'cooperative.intro', label: 'Texte de présentation', help: 'Le paragraphe du bandeau.', multiline: true },
      { key: 'cooperative.engagements', label: 'Engagements (bandeau blanc)', help: 'Cinq lignes au plus, au format « Première ligne | deuxième ligne » (ex. « Sécurité foncière | (TF, Bail) »). Ne jamais y figer un prix.', multiline: true },
      { key: 'cooperative.services.title', label: 'Titre de la section services', help: 'Par défaut : « Nos services aux coopératives ».' },
      { key: 'cooperative.services', label: 'Nos services aux coopératives', help: 'Un service par ligne, au format « Titre | Description ». Six cartes s’affichent bien.', multiline: true, format: 'steps' },
      { key: 'cooperative.realisations.title', label: 'Titre de la section réalisations', help: 'Bandeau bleu du tableau des réalisations. Par défaut : « Nos réalisations avec des coopératives ».' },
      { key: 'cooperative.terrains.title', label: 'Titre du catalogue', help: 'Bandeau rouge des terrains. Par défaut : « Nos produits disponibles pour les coopératives ».' },
      { key: 'cooperative.etapes.title', label: 'Titre des étapes', help: 'La case bleue de la bande des étapes. Par défaut : « Notre accompagnement pour votre coopérative ».' },
      { key: 'cooperative.etapes', label: 'Étapes de l’accompagnement', help: 'Cinq étapes, une par ligne, au format « Mot en gras | suite » (ex. « Écoute | de vos besoins »). Le numéro est ajouté tout seul.', multiline: true, format: 'steps' },
      { key: 'cooperative.appel', label: 'Message d’appel à l’action', help: 'Le texte à côté du formulaire de demande.', multiline: true },
    ],
  },
  {
    id: 'demarches',
    title: 'Démarches administratives',
    where: 'Page « Démarches administratives »',
    slots: [
      { key: 'demarches.image', label: 'Image du bandeau', help: 'Photo en fond du bandeau, à droite (le texte se lit sur un fondu blanc à gauche). Format paysage conseillé (au moins 1600 × 900 px), sans texte dessus. Laisser vide pour la photo par défaut.', kind: 'image' },
      { key: 'demarches.eyebrow', label: 'Mention au-dessus du titre', help: 'Petit libellé souligné de rouge, affiché en capitales. Par défaut : « Nos services ».' },
      { key: 'demarches.title', label: 'Titre', help: 'Le grand titre du bandeau : le premier mot s’affiche en bleu, la suite en rouge. Par défaut : « Démarches administratives ».' },
      { key: 'demarches.intro', label: 'Texte d’introduction', help: 'Présentation du service de vérification foncière, sous le titre.', multiline: true },
      { key: 'demarches.reassurance', label: 'Engagements du bandeau', help: 'Jusqu’à trois lignes courtes, une par engagement (ex. « Réponse sous 24 à 48h »). Ne jamais y figer un montant : les tarifs se donnent sur devis.', multiline: true },
      { key: 'demarches.bouton', label: 'Texte du bouton', help: 'Le bouton rouge du bandeau, qui ouvre le formulaire de demande. Par défaut : « Faire une demande ».' },
      { key: 'demarches.faq', label: 'Questions fréquentes', help: 'Une question par ligne, au format « Question | Réponse ». Elles s’affichent en liste dépliante au bas de la page (la première est ouverte). Ne promettez ni délai de traitement ni montant que MTM ne peut pas tenir.', multiline: true, format: 'steps' },
      { key: 'demarches.contact-intro', label: 'Texte de la section « Parlons de votre projet »', help: 'Phrase d’accueil au-dessus du formulaire, en bas de la page.', multiline: true },
      { key: 'demarches.prestations', label: 'Prestations administratives', help: 'Une prestation par ligne, au format « Titre | Description ». C’est la liste des services annoncés aux visiteurs.', multiline: true, format: 'steps' },
      { key: 'demarches.prestations-techniques', label: 'Services techniques', help: 'Plans d’architecte, de géomètre… Même format « Titre | Description », une par ligne.', multiline: true, format: 'steps' },
      { key: 'demarches.etapes', label: 'Étapes de la vérification', help: 'Une étape par ligne, au format « Titre | Description ». Ne décrit que la vérification avant achat.', multiline: true, format: 'steps' },
    ],
  },
];

export const TESTIMONIAL_TYPE = 'testimonial';
export const NEWS_KEY_PATTERN = /^news\.(\d+)\.(title|tag|excerpt)$/;

export function slotByKey(key: string): ContentSlot | undefined {
  for (const section of SITE_CONTENT_SECTIONS) {
    const slot = section.slots.find((item) => item.key === key);
    if (slot) return slot;
  }
  return undefined;
}
