# Saisie des pièces (étape 5)

Écran : **Comptabilité › Saisie des pièces** (`/comptabilite/pieces`). Lecture avec `comptabilite:consulter`. Une pièce s'écrit avec `comptabilite:creer`, se corrige ou se supprime au brouillard avec `comptabilite:modifier`, se valide et se contre-passe avec `comptabilite:valider`. Chaque action est tracée dans l'historique des actions.

## Le cycle d'une pièce

1. **Brouillard.** La pièce s'écrit dans un journal, à une date, ligne à ligne. Elle se corrige librement et peut rester déséquilibrée le temps de la saisie. Elle n'a pas encore de numéro.
2. **Validation.** La pièce doit être équilibrée (total du débit = total du crédit), avec au moins deux lignes, dans un mois ouvert. Elle reçoit alors son numéro, par exemple `HA-2026-00012` : journal, exercice, rang. Les numéros se suivent sans trou, journal par journal et exercice par exercice. Si la validation échoue, aucun numéro n'est consommé.
3. **Validée, elle ne bouge plus.** La base de données elle-même refuse qu'on modifie ou supprime une pièce validée, ou l'une de ses lignes, même en passant à côté de l'application. Seul l'ajout d'un justificatif qui manquait reste possible.
4. **Contre-passation.** Une erreur sur une pièce validée se corrige par une nouvelle pièce, dans le même journal, qui reprend les lignes en inversant débit et crédit. Le motif est obligatoire. Une pièce ne se contre-passe qu'une fois, et une contre-passation ne se contre-passe pas.

## Les contrôles à la saisie

Chaque ligne est vérifiée à l'enregistrement, avec un message qui donne son numéro (« Ligne 2 : … ») :

- le compte existe, il est de détail (pas un compte qui regroupe des sous-comptes) et actif ; les comptes de classe 9 ne se saisissent pas ici ;
- un montant au débit ou au crédit, pas les deux, jamais négatif, avec deux décimales au plus ;
- un compte de tiers (collectif : 4011, 4111, 4731…) demande son tiers, et seul un compte de tiers en porte un ;
- une section analytique ne va que sur une charge ou un produit (classes 6 et 7) ; un compte réglé « analytique obligatoire » ne s'en passe pas ;
- la date tombe dans un exercice existant, dans un mois ouvert ;
- une pièce d'un journal de caisse ou de banque passe par le compte de ce journal (5711 pour CA1, par exemple).

Ces contrôles sont refaits à la validation : un compte a pu être mis en sommeil entre-temps.

## L'écran de saisie

- Une grille comme dans Sage : compte, tiers, section, libellé, débit, crédit, échéance. Les totaux et l'écart s'affichent en direct.
- En entrant dans un montant vide, la ligne reçoit ce qui équilibre la pièce.
- Choisir un tiers propose son compte collectif, s'il est réglé dans les paramètres.
- Une ligne sans libellé prend celui de la pièce.
- La nouvelle pièce s'ouvre sur le dernier journal utilisé.
- **Modèles de saisie** : « Garder comme modèle » retient le journal, le libellé et les lignes, sans les montants. « Partir d'un modèle » les rappelle sur une nouvelle pièce.
- **Justificatif** : une facture, un reçu (PDF ou image) se joint à la pièce. Au brouillard, il se remplace ; validée, la pièce reçoit celui qui manquait, sans pouvoir le remplacer.

## Ce qui change ailleurs

- **Plan comptable** : un compte qui a reçu des écritures, au brouillard ou validées, ne se supprime plus ; il se met en sommeil.
- **Exercices** : un mois qui a encore des pièces au brouillard ne se clôture pas. Il faut d'abord les valider ou les supprimer.

## Pour plus tard

- Les opérations de l'ERP (loyers, dépenses, ventes) arriveront d'elles-mêmes au brouillard avec le moteur de comptabilisation (étape 7). Elles porteront alors une autre origine que la saisie à la main.
- La validation en lot des pièces proposées viendra avec l'écran « À comptabiliser » de la même étape.
