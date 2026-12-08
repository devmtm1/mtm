# États comptables (étape 6)

Écran : **Comptabilité › États comptables** (`/comptabilite/etats`). Lecture avec `comptabilite:consulter`. Les exports PDF et Excel demandent `comptabilite:exporter` ; chaque export est tracé dans l'historique des actions (qui, quel état, quelle période, quels filtres).

## Ce que comptent les états

- **Seules les pièces validées comptent.** La case « Ajouter le brouillard » y ajoute les pièces pas encore validées, pour voir où on en serait : l'état le signale alors en tête (« Brouillard compris »), à l'écran comme sur le PDF.
- **La période** se choisit dans un exercice : par défaut, l'exercice en cours, du premier au dernier jour. Une période à l'envers ou qui sort de l'exercice est refusée.
- Les montants sont en FCFA. Un montant nul est laissé vide, pour que les colonnes se lisent d'un coup d'œil.

## Les trois états

### Journaux

Pour chaque journal, les pièces de la période, dans l'ordre des dates, avec leurs lignes (compte, tiers, section, libellé, débit, crédit) et le total du journal. Un filtre permet de n'en voir qu'un.

À la suite, le **journal centralisateur** : le total de chaque journal, mois par mois, et le total général.

### Grand livre

Compte par compte : ce qui était acquis avant le début de la période (le **report**), puis chaque écriture avec le **solde ligne à ligne**, et le total du compte. Le solde se lit avec son sens : « 23 000 C » est créditeur, « 12 000 D » débiteur.

- **Grand livre général** : par compte du plan. « Du compte… au compte… » accepte un début de numéro : de « 4 » à « 4 » donne toute la classe 4, de « 52 » à « 52 » toutes les banques.
- **Grand livre des tiers** : par tiers (FRS00001, LOC00012…). On peut n'en demander qu'un.

Un clic sur le numéro d'une pièce l'ouvre. Au-delà de 5 000 écritures, l'écran demande de préciser les comptes ou de raccourcir la période.

### Balance

Pour chaque compte, trois paires de colonnes : l'**ouverture** (le solde acquis avant la période), les **mouvements** de la période, et le **solde** à la fin.

- **Balance générale** : sous-total par classe, puis total général. Un filtre par classe ou par plage de comptes est possible.
- **Balance des tiers** : un tiers par ligne.

Un clic sur un compte ouvre son grand livre, sur la même période.

## Les contrôles

- **La balance générale complète s'équilibre colonne par colonne** : débit = crédit à l'ouverture, dans les mouvements et dans les soldes. L'écran le confirme en vert. Sinon, il dit quelle colonne ne s'équilibre pas, en rouge. Une balance filtrée (quelques comptes, ou les seuls tiers) n'a pas à s'équilibrer : l'écran le précise.
- **Le solde final de chaque compte au grand livre est celui de la balance**, sur la même période.

Ces deux contrôles sont aussi vérifiés par les tests automatiques.

## Les exports

- **PDF** : en-tête de la société sur la première page ; tableaux serrés, comme une édition Sage ; sur les pages suivantes, l'état et la période rappelés en haut ; le numéro de page en bas.
- **Excel** : une feuille par état (deux pour les journaux : le détail et le centralisateur). Les montants y sont de vrais nombres, pour que le cabinet puisse refaire ses calculs.

Le fichier se nomme d'après l'état et la période, par exemple `balance-2026-2026-11-01-2026-11-30.pdf`.

## Pour plus tard

- Avec le **lettrage** (rapprocher une facture et son règlement), prévu plus loin dans le plan, le grand livre des tiers pourra n'afficher que ce qui reste ouvert.
- Les **états financiers** SYSCOHADA (bilan, compte de résultat) s'appuieront sur la balance.
