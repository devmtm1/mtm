# États financiers SYSCOHADA (étape 17)

L'écran se trouve dans **Comptabilité › Bilan et résultat** (`/comptabilite/etats-financiers`). Il demande la permission « consulter ». L'export Excel demande « exporter », l'archivage « administrer ».

Le nom « Bilan et résultat » évite la confusion avec les **Tableaux de gestion** du Suivi financier (anciennement « États financiers »). Ceux-là suivent la trésorerie de l'ERP. Celui-ci lit la comptabilité.

Les états se calculent sur les **pièces validées** d'un exercice, arrêtés à une date (sa fin par défaut). Quatre onglets :

- **Bilan** : l'actif (brut, amortissements et dépréciations, net) et le passif.
- **Compte de résultat** : en cascade, de la marge commerciale (XA) au résultat net (XI). Les produits sont positifs, les charges négatives.
- **Flux de trésorerie** : de la trésorerie du début (ZA) à celle de la fin (ZH).
- **Notes annexes** : la note 3A (immobilisations brutes : ouverture, acquisitions, sorties, clôture), la note 3C (amortissements), les notes 7 à 20 (clients, autres créances, disponibilités, capital, primes et réserves, fournisseurs, dettes fiscales et sociales, autres dettes, crédits de trésorerie : compte par compte, avec l'exercice précédent ; les dépréciations 49… et 59… en moins), et le détail des comptes de chaque poste.

Chaque état montre l'**exercice précédent** à côté, s'il existe dans l'ERP.

## La rubrique de chaque compte

Chaque compte va dans une ligne des états : sa **rubrique** (AJ terrains, BI clients, RH services extérieurs…).

- Par défaut, elle vient du numéro du compte, selon le tableau de correspondance du SYSCOHADA révisé : 22 va en AJ, 245 en AN, 41 en BI, 62 en RH, 706 en TC…
- Certains comptes changent de côté selon leur solde. Un compte d'État (42 à 44) débiteur est une créance (BJ), créditeur une dette (DK). Une banque créditrice est un crédit de trésorerie (DR).
- Les amortissements (28) et dépréciations (29, 39, 49, 59) vont dans la colonne « amortissements » du poste qu'ils corrigent : 2845 corrige 245, donc le matériel de transport (AN).

La fiche d'un compte (**Plan comptable**) montre la rubrique du référentiel. On peut en imposer une autre : « BJ », ou « BJ/DK » (si débiteur / si créditeur). Un compte de bilan ne peut aller que dans une rubrique du bilan, un compte de charge ou de produit que dans le compte de résultat.

## Les contrôles

En haut de l'écran, trois contrôles au vert ou au rouge :

1. **Total actif = total passif.**
2. **Le résultat du compte de résultat = le résultat porté au bilan = produits moins charges des comptes.** Tant que l'exercice est ouvert, le résultat s'ajoute au poste CJ, à côté du résultat d'un exercice précédent pas encore affecté.
3. **La trésorerie de fin du tableau des flux = la trésorerie du bilan.** Ce qui n'entre dans aucune ligne du tableau (une réévaluation, une reprise de subvention…) apparaît sur une ligne « Flux non ventilés, à analyser » (FZ). Le contrôle est alors rouge.

Si un compte mouvementé n'a pas de rubrique, l'écran le liste avec un lien vers sa fiche.

## Le tableau des flux

Il suit la méthode indirecte du SYSCOHADA révisé :

- **La capacité d'autofinancement (FA)** : le résultat net, plus les dotations, moins les reprises, plus la valeur des immobilisations cédées, moins leur prix de cession.
- **Les variations** des stocks, des créances et des dettes d'exploitation.
- **Les investissements** : les acquisitions d'immobilisations (mouvements au débit des comptes 21 à 27) et les prix de cession.
- **Les financements** : capital, subventions, emprunts, remboursements, dividendes payés (débit du 465).

Deux écarts au modèle officiel :

- la ligne FB regroupe l'actif et le passif circulant HAO ;
- les fournisseurs d'immobilisations (481) y passent aussi.

L'année de la bascule, la trésorerie de début est celle de la reprise.

## Les états définitifs et leur archive

Une fois l'exercice clôturé, ses états à la fin de l'exercice sont **définitifs**. Le bouton « Archiver les états définitifs » les fige une fois pour toutes :

- le contenu exact est gardé, avec son **empreinte SHA-256** ;
- l'écran relit ensuite l'archive, pas les écritures ;
- à chaque lecture, l'empreinte est recalculée : si le contenu a été retouché en base, l'écran l'affiche en rouge.

L'archivage est refusé si un compte n'a pas de rubrique. Il ne se fait qu'une fois et ne se défait pas.

## L'export pour le cabinet

« Excel pour le cabinet » donne un classeur. Il contient le bilan actif, le bilan passif, le compte de résultat, les flux, les notes 3A et 3C, les notes 7 à 20, et le détail des postes. Il contient aussi **la balance avec la rubrique de chaque compte**, pour la liasse fiscale. Si les états sont archivés, l'export reprend l'archive et son empreinte.

## À confirmer avec l'expert-comptable

- Le tableau de correspondance comptes → rubriques, surtout :
  - 476 et 477 ;
  - les comptes 42 à 47 selon leur sens ;
  - 4081, 4181 ;
  - 70 par défaut en TC (services vendus).
- Le contenu de la capacité d'autofinancement, et les deux écarts du tableau des flux.
- La numérotation et le contenu des notes 7 à 20, et les autres notes annexes à pré-remplir.

## Pour essayer en local

Les figures de la maquette (actif et passif à 102 035 000 F, résultat à 32 880 000 F) ne viennent pas du jeu de données local, qui est bien plus petit. Elles ne peuvent donc pas être retrouvées. Avec awa.ndiaye@mtm.test :

1. Ouvrir **Bilan et résultat**, exercice 2026, arrêtés au 30/11/2026. Les trois contrôles sont au vert : un total de 1 827 000 F, une perte de 103 000 F à ce jour, une trésorerie de 927 060 F. 2025 est en colonne précédente, avec ses à-nouveaux provisoires.
2. Clôturer 2025 en suivant [cloture-exercice.md](cloture-exercice.md). Ses états deviennent « Définitifs » (bénéfice de 350 000 F) ; les archiver ; l'empreinte s'affiche.
3. « Excel pour le cabinet » télécharge le classeur.
