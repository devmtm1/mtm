# Clôture du mois (étape 15)

L'écran **Comptabilité › Clôture du mois** (`/comptabilite/cloture-mois`) prépare la fermeture d'un mois. Il ouvre de lui-même sur le plus ancien mois terminé et encore ouvert ; on peut en choisir un autre dans la liste.

Une fois clôturé, un mois n'accepte plus aucune écriture, ni nouvelle ni modifiée. Les mois se clôturent dans l'ordre, et seulement une fois terminés.

## Les contrôles

Chaque contrôle est au vert ou au rouge. Tant qu'un seul est rouge, le bouton « Clôturer » reste grisé, et le serveur refuse aussi la fermeture.

Chaque contrôle rouge dit ce qui manque et donne un bouton « Régler » vers la page où le corriger. Le bouton « Refaire les contrôles » relit tout après une correction.

| Contrôle | Au vert quand… | Où le régler |
| --- | --- | --- |
| Rien au brouillard | toutes les pièces du mois sont validées (ou supprimées) | Saisie des pièces |
| Opérations de l'ERP passées en comptabilité | aucune opération datée jusqu'à la fin du mois n'est en erreur ou en attente | À comptabiliser |
| Caisses clôturées chaque jour | chaque caisse active est clôturée chaque jour du mois, sauf le dimanche, et aucun écart n'attend de décision | Finances › Trésorerie |
| Banques rapprochées au dernier jour | chaque banque qui a des écritures ou un relevé a son état de rapprochement au dernier jour du mois, sans écart, et rien n'a changé depuis | Pointage bancaire |
| Dotations aux amortissements passées | aucune dotation reste à passer jusqu'à la fin du mois | Immobilisations |
| TVA du mois liquidée | la TVA du mois est liquidée et toujours à jour, ou il n'y a pas de TVA ce mois-ci | TVA et retenues |
| Comptes des propriétaires | pour chaque propriétaire, son compte égale ce que la gestion lui doit à la fin du mois | Plan tiers |

Le contrôle sur les caisses suit la règle des Finances : une caisse se clôture tous les jours, même sans opération. Les jours d'avant son solde initial ne comptent pas.

## Les comptes des propriétaires

Pour chaque propriétaire, le contrôle compare deux montants à la fin du mois :

- **La comptabilité** : le solde de son compte tiers sur son compte collectif (471…), dans l'exercice, à-nouveaux compris.
- **La gestion** : ce que l'ERP lui doit, calculé à partir de trois éléments :
  - ses loyers et séjours encaissés, moins les honoraires de gestion retenus (TVA comprise) ;
  - pour chaque vente d'un terrain qu'il a confié, l'encaissé moins la commission de MTM ;
  - moins les reversements déjà payés.

Le calcul de la gestion reprend celui des pièces : mêmes taux, mêmes arrondis. Si un montant diffère, c'est souvent :

- une écriture saisie à la main sur le compte du propriétaire ;
- une opération pas encore passée en comptabilité ;
- un taux changé après coup.

## La fermeture

« Clôturer » ferme le mois. Dans la même opération, le logiciel garde les **soldes du mois**, compte par compte et tiers par tiers.

Les états (balance, et tout ce qui s'appuie dessus) reprennent ces soldes pour les mois clôturés au lieu de relire chaque écriture. Le résultat est le même, plus rapide. Un test vérifie que la balance est identique avant et après la clôture.

Les mois déjà clôturés avant cette étape ont reçu leurs soldes au moment de la mise à jour.

## La réouverture

Seul le dernier mois clôturé peut être rouvert. Il faut la permission de rouvrir et un motif, consigné dans l'historique des actions. Les soldes gardés du mois sont alors effacés : les états relisent ses écritures jusqu'à la prochaine clôture.

La page **Exercices** mène à cet écran par le bouton « Préparer la clôture ».

## À confirmer

- Qui peut clôturer : aujourd'hui, la permission « valider » de la comptabilité.
- Le contrôle des caisses reprend la règle des Finances : clôture chaque jour sauf le dimanche.
- Le contrôle des propriétaires utilise les taux actuels (honoraires, TVA). Un taux modifié en cours d'année fera apparaître un écart sur les encaissements plus anciens.
- Les retenues sur caution versées au propriétaire passent sur son compte, mais pas encore dans ce que la gestion lui doit. Si ce cas se présente, l'écart apparaîtra.

## Pour essayer en local

Les loyers de démonstration d'octobre et de novembre n'avaient pas d'écriture : `npm run dev:local` les ajoute (fictif). Ceux d'octobre entrent dans une reprise au 1er novembre (journal AN), celui de novembre passe sur la banque d'essai avec sa ligne de relevé. Le compte du propriétaire est donc au vert.

Depuis l'étape 16, l'écran propose d'abord décembre 2025, laissé ouvert pour essayer la clôture de l'exercice (voir [cloture-exercice.md](cloture-exercice.md)) : choisissez novembre 2026 dans la liste.

Avec awa.ndiaye@mtm.test, novembre 2026 refuse d'abord de se fermer. Il a :

- une pièce au brouillard : la valider ;
- les dotations de novembre à passer (258 334 F) ;
- la TVA de novembre à liquider (TVA due 29 700 F) ;
- la banque d'essai sans état de rapprochement au 30 novembre : suivre l'essai de [rapprochement.md](rapprochement.md), solde du relevé 1 493 250 F.

Une fois ces points réglés, les sept contrôles sont au vert et novembre se ferme. L'écran passe alors à décembre, encore en cours.
