# Échanges avec Sage et marche en parallèle (étape 19)

L'écran se trouve dans **Comptabilité › Échanges avec Sage** (`/comptabilite/sage`). Il sert pendant la période où l'ERP et Sage tournent ensemble, jusqu'à l'arrêt de Sage.

Droits :

- voir l'écran : « Comptabilité : consulter » ;
- sortir les fichiers : « Comptabilité : exporter » ;
- charger une balance Sage et régler le format : « Comptabilité : administrer ».

## 1. Exporter les écritures vers Sage

On choisit une période (du… au…), les journaux (aucun coché : tous), puis **Fichier d’écritures**.

- Seules les **pièces validées** sortent. Le brouillard ne sort jamais.
- Les **à-nouveaux** restent de côté, sauf si on coche la case : Sage a les siens. Ce sont les pièces du journal d'à-nouveaux (même saisies à la main) et celles écrites par une clôture ou par la reprise à la bascule.
- Une ligne par écriture, dans l'ordre : journal, date, numéro de pièce, ligne.
- Le numéro de pièce est celui de l'ERP (`VT-2026-00012`). La référence et le libellé sont ceux de la pièce.

**Chaque export est gardé** : date, auteur, période, journaux, nombre de pièces et de lignes, totaux, et une **empreinte** qui identifie le fichier. Si la période choisie recouvre un export déjà fait (mêmes jours, au moins un journal en commun), l'écran prévient. Importer deux fois les mêmes écritures dans Sage les compterait deux fois.

Par défaut, l'écran propose le mois qui suit le dernier export. Sans export, il propose le début de l'exercice jusqu'à la fin du mois dernier.

**Attention, une seule source pour chaque écriture.** Pendant la marche en parallèle, il faut choisir avec l'expert-comptable :

- soit la comptable continue de saisir dans Sage, et l'ERP sert seulement à **comparer** les balances : on n'importe alors pas le fichier d'écritures dans Sage, sinon tout y serait compté deux fois ;
- soit Sage reçoit les écritures **par l'import** du fichier de l'ERP, et on n'y saisit plus rien à la main.

**Balance au…** sort la balance générale de l'ERP à la date « au », dans le même format : n° de compte, intitulé, solde débiteur, solde créditeur.

## 2. Le format du fichier

**Régler le format** (`/comptabilite/sage/format`) :

- **les colonnes et leur ordre** : code journal, date, n° de pièce, référence, n° compte général, n° compte tiers, libellé, montant débit, montant crédit (ou montant et sens D/C), date d'échéance, section analytique ;
- le **séparateur** (point-virgule, virgule, tabulation) et celui des **décimales** ;
- le **format des dates** (JJMMAA, JJMMAAAA, JJ/MM/AAAA, AAAA-MM-JJ) ;
- la **longueur des numéros de compte** : si le plan de Sage est à longueur fixe (8 chiffres, par exemple), 4011 sort en 40110000 ;
- l'**encodage** : ANSI (Windows-1252), le plus courant pour Sage, ou UTF-8 ;
- une **première ligne** avec le nom des colonnes, ou non ;
- **couper les textes** trop longs : libellé à 35 caractères, référence à 17.

L'écran refuse un format que Sage ne pourrait pas lire : sans journal, date ou compte, sans montants, ou avec le même séparateur pour les colonnes et les décimales.

Le montant s'écrit sans séparateur de milliers ; les centimes seulement s'il y en a (`118000`, `600000,50`).

**Dans Sage**, l'expert-comptable crée un **format d'import paramétrable** avec les mêmes colonnes, dans le même ordre, et les mêmes réglages (séparateur, dates, décimales). L'écran affiche la liste numérotée des colonnes : c'est elle qu'il recopie.

## 3. Comparer chaque mois avec Sage

Chaque fin de mois :

1. dans Sage, exporter la **balance générale** du mois, en CSV ou en Excel : une colonne « N° compte », et « Débit » et « Crédit », ou « Solde débiteur » et « Solde créditeur », ou une seule colonne « Solde » ;
2. dans l'ERP, sur la ligne du mois, **Balance Sage** : choisir le fichier.

L'ERP lit le fichier comme à la reprise de l'étape 10 :

- il saute les lignes de total ;
- il additionne les lignes d'un même compte (une balance par tiers donne donc le solde du compte) ;
- il ramène les numéros à longueur fixe à ceux de son plan (40110000 → 4011) ;
- il lit les montants au centime près.

Il compare ensuite, **compte par compte**, avec sa propre balance à la fin du mois (pièces validées seulement). Un compte absent d'un côté y vaut zéro.

Le résultat :

- **Concordante** : aucun écart ;
- sinon, la liste des comptes en écart : solde ERP, solde Sage, écart (ERP moins Sage). Il faut alors regarder le grand livre du compte dans les deux logiciels ;
- les lignes du fichier qui n'ont pas pu être lues, avec leur raison.

Chaque essai est gardé. Le **dernier essai d'un mois fait foi**.

En haut, l'écran compte les **mois concordants d'affilée**, en remontant depuis le dernier mois comparé. Le plan prévoit au moins un trimestre de marche en parallèle : à **3 mois d'affilée**, l'écran indique que Sage peut être arrêté, avec l'accord de l'expert-comptable.

## Ce qui reste à confirmer

- **Le test avec un vrai Sage.** Le plan prévoit d'importer le fichier dans un Sage de test chez l'expert-comptable et de retrouver la même balance. Ce n'est pas faisable ici : le format par défaut n'a pas encore été essayé dans Sage.
- **Les réglages du format** (colonnes, dates, longueur des comptes, encodage) : à aligner sur le format paramétrable que l'expert-comptable créera dans Sage.
- **Les longueurs de 35 et 17 caractères** : ce sont les longueurs usuelles de Sage 100 ; à vérifier sur la version du cabinet.
- **Les numéros de pièce** : ceux de l'ERP comptent jusqu'à 14 caractères (`BQE-2026-00012`). Si la zone de Sage est plus courte, il faudra un numéro plus court.
- **Les comptes de l'ERP plus détaillés que ceux de Sage** (ou l'inverse) : la comparaison se fait au numéro exact. Si les deux plans n'ont pas le même détail, des écarts apparaîtront par paires (un compte à +X, l'autre à −X). À harmoniser avant la marche en parallèle.

## Essai en local

Avec `npm run dev:local` et le compte awa.ndiaye@mtm.test :

1. **Exporter vers Sage** : exercice 2026, de novembre à fin novembre, puis **Fichier d’écritures**. Le fichier sort, et l'export apparaît dans la liste.
2. **Balance au 30/11/2026** : le fichier de la balance sort.
3. **Comparer avec Sage**, ligne « Novembre 2026 » : charger ce fichier de balance. Le mois devient « Concordante ».
4. Modifier un montant dans le fichier, le recharger : l'écart apparaît.
