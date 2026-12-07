# Clôture de l'exercice (étape 16)

L'écran **Comptabilité › Clôture de l'exercice** (`/comptabilite/cloture-exercice`) prépare la fin d'une année comptable. Il ouvre de lui-même sur le plus ancien exercice encore ouvert ; on peut en choisir un autre dans la liste. La page **Exercices** y mène aussi, par le bouton « Préparer la clôture de l'exercice ».

Il se fait en trois temps : les régularisations, la clôture, puis l'affectation du résultat après l'assemblée.

## 1. Les régularisations de fin d'année

Elles rattachent à la bonne année ce qui ne l'est pas encore. Le bouton « Nouvelle régularisation » ouvre une page de saisie.

| Type                            | Quand                                                       | Écriture                                                  |
| ------------------------------- | ----------------------------------------------------------- | --------------------------------------------------------- |
| Charge à payer                  | une charge de l'année dont la facture n'est pas arrivée     | charge (6…) au débit, 4081 au crédit, avec le fournisseur |
| Produit à recevoir              | un produit de l'année pas encore facturé                    | 4181 au débit, avec le client ; produit (7…) au crédit    |
| Charge constatée d'avance       | une charge passée cette année qui concerne l'année suivante | 476 au débit, charge au crédit                            |
| Produit constaté d'avance       | un produit passé cette année qui concerne l'année suivante  | produit au débit, 477 au crédit                           |
| Provision pour créance douteuse | une créance qui risque de ne pas être payée                 | 6594 au débit, 4912 au crédit                             |

Chaque régularisation s'écrit **au brouillard, au dernier jour de l'exercice**. On la valide ensuite dans la saisie des pièces, où la page l'ouvre directement. Décembre doit donc être encore ouvert.

Les quatre premiers types **s'annulent d'eux-mêmes au premier jour de l'exercice suivant** : c'est l'extourne, écrite à la clôture. Quand la vraie facture arrive, elle se passe normalement. La provision, elle, ne s'extourne pas : sa reprise se passe à part, quand on sait si la créance est payée.

## 2. La clôture

Cinq contrôles doivent être au vert :

- l'exercice précédent est clôturé (les exercices se clôturent dans l'ordre) ;
- les douze mois sont clôturés (voir [cloture-mois.md](cloture-mois.md)) ;
- rien n'est au brouillard ;
- chaque compte de bilan qui a un solde passe bien à l'année suivante (son « report à nouveau » dans le plan comptable n'est pas « aucun ») ;
- l'exercice suivant existe : il reçoit les à-nouveaux.

« Clôturer l'exercice » fait tout, en une seule opération :

1. **Le résultat** est arrêté : produits moins charges (classes 6, 7 et 8).
2. **Les à-nouveaux** s'écrivent dans l'exercice suivant, au journal des à-nouveaux (AN), datés de son premier jour, et validés :
   - les comptes de bilan (classes 1 à 5) par leur solde, tiers par tiers ;
   - les comptes suivis en détail (clients, fournisseurs, mandants…) par leurs **écritures non lettrées**, une à une, avec leur libellé et leur échéance, pour les lettrer l'année suivante ;
   - le résultat sur **131** (bénéfice) ou **139** (perte).
3. **Les régularisations sont extournées** au premier jour de l'exercice suivant.
4. **L'exercice est verrouillé** : plus aucune écriture ne peut y être passée ni modifiée. La clôture ne se défait pas.

Si le premier mois de l'exercice suivant est déjà clôturé, les à-nouveaux et les extournes s'y écrivent quand même, et ses soldes gardés sont recalculés.

Si l'exercice suivant a déjà ses soldes d'ouverture **repris de Sage** (la bascule, voir [reprise.md](reprise.md)), la clôture n'écrit ni à-nouveaux ni extournes : la reprise les contient déjà.

## Les à-nouveaux provisoires

Tant qu'un exercice n'est pas clôturé, l'exercice suivant tourne avec des **à-nouveaux provisoires**, comme dans Sage. La balance et le grand livre reprennent comme ouverture les soldes de bilan de l'exercice précédent et son résultat du moment. Ils sont recalculés à chaque lecture. L'écran des états le signale. La clôture les remplace par les vrais : un test vérifie qu'ils sont identiques.

## 3. L'affectation du résultat

Une fois l'exercice clôturé, et après l'assemblée qui approuve les comptes, le bouton « Affecter le résultat » ouvre une page de saisie. On y répartit le résultat entre :

- la réserve légale (111) ;
- les réserves diverses (1188) ;
- le report à nouveau (121 créditeur, ou 129 débiteur pour une perte) ;
- les dividendes (465, avec le code de l'associé).

Le total doit égaler le résultat. La pièce est validée dans l'exercice suivant, à la date de l'assemblée, et solde 131 (ou 139). Elle ne se passe qu'une fois.

## Droits

- Saisir une régularisation : la permission « créer » de la comptabilité.
- Clôturer l'exercice et affecter le résultat : la permission « administrer ».

## À confirmer avec l'expert-comptable

- Les comptes proposés : 4081, 4181, 476, 477, 4912 et 6594 pour les régularisations ; 131 et 139 pour le résultat ; 111, 1188, 121, 129 et 465 pour l'affectation.
- Le traitement des provisions l'année suivante (reprise sur 7594).
- Qui peut clôturer l'exercice.

## Pour essayer en local

`npm run dev:local` ajoute une activité **fictive** en 2025 : 1 000 000 F d'honoraires, la TVA payée, 600 000 F de loyer du bureau. Cela fait un bénéfice de 400 000 F. Décembre 2025 reste ouvert.

Avec awa.ndiaye@mtm.test :

1. Ouvrir **Clôture de l'exercice** : 2025 est proposé, avec un bénéfice de 400 000 F. Le contrôle des mois est rouge, car décembre est ouvert. Dans les états de 2026, une ligne signale les à-nouveaux provisoires de 2025.
2. « Nouvelle régularisation » : une charge à payer sur 6052, 50 000 F, avec le fournisseur Senelec. La valider dans la pièce qui s'ouvre. Le bénéfice passe à 350 000 F.
3. **Clôture du mois** : décembre 2025 est proposé, tout au vert. Le clôturer.
4. Revenir à **Clôture de l'exercice** : les cinq contrôles sont au vert. Clôturer 2025. Les à-nouveaux arrivent en 2026 au 01/01/2026, avec la caisse 5711 à 400 000 F et 131 à 350 000 F. La charge à payer est extournée. Une écriture datée de 2025 est refusée.
5. « Affecter le résultat » : par exemple 35 000 F en réserve légale et 315 000 F en report à nouveau, à une date de décembre 2026.

L'exercice 2026 ne peut pas encore se clôturer en local, puisque décembre 2026 n'est pas terminé. Pour voir les à-nouveaux provisoires d'un exercice ouvert, créez 2027 dans **Exercices** : ses états partent des soldes de 2026.
