# La reprise à la date de bascule (étape 10)

Le jour où la comptabilité passe de Sage à l'ERP s'appelle la **date de bascule**. La reprise se fait en deux temps, sur l'écran **Comptabilité › Reprise à la bascule** (`/comptabilite/reprise`).

## 1. Les soldes d'ouverture

On exporte de Sage la **balance** à la veille de la bascule : la balance générale et la balance des tiers, réunies dans un seul fichier (Excel, CSV ou texte). L'ERP la lit et en fait **une pièce du journal des à-nouveaux (AN)**, datée du premier jour du mois de bascule.

- **Les colonnes reconnues** : « N° compte » ; « Tiers » (le code CLI…, PRO…, LOC…, FRS…, ou le nom s'il est unique) ; « Section » ; puis soit « Solde débiteur » et « Solde créditeur », soit « Débit » et « Crédit », soit une seule colonne « Solde » (positive au débit). Les numéros Sage sur 8 chiffres (57110000) sont lus sans leurs zéros (5711). Les lignes de total et les lignes vides sont ignorées ; un solde nul n'est pas écrit.
- **Chaque ligne est contrôlée comme une écriture** : le compte existe, il est de détail et actif ; un compte de tiers a son tiers ; une section est présente si le compte l'exige. Une ligne refusée l'est avec sa raison.
- **L'aperçu n'écrit rien** : on voit les soldes lus, les lignes refusées et les totaux.
- **La balance n'est chargée que si elle est équilibrée et sans ligne refusée.** Une balance déséquilibrée est refusée, avec l'écart.
- **Recharger remplace** la pièce tant qu'elle est au brouillard : on peut corriger le fichier et recommencer autant de fois qu'il faut, sans doublon.
- Une fois la pièce **validée**, elle ne se remplace plus. Pour reprendre des soldes faux, on contre-passe la pièce dans la saisie, puis on recharge la balance corrigée.

Si des pièces sont datées d'avant la bascule (des essais, par exemple), l'écran le signale : elles s'ajouteraient aux soldes de Sage.

## 2. Les mois depuis la bascule

Les opérations enregistrées dans l'ERP avant que la comptabilité y soit branchée n'ont pas d'écriture. La reprise les rattrape **mois par mois, dans l'ordre** :

- « **Reprendre ce mois** » donne une écriture à chaque opération du mois qui n'en a pas encore (opérations financières, mouvements de fonds, loyers, séjours, cautions, reversements, ventes, missions, chantiers), dans son état d'aujourd'hui : une opération annulée depuis ne donne rien. Les pièces sont proposées au brouillard, exactement comme une opération du jour.
- Le mois est **complet** quand plus rien n'attend : aucune opération sans écriture, aucune en erreur, aucune pièce au brouillard. Le mois suivant ne se reprend qu'ensuite.
- **Rejouer un mois ne crée rien en double** : seules les opérations qui n'ont encore aucune écriture sont reprises.
- La reprise des mois demande que la pièce des soldes d'ouverture soit **validée**.

Une opération datée d'**avant** la bascule n'est jamais écrite par le moteur : elle est déjà comprise dans les soldes de Sage. Son événement passe en « ignoré », avec cette raison.

## Le contrôle

Après le chargement, **Balance à la date de bascule** (lien sur l'écran) ouvre la balance de l'ERP arrêtée à cette date : elle doit être identique à celle de Sage.

## Limites connues

- Une opération d'avant la bascule **annulée après** la bascule (un loyer de septembre rejeté en novembre) n'a pas de pièce à contre-passer, alors que les soldes de Sage la comptent. L'annulation passe « en erreur » dans « À comptabiliser », avec cette explication. On la passe à la main en opérations diverses, puis on l'ignore. Ce contrôle ne voit que les opérations enregistrées depuis le branchement de la comptabilité (étapes 7 à 9). Une opération plus ancienne, annulée après la bascule, est ignorée sans alerte. Avant la mise en service, il faut donc vérifier avec la comptable les annulations du premier mois.
- Les soldes d'ouverture sont pris au **premier jour d'un mois**. Une bascule en milieu de mois n'est pas prévue.

## Essai en local

Le fichier [exemples/balance-sage-exemple.csv](exemples/balance-sage-exemple.csv) est une balance **fictive**, faite pour la base de `npm run dev:local`. Ses montants n'ont aucun rapport avec MTM. Il contient un capital, une banque, une caisse, un locataire désigné par son nom et un client, un propriétaire et un fournisseur désignés par leur code. Il contient aussi des lignes de total.

1. Avec awa.ndiaye@mtm.test : **Comptabilité › Reprise à la bascule**, mois de bascule **novembre 2026**, déposer le fichier. L'aperçu affiche 7 soldes et 5 500 000 F au débit comme au crédit.
2. « Charger les soldes », puis « Ouvrir la pièce » et la valider.
3. « Balance à la date de bascule » : la balance de l'ERP au 01/11/2026 est celle du fichier.
4. « Reprendre ce mois » sur novembre 2026, contrôler et valider les pièces dans « À comptabiliser », puis décembre 2026.
