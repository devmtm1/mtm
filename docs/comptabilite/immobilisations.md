# Immobilisations et amortissements (étape 14)

L'écran **Comptabilité › Immobilisations** (`/comptabilite/immobilisations`) tient le registre des biens durables de MTM : véhicules, ordinateurs, mobilier, aménagements… Pour chaque bien, il calcule l'amortissement mois par mois, c'est-à-dire la part de sa valeur qui s'use chaque mois. Il passe aussi ces montants en comptabilité et enregistre la sortie du bien quand il est vendu ou jeté.

## La fiche d'un bien

Chaque fiche se crée sur sa propre page, avec le bouton « Nouvelle immobilisation ». Elle porte un numéro, par exemple **IMM-0001**, et contient :

- **L'objet du patrimoine** : on peut relier la fiche à un objet du patrimoine matériel, celui qui porte l'étiquette « MTM 0003 ». Ce lien est facultatif. La désignation, la date et le prix d'achat et le fournisseur de l'objet complètent alors les champs encore vides.
- **Les comptes** :
  - le compte d'immobilisation, en classe 2 ;
  - le compte d'amortissement (28…) et le compte de dotation (681…). L'écran les propose d'après le premier : par exemple 2451 donne 2845 et 6813. On peut les changer.
- **La section analytique**, qui se reporte sur la dotation de chaque mois.
- **Les dates** :
  - la date d'acquisition ;
  - la date de mise en service. L'amortissement commence le mois de la mise en service.
- **Les montants** :
  - la valeur d'origine : le prix hors taxe récupérable, avec les frais d'installation ;
  - la valeur résiduelle, souvent 0.
- **La durée d'amortissement** en mois. Un terrain ne s'amortit pas : il suffit de décocher « Le bien s'use et s'amortit ».
- **« Dotations passées ici à partir de »** : pour un bien qui était déjà amorti avant l'arrivée du logiciel, les mois d'avant sont déjà dans les comptes, grâce à la reprise. L'écran ne les passe pas une seconde fois.

Un **composant** est une partie d'un bien qui s'use à un autre rythme, par exemple un moteur ou une toiture. Il a sa propre fiche, rattachée au bien, avec sa propre durée.

Dès qu'une dotation est passée, ou que le bien est sorti, la fiche est figée : on ne peut plus changer les comptes, la valeur, la durée ni les dates. La désignation, la section et les notes restent modifiables. Pour corriger le reste, il faut d'abord contre-passer les pièces de dotation. Une fiche se supprime seulement si elle n'a ni dotation, ni sortie, ni composant.

## Le calcul

L'amortissement est **linéaire, par mois entier** :

- la dotation d'un mois = (valeur d'origine − valeur résiduelle) ÷ nombre de mois, arrondie au franc ;
- le **dernier mois prend l'arrondi**, si bien que la somme des dotations est exactement égale à la valeur à amortir ;
- le mois de mise en service compte en entier, quel que soit le jour.

Exemple, un véhicule de 14 500 000 F sur 5 ans (60 mois), mis en service en mars 2026 :

- de mars 2026 à janvier 2031 : 59 mois à 241 667 F ;
- en février 2031, le dernier mois : 241 647 F ;
- au total : 14 500 000 F ;
- en 2026, 10 mois : 2 416 670 F.

La fiche montre le tableau d'amortissement **par année**, puis **mois par mois** avec la pièce de chaque dotation déjà passée. Le bouton « Tableau d'amortissement » donne ce tableau en PDF. Le registre donne aussi l'**état des immobilisations** à une date, en PDF.

## Les dotations du mois

Le haut du registre montre ce qui reste à passer jusqu'à la fin du mois choisi. Le bouton « Passer les dotations » crée **une seule pièce validée** pour toutes les fiches :

- dans le journal d'opérations diverses ;
- datée du dernier jour du mois ;
- avec la référence `AMORT AAAA-MM`.

Pour chaque fiche, elle passe :

- au débit, le compte de dotation (681…), avec la section ;
- au crédit, le compte d'amortissement (28…).

Les mois oubliés sont rattrapés dans la même pièce. Un mois déjà passé ne se passe pas une seconde fois. En revanche, les mois d'un **exercice précédent** doivent être passés d'abord, sur cet exercice-là : l'écran les signale et bloque le bouton.

Pour annuler des dotations, on **contre-passe** leur pièce dans *Saisie des pièces*. Les mois concernés redeviennent « à passer ».

## La sortie du bien

La sortie se saisit sur la fiche elle-même, avec le bouton « Sortir ce bien ». Il y a deux cas :

- **la cession** : le bien est vendu ou donné, avec un prix, qui peut être 0 ;
- **la mise au rebut** : le bien est détruit ou jeté.

La sortie commence par passer les dotations qui manquent jusqu'au mois de la sortie, ce mois compris. Elle crée ensuite une pièce validée :

| Compte | Débit | Crédit |
| --- | --- | --- |
| Amortissement (28…) | le cumul des amortissements | |
| Valeur comptable des cessions (811 ou 812) | la valeur nette | |
| Le bien (2…) | | la valeur d'origine |
| Créance sur cession (4851 ou 4852) ou banque, si un prix est indiqué | le prix | |
| Produit de cession (821 ou 822), si un prix est indiqué | | le prix |

Après la sortie, le bien a une valeur nette de 0 et un cumul d'amortissement de 0 dans les comptes. La différence entre le compte 82 et le compte 81 donne la plus-value ou la moins-value. L'écran l'estime avant de valider.

Pour annuler une sortie, on contre-passe sa pièce : la fiche revient en service.

**Important** : la comptabilité ne sort pas l'objet du patrimoine matériel toute seule. L'écran rappelle de le faire, avec un lien vers la fiche de l'objet.

## À confirmer par l'expert-comptable

- La méthode : linéaire, par mois entier. Le mois de mise en service et le mois de sortie comptent en entier ; il n'y a pas de prorata au jour près.
- L'arrondi au franc, avec le reste sur le dernier mois.
- Les comptes proposés :
  - pour un bien du compte 2X : amortissement 28X ;
  - pour les immobilisations incorporelles (21…) : 6812, 811, 821 et 4851 ;
  - pour les autres biens : 6813, 812, 822 et 4852.
- Les durées d'amortissement à retenir pour chaque type de bien. Le logiciel n'en impose aucune.

## Pour essayer en local

La base jetable contient deux fiches **fictives** :

- un véhicule de 14 500 000 F sur 5 ans. Les dotations de mars à octobre 2026 sont déjà dans les comptes, celle de novembre reste à passer ;
- des ordinateurs de 600 000 F sur 3 ans, mis en service en novembre 2026.
