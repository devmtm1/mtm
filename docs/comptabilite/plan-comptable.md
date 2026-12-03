# Plan comptable de l'ERP — points à valider par l'expert-comptable

L'ERP charge un plan SYSCOHADA révisé de référence de 1 452 comptes. Il contient les 9 classes, les comptes principaux, les comptes divisionnaires et les sous-comptes à 4 chiffres, ainsi que le détail de la classe 9. Le plan du cabinet s'importe par-dessus, depuis Comptabilité › Plan comptable › Importer un plan, à partir d'un export Sage ou d'un fichier Excel. Les intitulés se corrigent aussi un par un, dans la fiche de chaque compte.

## Tout le plan, mais seulement les comptes de MTM à la saisie

Le plan SYSCOHADA reste complet dans l'ERP. Les états financiers et les déclarations se construisent à partir des numéros officiels, et un compte rare (subvention, emprunt, cession d'un véhicule) doit pouvoir servir le jour où l'opération arrive.

Les comptes dont MTM ne se sert pas sont **mis en sommeil**. Ils restent dans le plan, mais ne sont plus proposés à la saisie. Le choix se fait dans Comptabilité › Plan comptable › Choisir les comptes de MTM : une case par compte, cochée s'il sert. Décocher un compte endort aussi tous ses sous-comptes ; le recocher le réveille.

## Origine du plan de référence

Le texte officiel du plan (annexe de l'Acte uniforme du 26 janvier 2017) n'est pas disponible en ligne dans un format exploitable : la copie trouvée est un scan, sans texte. Le plan de référence vient donc de deux sources.

**1. ERPNext.** C'est un logiciel libre. Le fichier utilisé est « Syscohada - Plan Comptable avec code », version du 30 novembre 2024, référence `aa8254963c43`. Il fournit 1 357 comptes, avec trois retouches :

- Les classes 4 et 8 étaient coupées en deux dans la source (actif / passif, charges / produits). Elles sont réunies sous leur numéro officiel.
- Le compte 281 était intitulé « Amortissements des immobilisations corporelles », alors que ses sous-comptes portent sur les incorporelles. Il porte désormais « Amortissements des immobilisations incorporelles ».
- La classe 9 n'était pas détaillée.

**2. Un plan SYSCOHADA exporté de Sage.** C'est le dossier d'une autre entreprise : 1 405 comptes, numéros sur 8 chiffres. Il a été comparé compte par compte au plan d'ERPNext. Les 95 comptes qui manquaient en ont été repris :

- la classe 9 détaillée : comptes 90 à 99 ;
- les comptes 490, 492, 493 et 494 ;
- le compte 6256.

Le reste de ce fichier n'a pas été repris :

- **Ses intitulés** : ceux d'ERPNext suivent mieux le texte révisé (« entité » au lieu de « entreprise », par exemple).
- **Les comptes propres à cette entreprise** : fournisseurs de gaz et d'emballages, emprunts nommés par banque, matériel industriel.
- **Ses doublons et ses erreurs.** Dix numéros y figurent deux fois. Les intitulés de 4781 et 4794 sont inversés. « Brevets » y est rangé sous 2221 « Terrains à bâtir ».
- **Les comptes de l'ancien plan de 1997**, comme 6811 « Dotations aux amortissements des charges immobilisées ».

## À valider

1. **Comptes des propriétaires mandants.** Le SYSCOHADA révisé prévoit le compte 473 « Intermédiaires, opérations faites pour compte de tiers », avec le sous-compte 4731 « Mandants ». Les maquettes de l'étude utilisaient 471x. Quel compte le cabinet utilise-t-il pour les loyers et les fonds des ventes à reverser aux propriétaires ?
2. **Honoraires et commissions de MTM.** La référence propose deux comptes possibles : 706 « Services vendus » et 7072 « Commissions et courtages ». Quel compte retenir pour chaque activité (gestion locative, ventes, démarches) ?
3. **Comptes dont MTM se sert.** Pouvez-vous indiquer la liste des comptes à garder actifs ? Les autres seront mis en sommeil. Les comptes probables sont :
   - les tiers (clients, propriétaires, fournisseurs, personnel, État) ;
   - les banques et la monnaie électronique (Wave, Orange Money) ;
   - la caisse ;
   - les honoraires ;
   - les charges courantes de l'agence.
4. **Classe 9 et comptes repris de l'export Sage.** Leur numérotation est à confirmer, en particulier les contreparties 911 à 918.
5. **Comptes 498x.** ERPNext numérote les créances HAO 4985, 4986 et 4988 ; l'export Sage les numérote 4981, 4982 et 4983. Quelle numérotation le cabinet utilise-t-il ?
6. **Longueur des numéros.** L'import reconnaît les plans Sage à longueur fixe (6 ou 8 chiffres) :
   - Les zéros ajoutés à la fin sont retirés pour retrouver le compte du plan : 40110000 est lu 4011.
   - Un numéro qui peut désigner deux comptes est rangé sous le plus long qui existe : 49000000 est lu 490.
   - L'aperçu de l'import montre chaque numéro tel qu'il est écrit dans le fichier.

   Le cabinet travaille-t-il sur 8 chiffres ? L'export vers Sage (étape 19) devra alors remettre les zéros.
7. **Réglages par défaut.** Ils sont modifiables dans la fiche de chaque compte :
   - **Collectif** : les comptes 40, 41, 42, 46 et 473.
   - **Lettrable** : les comptes collectifs, plus 471 et 585.
   - **Report à nouveau** : aucun pour les classes 6 à 8 ; le détail pour les comptes lettrables ; le solde pour les autres comptes.
