# Le moteur de comptabilisation (étape 7)

Écran : **Comptabilité › À comptabiliser** (`/comptabilite/a-comptabiliser`). Lecture avec `comptabilite:consulter`. Traiter, retraiter, écarter un événement et valider en lot demandent `comptabilite:valider` ; régler les règles demande `comptabilite:administrer`. Chaque action est tracée dans l'historique des actions.

## Le principe

Plus rien ne se ressaisit : une opération validée dans l'ERP devient une pièce au **brouillard**, avec ses comptes. La comptable la contrôle, la corrige au besoin, puis la valide.

1. **L'événement.** Quand une opération est validée dans Finances, un « événement comptable » est enregistré **dans la même transaction**. Si l'opération est enregistrée, l'événement l'est aussi ; sinon, ni l'un ni l'autre. Rien ne se perd.
2. **La pièce proposée.** Toutes les minutes, le moteur transforme les événements en attente en pièces au brouillard. Le bouton « Traiter maintenant » fait la même chose sans attendre.
3. **Une seule fois.** Chaque événement porte une clé unique (l'opération et la nature de l'événement), et chacun ne mène qu'à une pièce. La base de données refuse un doublon : une opération ne se comptabilise jamais deux fois.

## Ce qui est branché

| Opération | Quand | Pièce proposée |
|---|---|---|
| Dépense de Finances | validée | compte de la catégorie au débit, caisse ou banque au crédit |
| Recette de Finances | validée | caisse ou banque au débit, compte de la catégorie au crédit |
| Dépense ou recette en avance, ou de remboursement | validée | le compte de la règle à la place de celui de la catégorie |
| Transfert entre deux comptes de trésorerie | confirmé | compte d'arrivée au débit, compte de départ au crédit |
| Avance, remise de fonds, remboursement (un seul compte de trésorerie) | confirmé | le compte de la règle en contrepartie |
| Annulation d'une opération de Finances | validée | la **contre-passation** de la pièce d'origine |

- **Les comptes** viennent des rattachements de l'étape 3 : chaque catégorie de dépense ou de recette à son compte de classe 6 ou 7, chaque caisse ou banque à son compte de classe 5 et à son journal.
- **Le journal** est celui de la caisse ou de la banque (CA1 pour la caisse), sauf si la règle en impose un autre.
- **La section analytique** est celle du rattachement de la catégorie, sinon celle de la règle, sinon celle de l'activité de l'opération (vente → VEN, locatif → LOC, démarches → DEM, construction → CON, général → STR). Elle ne va que sur la charge ou le produit.
- **La référence** de la pièce est le numéro de l'opération (OP-2026-000123, MF-2026-000004), pour la retrouver.
- Les opérations de Finances sont payées comptant et ne portent pas de TVA : la pièce n'a pas de ligne de taxe. La TVA viendra avec les factures (étapes 8 et 9).

## L'écran « À comptabiliser »

- **Pièces proposées.** Les pièces au brouillard venues de l'ERP. Un clic ouvre la pièce, qui se contrôle et se corrige comme une saisie. On coche celles qui sont justes, puis « Valider la sélection » : chacune reçoit son numéro. Une pièce refusée (mois clôturé, compte mis en sommeil…) reste dans la liste, avec la raison du refus ; les autres passent.
- **En erreur.** Une opération qui ne peut pas devenir une pièce y attend, avec ce qu'il faut régler. Par exemple : « La catégorie « fournitures » (dépense) n'a pas de compte : rattachez-la dans Paramètres comptables › Rattachements. » Une fois le réglage fait, « Retraiter » propose la pièce.
- **Écartés.** Une opération qui ne doit pas passer en comptabilité s'écarte, avec un motif obligatoire. Une pièce proposée qu'on supprime y arrive aussi. Rien n'y est perdu : « Retraiter » la propose à nouveau.
- **Règles.** Pour chaque nature d'opération : le journal (sinon celui de la trésorerie), et ce que l'opération ne dit pas elle-même, c'est-à-dire le compte de contrepartie d'une avance, d'une remise de fonds ou d'un remboursement, avec son tiers et sa section.

## À régler avant la mise en service

Les règles naissent **vides** : aucun numéro de compte n'est inventé. Celles qui exigent un compte de contrepartie sont signalées « Compte à régler ». Leurs opérations iront en erreur tant que l'expert-comptable n'aura pas donné ces comptes :

- dépense versée en avance, dépense de remboursement ;
- recette reçue en avance, recette de remboursement ;
- remise de fonds, avance et remboursement (mouvements de fonds).

Il faut aussi que chaque catégorie de Finances et chaque caisse ou banque soit rattachée (écran « À rattacher » de l'étape 3).

## Ce qui n'est pas repris

Les opérations validées **avant** cette étape n'ont pas d'événement. Elles seront reprises, mois par mois, avec la reprise à la date de bascule (étape 10) : voir [reprise.md](reprise.md). La gestion locative est branchée à l'étape 8 (voir [gestion-locative.md](gestion-locative.md)) ; les ventes, démarches et chantiers à l'étape 9 (voir [ventes-demarches-construction.md](ventes-demarches-construction.md)).
