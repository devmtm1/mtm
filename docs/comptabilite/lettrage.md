# Lettrage et suivi des tiers (étape 11)

Le lettrage rapproche les lignes d'un compte qui se répondent : un loyer appelé et son encaissement, une facture et son règlement. Il ne modifie aucune écriture : il les marque d'un code commun. La balance âgée s'en sert pour dire, tiers par tiers, ce qui reste dû et depuis combien de temps.

## L'appel des loyers

Jusqu'ici, un loyer n'entrait en comptabilité qu'à son encaissement : un locataire en retard n'avait donc rien à son compte. Avec l'appel des loyers, chaque échéance arrivée à terme est comptabilisée le jour où elle est due.

| Moment | Pièce |
|---|---|
| Échéance du loyer | locataire au débit, compte d'attente « loyers appelés » au crédit (du propriétaire, si le compte est collectif) |
| Encaissement | caisse ou banque au débit, locataire au crédit ; le compte d'attente est soldé au débit et le propriétaire crédité, puis les honoraires comme avant |

- **Réglage** : *Comptabilité › À comptabiliser › Règles*, ligne « Appel de loyer » : le compte d'attente (par exemple un 471 suivi par propriétaire), le journal (opérations diverses ou gestion locative, obligatoire) et la date de la première échéance appelée. **Tant que la règle est vide, rien ne change** : les loyers restent comptabilisés à l'encaissement, comme à l'étape 8.
- **La date de départ** doit être postérieure aux loyers déjà comptabilisés à l'encaissement, sinon un loyer serait compté deux fois. Une fois des loyers appelés, ni le compte ni la date ne changent plus.
- **Le dépôt** des appels se fait toutes les heures, et à chaque clic sur « Traiter ». Un loyer modifié reçoit un nouvel appel (l'ancien est contre-passé), une échéance annulée la contre-passation de son appel.
- **La référence** de l'appel et de son encaissement est la même, « B-2026-0001 11/2026 » (bail et mois) : le lettrage automatique les rapproche par elle.
- **La reprise** (étape 10) propose aussi les appels de chaque mois repris.

## Le lettrage

Écran : **Comptabilité › Lettrage** (`/comptabilite/lettrage`).

- On choisit un compte lettrable (case « Lettrable » de sa fiche), et le tiers sur un compte de tiers. Les cases à cocher composent la sélection ; la barre du bas montre son débit, son crédit et l'écart.
- **Sélection soldée** (écart nul) : lettrage complet, code en majuscules (A, B… Z, AA…). Les lignes sortent du suivi.
- **Sélection non soldée** : lettrage partiel, code en minuscules. Les lignes restent à suivre ; pour compléter, on délettre puis on relettre avec la ligne qui manque.
- **Délettrer** (icône à côté du code) supprime le lettrage : les lignes reviennent en suivi, les écritures ne bougent pas.
- **Lettrage automatique** : sur le compte affiché, ou sur tous les comptes lettrables si aucun n'est choisi. D'abord les lignes de même référence de pièce, si elles se soldent ; ensuite les paires débit-crédit de même montant, des plus anciennes aux plus récentes.
- Seules les lignes de pièces validées se lettrent, et une ligne ne porte qu'un lettrage. Le droit requis est « valider » en comptabilité.

## La balance âgée

Écran : **Comptabilité › Balance âgée** (`/comptabilite/balance-agee`).

- Pour chaque tiers et chaque compte, le solde à la date choisie, réparti en : à échoir, 0 à 30 jours, 31 à 60, 61 à 90, plus de 90 jours. L'ancienneté se compte depuis l'échéance de la ligne, sinon depuis sa date.
- Les lignes d'un lettrage complet sont soldées (si toutes ses lignes sont passées à cette date). Le reste est imputé du plus ancien au plus récent : un acompte réduit d'abord le loyer le plus ancien. **La somme des tranches est toujours égale au solde du tiers.**
- **Relances** : pour un locataire, les relances de loyer de la gestion locative (envoyées, à envoyer, la dernière), avec un lien vers *Gestion locative › Relances*. Les relances s'envoient toujours de là.
- **Relevé** : le relevé de compte du tiers en PDF ; pour un propriétaire, son **compte rendu de gestion** (ce qui a été encaissé pour son compte, ce qui a été retenu ou versé, et ce qui lui revient). Les loyers appelés mais pas encore encaissés n'y entrent pas dans le solde : ils sont rappelés à part, sous le total. Le même bouton est sur la fiche du tiers. Le droit requis est « exporter ».

## Limites connues

- À la mise en route de l'appel, un versement daté d'après la date de départ mais imputé sur un loyer d'avant (sans échéance désignée) est traité comme un loyer appelé : il se corrige par une opération diverse.
- Le compte rendu de gestion porte sur l'exercice en cours (ou la période choisie dans les états) ; les charges réglées pour le propriétaire n'y figurent que si elles sont passées à son compte.

## Essai en local

Avec `npm run dev:local` : compte d'attente d'exemple 471800 (à confirmer par l'expert-comptable), appel à partir des échéances du 1er novembre 2026, journal GL. Connecté en awa.ndiaye@mtm.test :

1. *À comptabiliser* : cliquer sur « Traiter » ; les appels de novembre sont proposés, les valider.
2. *Balance âgée* : les locataires en retard apparaissent, avec leurs relances.
3. *Lettrage* : compte 411100, un locataire ; cocher un appel et son encaissement, « Lettrer » ; essayer le lettrage partiel et le délettrage.
