# Les ventes, les démarches et la construction en comptabilité (étape 9)

Après la gestion locative (étape 8), les ventes de terrains, les missions des démarches et les chantiers passent par le moteur de l'étape 7. Chaque opération validée devient une pièce au brouillard dans **Comptabilité › À comptabiliser**, que la comptable contrôle puis valide.

## Ce qui est branché

| Opération | Quand | Pièce proposée |
|---|---|---|
| Paiement d'un acheteur, terrain confié | paiement validé | caisse ou banque au débit ; acheteur crédité puis débité (il est soldé) ; propriétaire crédité du paiement ; propriétaire débité de la commission, produit et TVA au crédit |
| Paiement d'un acheteur, terrain de MTM | paiement validé | caisse ou banque au débit ; acheteur soldé ; compte de la règle au crédit (produit, ou avances reçues) |
| Paiement contre-passé dans le dossier | contre-passation | la contre-passation de la pièce du paiement |
| Reversement de vente au propriétaire | payé | propriétaire au débit, caisse ou banque au crédit |
| Facture d'une mission | émise | client au débit du prix convenu ; produit (hors taxe) et TVA au crédit |
| Prix d'une mission facturée modifié | modification | contre-passation de l'ancienne facture, puis la nouvelle |
| Règlement d'une mission | enregistré | caisse ou banque au débit du net reçu ; frais de transfert au débit de leur compte ; client crédité de ce qu'il a envoyé |
| Règlement modifié ou supprimé | modification, suppression | contre-passation de l'ancien, puis le nouveau |
| Dépense de chantier | validée | charge au débit (section CON) ; fournisseur crédité puis débité s'il est connu ; caisse ou banque au crédit |
| Dépense rejetée ou retirée après validation | rejet, retrait | la contre-passation ; une revalidation réécrit la pièce |
| Achat payé directement par le client | — | rien : ce n'est pas une sortie d'argent de MTM |
| Paiement d'un client de chantier | validé | caisse ou banque au débit ; client soldé ; compte de la règle au crédit |

- **La commission d'un terrain confié** est celle de la fiche du terrain. Elle est acquise au fil des paiements, au prorata, arrondie au franc sur le cumul, exactement comme le calcule la page des reversements. Après le reversement de tout ce qui revient au propriétaire, son compte est donc à zéro.
- **La commission et le prix d'une mission sont traités taxe comprise**, car c'est ce que MTM retient ou facture aujourd'hui : la TVA est extraite du montant (118 000 F à 18 % = 100 000 F hors taxe + 18 000 F de TVA). Sans taxe choisie dans la règle, tout va au produit. **À confirmer par l'expert-comptable.**
- **Une opération corrigée** n'est jamais modifiée en comptabilité : l'ancienne pièce est contre-passée et une nouvelle est proposée. Si l'opération est corrigée avant d'être comptabilisée, l'ancienne version est simplement écartée.
- **Le client, l'acheteur, le propriétaire et le fournisseur** sont des comptes tiers, créés tout seuls à la première pièce, sur le compte collectif de leur type. Un compte de la règle qui est lui-même un compte de tiers (les avances reçues, 4191) prend le client de l'opération.
- **Le dossier** se retrouve par la référence de la pièce : le numéro du dossier de vente, de la facture, de la mission ou du chantier. Dans « À comptabiliser », un lien ouvre le dossier.

## À régler avant la mise en service

Les règles naissent vides ; aucun numéro de compte n'est inventé. Il faut, avec l'expert-comptable :

- dans **Paramètres comptables › À rattacher**, le compte collectif des clients et celui des fournisseurs ;
- dans **À comptabiliser › Règles** :
  - « Commission sur vente » : le compte de produit et sa TVA ;
  - « Paiement d'un terrain de MTM » : produit, ou avances reçues jusqu'à la vente ;
  - « Facture de mission » : le compte de produit, sa TVA et un journal (ventes), car une facture ne passe par aucune caisse ;
  - « Frais de transfert » : le compte de charge des frais Wave, Orange Money ou banque ;
  - « Dépense de chantier » : le compte de charge ;
  - « Paiement d'un client de chantier » : produit ou avances reçues.
- **Attention aux numéros** : dans le plan SYSCOHADA officiel, 7062 et 7063 veulent dire « Hors Région » et « Aux entités du groupe dans la Région ». Le plan de travail les citait pour la commission et les missions ; il vaut mieux que l'expert-comptable crée les sous-comptes de MTM (par exemple sous 706).
- Les terrains confiés doivent avoir leur commission sur leur fiche ; sinon le paiement attend « en erreur » avec ce message.

## Essai en local

`npm run dev:local` prépare, à titre d'exemples à confirmer : les collectifs 411200 (clients) et 401100 (fournisseurs) ; la commission sur 7062 avec TVA18 ; les missions sur 7063 avec TVA18 et le journal VT ; les frais sur 6318 ; les chantiers sur 6058 ; les terrains de MTM et les paiements de chantier sur 4191.

1. Dans un dossier de vente d'un terrain confié, enregistrer puis valider un paiement ; dans « À comptabiliser », « Traiter maintenant » : le propriétaire est crédité, la commission retenue.
2. Dans Finances › Reversements aux propriétaires, demander, faire autoriser puis payer le reversement : le compte du propriétaire revient à zéro.
3. Sur une mission : saisir le prix, générer la facture, enregistrer un règlement avec des frais.
4. Sur un chantier : ajouter une dépense, la valider.

## Ce qui n'est pas repris

Les opérations enregistrées **avant** cette étape n'ont pas d'événement : elles seront reprises avec les soldes à la date de bascule (étape 10) : voir [reprise.md](reprise.md). Les commissions des commerciaux (rémunération du personnel) ne sont pas branchées ici : elles relèvent de la paie.
