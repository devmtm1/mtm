# Visites de terrain

Quand l'équipe MTM se rend sur un terrain (première visite, suivi, contre-visite), elle enregistre **à son retour**, sur la
plateforme : ce qu'elle a vu, ses photos, une vidéo courte et le rapport. Pas de mode hors-ligne : la saisie se fait de retour
du site, avec du réseau.

## Où le trouver

- Menu **Biens à vendre → Visites de terrain** (`/visites`), ou **+ Nouveau → Visite de terrain**.
- Une visite se rattache à un **terrain du catalogue** ou à un **lieu libre** (terrain pas encore au catalogue).

## Ce qui est enregistré

Référence `VT-AAAA-NNNN`, date et heure, motif, équipe présente, position GPS (optionnelle, « 14.4167, -16.9667 » ou
« 14,4167 ; -16,9667 »), constats (accès, environnement, occupation, constructions, risques), observations, **conclusion**
(rien à signaler / à surveiller / à traiter) et la suite à donner.

Fichiers : photos (réduites à 2000 px avant l'envoi), **vidéos courtes** (50 Mo au plus), rapports (PDF, Word…). 60 fichiers
au plus par visite. Chaque ajout et retrait est tracé dans le journal d'audit.

## Compte rendu PDF

Bouton **Compte rendu PDF** sur la fiche : constats, conclusion et jusqu'à 12 photos, généré à la demande.

## Droits

Permissions `visites:consulter`, `visites:creer`, `visites:modifier`, `visites:exporter`.
Accordées par le seed : commercial, responsables (commercial, gestion locative, démarches, construction), manager, direction.
Un commercial ne voit que ses visites et celles de ses terrains ; les rôles de supervision voient tout. Seuls l'auteur et
les rôles de supervision modifient une visite.

## Alerte

Une visite conclue **« à traiter »** notifie les personnes qui peuvent valider les terrains (événement `visite_a_traiter`,
réglable dans les préférences de notification).

## Mise en production

1. La migration `20261201090000_visites_terrain` et le seed (permissions `visites:*`) s'appliquent au déploiement de `main`.
2. Les fichiers sont stockés sur Cloudinary (privés, liens signés) : **ils ne sont pas dans les sauvegardes de la base**.
3. Tester un vrai envoi (photo, vidéo, PDF) après le déploiement : impossible à vérifier en local (clés factices).
4. La CSP autorise `https://api.cloudinary.com` (images et médias) : les liens privés y redirigent.
