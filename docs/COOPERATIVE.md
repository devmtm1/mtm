# Coopérative d’habitat

Page du site public destinée aux coopératives d’habitat, associations, amicales, mutuelles et groupements qui cherchent des terrains pour leurs membres (cahier des charges « Coopérative d’habitat », MTM Immobilier SUARL). Adresse : **`/cooperative-habitat`**, dans le menu principal (ordinateur, mobile et pied de page).

Gestion dans le back-office : **Administration → Site web → Coopératives d’habitat** (`/content/cooperatives/terrains`, `…/realisations`, `…/demandes`). Les textes de la page : **Site web → Contenus du site → Coopérative d’habitat**.

## La page

Au dessin de la maquette « Template_visuel_Cooperative_Habitat_MTM » :

1. **Bannière** : titre, sous-titre et texte à gauche sur bleu marine, photo à droite fondue dans le bleu (par défaut, le visuel de la maquette `public/bandeaux/cooperative-habitat.jpg`, à remplacer par une photo réelle). Les trois boutons du cahier (« Découvrir nos réalisations », « Consulter les terrains disponibles », « Demander une proposition ») sont sous le texte.
2. **Bandeau blanc des engagements** (cinq, icônes rouges), posé sur le bas de la bannière.
3. **Deux panneaux côte à côte** :
   - bandeau bleu **« Nos réalisations avec des coopératives »** : tableau (coopérative, site, parcelles × superficie, année, statut coché vert) puis jusqu’à trois photos légendées ; chaque nom ouvre la fiche du projet (`/cooperative-habitat/realisations/<adresse>`). **Sans réalisation publiée, le panneau disparaît** et les produits prennent toute la largeur : aucun nom ni chiffre n’est écrit dans le code ;
   - bandeau rouge **« Nos produits disponibles pour les coopératives »** : cartes (photo et nom en surimpression, « 300 m² – Titre Foncier », prix en rouge, « Voir le site → »). Le bouton **Filtrer** du bandeau déplie les six filtres combinables (région ou localité, superficie, budget, document foncier, nombre de parcelles, disponibilité) avec remise à zéro. Une information non publiée (prix « sur demande », nombre de parcelles inconnu) n’écarte pas un terrain ; un nombre connu et insuffisant l’écarte. Disponibles en tête, indisponibles en dernier.
4. **Bande « Notre accompagnement pour votre coopérative »** : cinq étapes reliées par des flèches, et le bouton rouge WhatsApp « Demander une proposition pour votre coopérative » (clic compté).
5. Puis ce que le cahier demande en plus de la maquette : **Nos services aux coopératives** et le **formulaire de demande de partenariat**.
6. **Fiche d’un terrain** (`/cooperative-habitat/terrains/<adresse>`) : galerie, description, localisation, superficies, titre, prix, disponibilité, conditions commerciales validées, bouton **Demander une offre**, **fiche PDF**, WhatsApp, formulaire déjà rattaché au terrain.

Dans le menu, l’entrée « Coopératives » devient une pastille rouge sur cette page, comme sur la maquette.

## Règles commerciales tenues par le code

- **Titre Foncier ou Bail seulement** : l’API refuse tout autre document foncier, et le site ne lit que ces deux-là. (La maquette visuelle montrait aussi « Délibération » et « NICAD » : écartés, conformément au § 4.4 du cahier.)
- **Prix et disponibilités ne sont jamais dans le code** : ils se changent dans le back-office (fiche du terrain, ou liste déroulante « Disponibilité » directement sur la carte).
- **Rien n’est public sans publication** ; créer (`content:creer`) et publier (`content:publier`) sont deux droits distincts. Publier une réalisation demande une confirmation qui rappelle de vérifier qu’elle est réelle et que l’organisation accepte d’être citée.
- Les prix affichés sont dits **indicatifs** partout (cartes, fiche, PDF, accusé de réception).

## Demandes de partenariat

