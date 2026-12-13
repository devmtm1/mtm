# La gestion locative en comptabilité (étape 8)

Les loyers, les séjours meublés, les cautions et les reversements aux propriétaires passent maintenant par le moteur de l'étape 7 : chaque opération validée devient une pièce au brouillard dans **Comptabilité › À comptabiliser**, que la comptable contrôle puis valide. Le principe ne change pas : un événement enregistré dans la même transaction que l'opération, une seule pièce par événement.

## Ce qui est branché

| Opération | Quand | Pièce proposée |
|---|---|---|
| Loyer | paiement validé | caisse ou banque au débit ; locataire crédité puis débité (il est soldé) ; propriétaire crédité du loyer ; propriétaire débité des honoraires, produit et TVA au crédit |
| Loyer rejeté | après validation | la contre-passation de la pièce du loyer |
| Séjour meublé | règlement enregistré | caisse ou banque au débit ; propriétaire crédité, puis débité des honoraires |
| Règlement de séjour supprimé | — | la contre-passation |
| Caution d'un bail | versée ou ajustée | caisse ou banque au débit, compte de caution au crédit |
| Caution d'un bail | remboursée | compte de caution au débit, caisse ou banque au crédit |
| Caution d'un bail | retenue (dégradations…) | compte de caution au débit, compte de retenue au crédit |
| Caution d'un séjour | versée, puis restituée | même logique, la retenue éventuelle en une seule pièce avec la restitution |
| Reversement de loyers | payé | propriétaire au débit, caisse ou banque au crédit |

- **Le propriétaire** est un compte tiers du compte collectif des propriétaires (471x), créé tout seul à la première pièce. **Le locataire** est un compte tiers du collectif des locataires (411x).
- **Les honoraires de gestion** sont calculés au taux de gestion du bien (sinon le taux par défaut de Finances) : hors taxe arrondi au franc, puis la TVA sur ce hors taxe. Ils vont sur la section LOC.
- **La caisse ou la banque** est celle du mode de paiement. C'est pourquoi les fenêtres de caution (bail, entrée, changement de locataire, sortie, séjour) demandent désormais le mode : espèces, virement, chèque…
- **La référence** de la pièce est celle du bail, du séjour ou du reversement (RL-2026-000001). Dans « À comptabiliser », un lien ouvre le bien, le séjour ou la page des reversements.

Exemple vérifié par un test automatique : un loyer de 200 000 F, avec 10 % de gestion et 18 % de TVA, donne 20 000 F d'honoraires hors taxe et 3 600 F de TVA. Le propriétaire est crédité de 176 400 F net. Après le reversement de 176 400 F, son compte est à zéro.

## Le reversement des loyers

Écran : **Finances › Reversements aux propriétaires › Loyers** (`/finances/reversements?onglet=loyers`), aussi accessible depuis la fiche d'un propriétaire (« Loyers à reverser »).

- **Ce qui revient à chaque propriétaire** : les loyers validés et les règlements de séjours de ses biens, moins les honoraires, moins ce qui est déjà reversé ou demandé. Les charges communes d'une propriété ne sont pas déduites ici : on ajuste le montant demandé.
- **Le circuit** est celui des ventes : une demande (avec un motif, jamais au-dessus de ce qui reste à reverser), puis l'accord de la Direction ou d'un délégué dans la limite de sa délégation (on n'accorde pas sa propre demande), puis le paiement avec sa preuve. Chaque étape est tracée.
- **Le paiement** devient la pièce qui débite le compte du propriétaire.

## Les frais que MTM avance pour un propriétaire

Quand MTM paie une dépense à la place du propriétaire (une réparation dans sa maison, par exemple), la saisie se fait dans **Finances › Saisies financières › Nouvelle saisie**, en choisissant le type de dépense **« Frais avancés pour un propriétaire »** puis le propriétaire.

- **Comptablement**, ce n'est pas une charge de MTM : la pièce débite le compte du propriétaire (il doit cette somme à MTM) et crédite la caisse ou la banque. Aucun compte n'est à régler en plus : c'est le compte collectif des propriétaires, déjà choisi pour les loyers. Règle : « Frais avancés pour un propriétaire ».
- **Sur son reversement**, la somme est déduite automatiquement : la colonne « Frais avancés » de **Reversements aux propriétaires › Loyers** la retire de ce qui lui revient. Seules les saisies **validées** comptent.
- **Hors résultat** : la saisie n'apparaît pas comme une dépense dans les tableaux de gestion.
- **Quand le propriétaire rembourse** (virement ou espèces), on saisit une **recette** de type « Remboursement de frais par un propriétaire », avec le même propriétaire : la pièce débite la caisse ou la banque et crédite son compte, et les frais ne sont plus déduits de son reversement. Règle : « Remboursement de frais par un propriétaire ».

- **Accord du propriétaire** : au-delà de **100 000 FCFA**, la saisie ne se valide qu'avec son accord, noté dans le champ « Accord du propriétaire » (quand et comment il l'a donné : écrit, message…). Le seuil se règle avec le paramètre `finances.seuilAccordProprietaire` ; sans réglage, c'est 100 000 FCFA (choix retenu le 13 décembre 2026).

Point à confirmer par l'expert-comptable (questionnaire, section E) : le compte de la créance (retenu par défaut : le compte du propriétaire lui-même, 473100) et le seuil de 100 000 FCFA.

## À régler avant la mise en service

Les règles naissent vides ; aucun numéro de compte n'est inventé. Il faut, avec l'expert-comptable :

- dans **Paramètres comptables › À rattacher**, le compte collectif des locataires et celui des propriétaires ;
- dans **À comptabiliser › Règles** : le compte de produit des honoraires de gestion et sa TVA, le compte des cautions reçues, le compte des retenues sur caution ;
- vérifier que chaque mode de paiement mène à une caisse ou une banque rattachée.

Tant que ce n'est pas fait, les opérations attendent dans « En erreur » avec ce qu'il faut régler. Une fois le réglage fait, « Retraiter » les propose.

Facultatif : l'**appel des loyers** (étape 11), qui débite le locataire à chaque échéance au lieu d'attendre l'encaissement, pour suivre les retards dans la balance âgée. Voir [lettrage.md](lettrage.md).

## Essai en local

`npm run dev:local` prépare, à titre d'exemple à confirmer par l'expert-comptable : les collectifs 411100 et 471100, les honoraires sur 7061 avec TVA18, les cautions sur 1651, et un loyer de décembre encaissé et validé.

1. Avec awa.ndiaye@mtm.test : **À comptabiliser** › « Traiter maintenant », ouvrir la pièce du loyer, la valider.
2. Toujours avec Awa : **Finances › Reversements aux propriétaires › Loyers**, « Reverser » sur la ligne du propriétaire.
3. Avec mariama.ba@mtm.test (délégation d'essai de 5 M F) : accorder la demande.
4. Avec Awa : joindre la preuve, payer. Puis « Traiter maintenant » et valider la pièce du reversement : le compte du propriétaire (471100) revient à zéro.

## Ce qui n'est pas repris

Les loyers, séjours et cautions enregistrés **avant** cette étape n'ont pas d'événement : ils seront repris avec les soldes à la date de bascule (étape 10) : voir [reprise.md](reprise.md). Les ventes, démarches et chantiers sont branchés à l'étape 9 (voir [ventes-demarches-construction.md](ventes-demarches-construction.md)).
