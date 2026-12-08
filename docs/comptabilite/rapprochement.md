# Rapprochement bancaire en comptabilité (étape 12)

Le relevé de la banque (ou l'historique Wave, Orange Money) s'importe toujours dans **Suivi financier › Contrôle des relevés**, qui le compare aux mouvements de trésorerie. La comptabilité s'en sert à son tour : chaque ligne du relevé est **pointée** sur l'écriture qui lui répond, sur le compte 52x ou 55x rattaché à la banque. Ce qui reste de part et d'autre explique, à la fin du mois, la différence entre le solde du relevé et le solde comptable.

Écran : **Comptabilité › Pointage bancaire** (`/comptabilite/rapprochement`), aussi accessible par le bouton « Pointer en comptabilité » de l'écran de Finances.

## Le pointage

- On choisit la banque et le mois. À gauche, les lignes du relevé **pas encore en comptabilité** ; à droite, les écritures du compte **pas encore passées en banque**.
- **Pointage automatique** : une ligne du relevé est pointée sur l'écriture de même montant (une entrée en banque répond à un débit du compte), à cinq jours près, la même référence (numéro de chèque, de virement) l'emportant. Ce qui est ambigu (deux écritures possibles) attend un pointage à la main.
- **À la main** : cliquer une ligne du relevé et une écriture, puis « Pointer ». Les montants doivent être égaux.
- **Dépointer** (dans « Pointées ce mois ») : les deux lignes reviennent en suspens. Les écritures ne bougent jamais.
- Seules les pièces validées se pointent ; les à-nouveaux (soldes d'ouverture) ne se pointent pas.

## Comptabiliser une ligne du relevé

Les frais, agios ou intérêts n'ont souvent pas d'écriture : « Comptabiliser » sur la ligne du relevé, choisir le compte de contrepartie (par exemple les frais bancaires, à confirmer par l'expert-comptable), la section si besoin. Une **pièce validée** est créée dans le journal de la banque, à la date du relevé, puis pointée. Dans Finances, la ligne est marquée « ignorée » avec le motif « Comptabilisé directement : pièce … », pour que les deux écrans disent la même chose.

## L'état de rapprochement

En haut de l'écran, pour la fin du mois choisi :

> solde comptable − écritures pas encore passées en banque + lignes du relevé pas encore en comptabilité = solde attendu du relevé

On saisit le solde imprimé sur le relevé de la banque : l'écart s'affiche. **« Enregistrer l'état »** le conserve tel quel, avec le détail des lignes en suspens ; on le retrouve dans « États conservés », en PDF. L'enregistrer de nouveau à la même date le remplace (l'audit garde la trace des deux).

Une écriture de fin de mois passée en banque le mois suivant reste « pas encore passée en banque » dans l'état du mois, même une fois pointée : c'est normal, c'est exactement ce que l'état doit montrer.

## Droits

Consulter : « consulter » en comptabilité. Pointer, comptabiliser une ligne, enregistrer un état : « valider ». Le PDF : « exporter ». L'import du relevé reste dans Finances (« créer » en finances).

## Limites connues

- Le relevé n'est suivi qu'à partir de la date de la première écriture du compte : les lignes plus anciennes (avant la bascule) ne comptent pas.
- Une caisse n'a pas de relevé : elle se contrôle par sa clôture quotidienne dans Finances.
- La pièce créée depuis le relevé n'a pas de TVA ; des frais soumis à TVA se saisissent dans *Saisie des pièces*, puis se pointent.

## Essai en local

`npm run dev:local` prépare une banque **fictive** « Banque d'essai — rapprochement », rattachée à 5211 (journal BQE), avec trois écritures validées en novembre 2026 et un relevé de cinq lignes. Avec awa.ndiaye@mtm.test, dans *Pointage bancaire*, mois de novembre 2026 :

1. « Pointage automatique » : la remise du 4, le virement d'un loyer le 5 (ajouté pour la clôture du mois) et le chèque 0012 se pointent.
2. « Comptabiliser » sur les frais de tenue de compte et sur les agios (compte de frais bancaires à choisir).
3. Saisir le solde du relevé au 30/11, **1 493 250 F** : écart 0 (la remise du 28 n'est passée en banque que le 2 décembre). Enregistrer l'état, télécharger le PDF.