Le formulaire reprend les champs du § 4.8 ; obligatoires : nom de la coopérative, représentant, fonction, téléphone, e-mail, consentement. À l’envoi :

- la demande est **enregistrée** (date du consentement comprise) et apparaît dans l’onglet **Demandes**, avec le terrain demandé s’il y en a un ;
- un **e-mail** part à l’adresse désignée dans Contenus du site › Coopérative d’habitat › « E-mail qui reçoit les demandes » (à défaut : le circuit des autres messages du site, `CONTACT_NOTIFY_EMAIL` puis l’e-mail de contact) ; cette adresse n’est **jamais servie au site public** ;
- la **cloche** prévient les titulaires de `contact:modifier` ;
- le demandeur reçoit un **accusé de réception** par e-mail, et la page affiche une confirmation avec un bouton WhatsApp.

Protection : limite de débit (comme les autres formulaires, `CONTACT_RATE_LIMIT_MAX` / `_TTL`), champ piège à robots, validation côté site et côté API. Un e-mail qui ne part pas n’annule jamais la demande.

Suivi : statut (nouvelle, en cours, traitée, sans suite) et note interne. **Export CSV** (point-virgule, accents lisibles dans Excel, formules neutralisées), filtrable par statut et par terrain.

## Mesure des conversions

Formulaires envoyés (nombre de demandes) et **clics WhatsApp** de la page, comptés sans cookie ni identifiant (table `cooperative_clics`, avec le terrain quand le clic vient d’une fiche). Synthèse sur 30 jours en tête de l’écran du back-office ; par terrain, nombre de demandes et de clics sur sa carte.

## Droits

| Action | Permission |
| --- | --- |
| Voir l’écran, terrains et réalisations | `content:consulter` |
| Créer | `content:creer` |
| Modifier, photos, logo, disponibilité | `content:modifier` |
| Publier / retirer du site | `content:publier` |
| Supprimer | `content:supprimer` |
| Voir et exporter les demandes | `contact:consulter` |
| Suivre une demande (statut, note) | `contact:modifier` |

Aucune nouvelle permission : celles du site et des demandes du site existantes s’appliquent.

## Technique

- API : `apps/api/src/modules/cooperative` (routes publiques sous `/api/cooperative/…`, gestion sous `/api/cooperative/admin/…`). Tables `cooperative_projects`, `cooperative_offers`, `cooperative_medias` (10 photos au plus par fiche, la première est la couverture), `cooperative_requests`, `cooperative_clics`.
- Migration : `apps/api/prisma/migrations/20261231090000_cooperative_habitat`. **À appliquer en production seulement sur instruction** (`prisma migrate deploy`).
- Site : `apps/public-web/src/pages/Cooperative*.tsx`, `components/cooperative/`, `utils/cooperative.ts` (textes par défaut, filtres, validation).
- Back-office : `apps/backoffice/src/app/features/content/cooperatives/`.
- SEO : titre et description par page, adresses lisibles (`ndayane-petite-cote`), textes alternatifs (légendes des photos), données structurées (fil d’Ariane, `Service`, liste des terrains, `Product`/`Offer` par terrain).
- Tests : `cooperative.spec.ts` (API), `test/cooperative.e2e-spec.ts` (parcours complet sur base jetable), `utils/cooperative.spec.ts` et `pages/CooperativePage.spec.tsx` (site).

## À valider par MTM avant la mise en ligne

- Les **terrains** du catalogue initial (Ndayane, Diender, Yenne Ndoukhoura, Malicounda – Keur Malick Ba, Sebikhotane, Kounoune) : disponibilité, superficies, document foncier et prix, puis saisie et publication.
- Les **réalisations** réelles et l’accord de chaque organisation pour apparaître sur le site.
- Les **modalités de paiement** de chaque site (affichées telles que saisies).
- L’adresse e-mail qui reçoit les demandes, et la photo du bandeau (photo réelle d’un site ou d’une rencontre).
- Le texte du consentement du formulaire, au regard de la loi sénégalaise sur les données personnelles (CDP).
