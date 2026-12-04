# Plan tiers (étape 4)

Écran : **Comptabilité › Plan tiers** (`/comptabilite/tiers`). Lecture avec `comptabilite:consulter`. Une fiche se modifie avec `comptabilite:modifier`, un fournisseur se crée avec `comptabilite:creer`, et « Créer les comptes manquants » demande `comptabilite:administrer`. Chaque changement est tracé dans l'historique des actions.

## Le principe

Chaque personne avec qui MTM échange de l'argent a son compte tiers, avec un code qui ne change jamais :

| Type | Code | Né avec | Compte collectif proposé |
| --- | --- | --- | --- |
| Client | CLI00001 | Le premier dossier de vente ou la première démarche du prospect | 4111 |
| Locataire | LOC00001 | La fiche locataire (y compris celle créée pour un séjour) | 4111 |
| Propriétaire | PRO00001 | La fiche propriétaire | 4731 |
| Fournisseur | FRS00001 | La fiche fournisseur, créée depuis le plan tiers | 4011 |
| Salarié | SAL00001 | Le compte utilisateur d'un membre de l'équipe | 422 |

- Le code est attribué une seule fois, dans l'ordre : deux créations simultanées ne donnent jamais le même code, et une même fiche n'a jamais deux codes.
- Le nom affiché est toujours celui de la fiche dans l'ERP : si un locataire change de nom, son compte suit.
- Une fiche supprimée de l'ERP laisse son compte en place, avec son historique.
- Rien ne se supprime : un compte qui ne sert plus se met en sommeil.

Les écritures passeront sur le compte collectif du type (par exemple 4731 pour tous les propriétaires) ; le code tiers donne le détail personne par personne. Un tiers peut avoir un compte collectif propre (rare : un client du groupe suivi en 4112, par exemple).

## Les fiches déjà présentes

Les comptes naissent avec les nouvelles fiches. Pour les fiches créées avant cette étape, le bouton **Créer les comptes manquants** ouvre leur compte, par ordre d'ancienneté, et remet les noms à jour. Il peut être relancé sans risque : il ne crée que ce qui manque.

## Rien n'est imposé

Les comptes collectifs se règlent dans **Paramètres comptables › À rattacher › Comptes collectifs des tiers**. Le tableau ci-dessus n'est qu'une proposition : rien n'est rattaché sans un clic. Tant qu'un type n'a pas son compte, ses tiers affichent « À régler ».

## Questions pour l'expert-comptable

1. **Clients et locataires.** Partagent-ils 4111, ou les locataires ont-ils leur propre compte (4112, 4114…) ?
2. **Propriétaires.** 4731 « Mandants » convient-il pour les loyers encaissés pour leur compte ? Un sous-compte par propriétaire, ou le seul code tiers ?
3. **Fournisseurs.** 4011 pour tous, ou 4017 / 4081 pour certains (retenues, factures non parvenues) ?
4. **Salariés.** 422 « Rémunérations dues » est-il le bon compte, ou faut-il aussi 421 (avances et acomptes) ?
5. **Codes.** Le format CLI / LOC / PRO / FRS / SAL + 5 chiffres convient-il, ou faut-il reprendre la codification du dossier Sage ?
6. **Petits fournisseurs.** Suit-on chaque fournisseur à part, ou seulement les réguliers et les prestataires de chantier, les achats ponctuels (boutique, carburant) allant sur un compte « Fournisseurs divers » ?
