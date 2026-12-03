# Paramètres de la comptabilité (étape 3)

Écran : **Comptabilité › Paramètres comptables** (`/comptabilite/parametres`). Lecture avec `comptabilite:consulter`, modification avec `comptabilite:administrer`. Chaque changement est tracé dans l'historique des actions.

## Ce que l'écran contient

| Onglet | Rôle | Règle contrôlée |
| --- | --- | --- |
| À rattacher | Chaque caisse, banque ou portefeuille de l'ERP et chaque catégorie de Finances, avec son compte comptable | Trésorerie en classe 5, dépense en classe 6, recette en classe 7 ; compte de détail et actif ; un compte de classe 5 ne suit qu'une seule caisse ou banque |
| Journaux | VT, HA, GL, OD, AN, plus un journal par caisse ou banque (BQ1, CA1, MM1…), créé au rattachement | Un journal de trésorerie a forcément un compte de classe 5 ; les pièces y seront numérotées sans trou, exercice par exercice |
| Taxes | TVA collectée, TVA déductible, retenues à la source : taux et compte | Compte de classe 4 ; taux de 0 à 100 %, deux décimales au plus |
| Analytique | VEN, LOC, SEJ, DEM, LOT, CON, STR | Code unique |
| Articles | Les prestations facturées : compte de produit, TVA, section | Compte de classe 7 ; TVA collectée seulement |

Rien ne se supprime : ce qui ne sert plus se met en sommeil. Un compte du plan qui sert à un journal, une taxe, un article ou un rattachement ne peut pas être supprimé.

## Rien n'est imposé

Aucune donnée n'est chargée en production. Les journaux et les sections usuels se créent d'un clic, depuis l'écran. Les comptes de la colonne « Proposé » ne sont que des suggestions : rien n'est rattaché sans un clic.

| Élément | Proposition | À valider |
| --- | --- | --- |
| Caisse | 5711 | Compte de la caisse du siège |
| Banque | 5211 | Un sous-compte par banque (521100 CBAO…) si MTM en a plusieurs |
| Wave, Orange Money | 552 | Un sous-compte par portefeuille : les deux ne peuvent pas partager 552 |
| Salaires | 6611 | |
| Loyer des bureaux | 6222 | |
| Fournitures | 6047 | |
| Honoraires externes | 6324 | |
| Transport | 6181 | |

Les autres catégories (communication, électricité et internet, impôts et taxes, autres dépenses, et toutes les recettes) n'ont pas de proposition : leur compte dépend de la pratique du cabinet.

## Questions pour l'expert-comptable

1. **Journaux.** Garde-t-on les codes VT, HA, GL, OD, AN et BQ1, CA1, MM1, ou reprend-on ceux du dossier Sage ?
2. **Banques et portefeuilles.** Quels sous-comptes ouvrir sous 521 et 552 (un par banque, un pour Wave, un pour Orange Money) ?
3. **TVA.** Quel taux, et sur quels comptes : 4432 (prestations de services) pour la TVA collectée ? 4452 ou 4454 pour la TVA déductible ?
4. **Retenues à la source.** Quelles retenues MTM pratique-t-elle (loyers, prestataires, salaires), à quels taux et sur quels comptes 447x ?
5. **Catégories.** Quel compte pour chaque catégorie sans proposition ? Les propositions du tableau conviennent-elles ?
6. **Articles.** Quelles prestations facturées (honoraires de gestion, commissions de vente, missions de démarches…) et sur quels comptes 706x ou 707x ?

Dans le jeu de données local (`npm run dev:local`), un code taxe TVA18 sur 4432 sert seulement d'exemple pour l'essai.
