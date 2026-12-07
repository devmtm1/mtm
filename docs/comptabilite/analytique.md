# Analytique, tableau de bord et vue Direction (étape 18)

Trois écrans lisent la comptabilité **validée**. Les pièces au brouillard ne comptent pas.

- **Comptabilité › Analytique** (`/comptabilite/analytique`) : ce que rapporte chaque activité et chaque dossier, et les soldes de gestion mois par mois.
- **Comptabilité › Tableau de bord comptable** (`/comptabilite/tableau-de-bord`) : la version simple, pour la Direction.
- **Tableau de bord › Direction** : un encadré « Comptabilité validée » s'ajoute aux chiffres de pilotage.

Les deux premiers demandent la permission « Comptabilité : consulter ». L'encadré Direction suit les droits de la vue Direction (« Rapports : administrer »). Son lien vers le tableau de bord comptable ne s'affiche qu'à qui peut l'ouvrir.

## Résultat par activité

Chaque ligne de charge (classe 6) ou de produit (classe 7) porte une **section analytique** : VEN ventes de terrains, LOC gestion locative, SEJ séjours meublés, DEM démarches, LOT lotissements, CON construction, STR structure (frais généraux). Les comptes 81 à 88 (hors activités ordinaires) comptent aussi.

Pour chaque activité, l'écran donne les produits, les charges et la différence. Les lignes sans section sont regroupées sous **« Sans activité »**, en couleur, pour qu'on les précise à la saisie.

La règle vérifiée par les tests : **la somme des activités, « Sans activité » comprise, est égale au résultat net (XI) du compte de résultat.**

On peut choisir l'exercice et une période (du… au…) à l'intérieur de l'exercice.

## Résultat par dossier

Le dossier vient de l'opération de l'ERP qui a créé la pièce :

| Opération de l'ERP | Dossier |
| --- | --- |
| Paiement d'un dossier de vente | son **programme** (si le terrain en a un), sinon le **dossier de vente** |
| Facture ou paiement d'une démarche | la **mission** |
| Dépense ou paiement de chantier | le **chantier** |

Chaque dossier a un lien vers sa fiche. Les pièces saisies à la main, et celles des autres opérations, sont **« hors dossier »**. Une contre-passation compte pour le dossier de la pièce qu'elle annule.

## Soldes de gestion

Les soldes intermédiaires de gestion du SYSCOHADA, mois par mois : chiffre d'affaires (XB), marge commerciale (XA), valeur ajoutée (XC), excédent brut d'exploitation (XD), résultat d'exploitation (XE), résultat financier (XF), résultat des activités ordinaires (XG), hors activités ordinaires (XH), résultat net (XI).

Ils se calculent avec les mêmes rubriques que le compte de résultat de l'étape 17 : un compte dont la rubrique a été changée dans sa fiche suit ce choix. La colonne **Période** vient en premier, pour rester visible quand les douze mois débordent de l'écran.

## Tableau de bord comptable

Cinq onglets, en mots simples :

1. **Accueil** : ce que MTM a gagné (ou perdu), le chiffre d'affaires, l'argent disponible en banque et en caisse, un graphique des produits et charges par mois, et ce que rapporte chaque activité. Sous les chiffres, ceux de l'exercice précédent **entier** : on les affiche tels quels, sans pourcentage, parce que comparer onze mois à douze mois serait trompeur.
2. **À vérifier** : les pièces au brouillard, les opérations de l'ERP qui ne passent pas en comptabilité, et si le bilan tombe juste. Chaque point a un lien « Voir ». L'onglet porte une pastille avec le nombre de points à voir.
3. **Propriétaires et clients** : ce que l'on doit aux propriétaires (comptes de type propriétaire), ce que nous doivent les clients et locataires, ce que l'on doit aux fournisseurs, avec les plus gros comptes de chacun.
4. **Fin de mois** : le prochain mois à clôturer et l'état de ses contrôles (étape 15). Les mois se ferment dans l'ordre : si décembre de l'exercice précédent est encore ouvert, c'est lui qui s'affiche.
5. **Bilan de l'année** : où en est l'exercice (mois clôturés, exercice clôturé ou non), le résultat, le chiffre d'affaires, le total du bilan, les capitaux propres, les dettes et la trésorerie, avec l'exercice précédent.

Par défaut, l'écran prend l'exercice qui contient la date du jour, arrêté à aujourd'hui. Pour un autre exercice, il est arrêté à sa fin.

## Ce qui reste à confirmer

- **Les chiffres de la maquette.** Le plan demande de comparer le résultat par activité avec la maquette. La maquette n'est pas dans le projet : la comparaison n'a pas été faite. Aucun chiffre n'a été inventé pour la remplacer. À faire avec la comptable dès qu'on a la maquette ou des chiffres réels.
- **Les sections sur les écritures automatiques.** Une écriture créée par l'ERP prend la section de sa règle de comptabilisation, sinon celle de l'activité (location, vente, démarches, construction). Les lignes sans section (saisies à la main, frais de caisse…) tombent dans « Sans activité ». À relire avec la comptable.
- **Les quatre types de dossier** (chantier, programme, dossier de vente, mission) : d'autres regroupements (par bien, par bail) sont possibles plus tard si la Direction en a besoin.
- **Les chiffres affichés à la Direction** sont ceux de la comptabilité validée. Ils peuvent différer de ceux des Finances (trésorerie de l'ERP) tant que des pièces sont au brouillard ou des opérations en erreur.

## Essai en local

Avec `npm run dev:local` et le compte awa.ndiaye@mtm.test :

- l'exercice 2026 (fictif) donne une perte de 103 000 F : démarches 200 000, ventes 100 000, sans activité 15 000, structure −418 000 ;
- l'onglet « À vérifier » montre des pièces au brouillard et deux opérations en erreur, prévues par les données d'essai ;
- aucun compte d'essai n'a la vue Direction. L'encadré est vérifié par le test `comptabilite-analytique.e2e-spec.ts`.
