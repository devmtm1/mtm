# TVA et retenues à la source (étape 13)

L'écran **Comptabilité › TVA et retenues** (`/comptabilite/tva`) prépare, mois par mois, ce qui se reporte sur la déclaration de TVA et l'état des retenues à la source. Tout est lu dans la comptabilité, sur les pièces **validées** du mois :

| Comptes | Ce qu'on y lit |
| --- | --- |
| 443 (TVA facturée) | la TVA collectée : crédit moins débit |
| 445 (TVA récupérable) | la TVA déductible : débit moins crédit ; 4451 = sur immobilisations |
| 447 (impôts retenus à la source) | les retenues : au crédit ce qui est retenu, au débit ce qui est versé à l'État |
| 4441 / 4449 | la TVA due, le crédit de TVA à reporter (proposés pour la liquidation, modifiables) |

Rien n'est recalculé à partir des taux : l'état dit exactement ce que la comptabilité contient, et il est égal aux mouvements de ces comptes dans la balance du mois. Les à-nouveaux et la liquidation elle-même (avec sa contre-passation) ne comptent pas.

## L'onglet « TVA »

- **À reporter sur la déclaration** : opérations taxables (la base hors taxe), TVA collectée, TVA déductible sur immobilisations et sur autres biens et services, crédit du mois précédent, puis **TVA due** ou **crédit de TVA à reporter**.
- **Le détail** par compte, pièce par pièce, avec le tiers et la base hors taxe. La base d'une pièce, ce sont ses produits (classe 7) pour la TVA collectée, ses charges et immobilisations (classes 6 et 2) pour la TVA déductible.
- Les pièces **au brouillard** qui touchent ces comptes sont signalées : elles ne comptent qu'une fois validées.
- Le **crédit du mois précédent** est le solde débiteur du compte de crédit de TVA (4449) à la veille du mois.

## La liquidation

« Liquider la TVA de … » crée une **pièce validée**, dans un journal d'opérations diverses, datée du dernier jour du mois (ou d'un autre jour du mois). Elle passe :

- au débit chaque compte 443, de la TVA collectée du mois ;
- au crédit chaque compte 445, de la TVA déductible ;
- le crédit du mois précédent est imputé ;
- le reste au crédit de la TVA due (4441), ou au débit du crédit de TVA à reporter (4449).

Une seule liquidation par mois. Si des pièces sont passées ensuite, l'écran le signale ; pour refaire la liquidation, on **contre-passe** sa pièce (dans *Saisie des pièces*), puis on liquide de nouveau. Le paiement de la TVA due se saisit comme d'habitude (4441 au débit, la banque au crédit).

## L'onglet « Retenues à la source »

Les retenues du mois par nature (le compte 447x) et par bénéficiaire. Le bénéficiaire est le tiers de la ligne, sinon celui de la pièce (le fournisseur de la facture) ; une retenue sans tiers apparaît « Sans bénéficiaire », à compléter.

## Éditions et droits

PDF et Excel (une feuille « Déclaration », une feuille « TVA » détaillée, une feuille « Retenues »). Consulter : « consulter » en comptabilité ; liquider : « valider » ; PDF et Excel : « exporter ».

## À valider par l'expert-comptable

- Les comptes de TVA due et de crédit (4441, 4449) et le journal de la liquidation.
- La présentation à reporter sur le formulaire de déclaration en vigueur : l'écran donne les montants, pas le formulaire officiel.
- Les taux de retenue : l'écran lit les montants passés, il ne les calcule pas.

## Essai en local

`npm run dev:local` ajoute des pièces **fictives** en novembre 2026 : deux prestations avec TVA (36 000 et 18 000), des fournitures (TVA 9 000), une imprimante (TVA 18 000 sur immobilisation), une réparation avec une retenue de 5 000 sur le « Prestataire d'essai », et une mission au brouillard. Avec awa.ndiaye@mtm.test, dans *TVA et retenues*, mois de novembre 2026 :

1. TVA collectée 56 700 (dont 2 700 sur les honoraires d'un loyer de novembre, ajouté pour la clôture du mois), déductible 27 000 (dont 18 000 sur immobilisations) : **TVA due 29 700 F** ; la pièce au brouillard est signalée.
2. Comparer avec *États comptables › Balance* de novembre : mouvements des comptes 4432, 4451 et 4454.
3. Liquider : la pièce OD solde 4432, 4451 et 4454 sur 4441. Télécharger le PDF.
4. Onglet *Retenues à la source* : 5 000 sur 4478, au nom du prestataire d'essai.
