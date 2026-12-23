# Mettre en route la comptabilité, pas à pas

**Pour qui ?** Toute personne de MTM qui doit faire démarrer la comptabilité dans l'ERP (par exemple sur le site de test ou « staging »). Aucune connaissance de comptabilité n'est demandée : chaque étape dit quoi cliquer et quoi écrire.

**Combien de temps ?** Environ une heure la première fois, si les comptes ont déjà été choisis avec l'expert-comptable.

> **Important.** Les numéros de comptes cités ici (706, 4432, 6611…) sont des **repères** pour comprendre. Le choix définitif est celui de l'**expert-comptable**. Tant qu'il n'a pas répondu, utilisez-les comme valeurs provisoires et notez ce que vous avez choisi. Les données des captures sont des données d'essai.

---

## 1. Comprendre l'idée en une minute

L'ERP sait déjà qu'un loyer a été encaissé, qu'une dépense a été payée, qu'une facture a été émise. Pour en faire de la **comptabilité**, il lui manque une seule chose : **sur quel compte écrire chaque chose**. C'est ce que vous allez lui dire, une fois pour toutes.

```mermaid
flowchart LR
    A["Une opération dans l'ERP<br/>(loyer encaissé, dépense, facture…)"] --> B{"L'ERP connaît-il<br/>les comptes à utiliser ?"}
    B -- Oui --> C["Pièce proposée<br/>(brouillard)"]
    B -- Non --> D["En erreur<br/>avec la raison"]
    D -- "Vous réglez le compte<br/>puis « Retraiter »" --> C
    C -- "Vous contrôlez<br/>puis « Valider »" --> E["Pièce validée<br/>avec son numéro"]
```

Rien ne se perd : une opération en erreur **attend** que vous ayez réglé le compte manquant.

---

## 2. Ce qu'il faut régler, dans l'ordre

```mermaid
flowchart TD
    E1["Étape 1<br/>Ouvrir l'exercice de l'année"] --> E2["Étape 2<br/>Vérifier le plan comptable"]
    E2 --> E3["Étape 3<br/>Rattacher caisses, banques,<br/>catégories et tiers"]
    E3 --> E4["Étape 4<br/>Régler les règles<br/>(honoraires, avances, cautions…)"]
    E4 --> E5["Étape 5<br/>Retraiter les erreurs<br/>et valider les pièces"]
```

| Étape | Où dans le menu | Ce que vous faites |
|---|---|---|
| 1 | Paramétrage › Exercices | Ouvrir l'année comptable |
| 2 | Paramétrage › Plan comptable | Vérifier que les comptes existent |
| 3 | Paramétrage › Paramètres comptables | Appliquer le paramétrage MTM en un clic, puis dire quel compte va avec chaque catégorie |
| 4 | Saisie et contrôle › À comptabiliser › onglet Règles | Régler les cas particuliers, dont les honoraires |
| 5 | Saisie et contrôle › À comptabiliser | Retraiter les erreurs, puis valider |

---

## Étape 1. Ouvrir l'exercice

Un **exercice** est une année comptable (du 1er janvier au 31 décembre). Sans exercice ouvert, l'en-tête affiche « **Aucun exercice : en ouvrir un** » et aucune pièce ne peut être validée.

1. Cliquez sur la pastille de l'exercice en haut de l'écran, ou ouvrez **Paramétrage › Exercices**.
2. Créez l'exercice de l'année en cours : début **01/01**, fin **31/12**.
3. Vérifiez que la pastille affiche maintenant « Exercice 2026 » (avec le point vert).

![La page des exercices](img/mise-en-route/01-exercices.png)

---

## Étape 2. Vérifier le plan comptable

Le **plan comptable** est la liste de tous les comptes. Vérifiez qu'il contient au moins :

| Il faut un compte pour… | Classe | Repère (à confirmer) |
|---|---|---|
| Les honoraires de gestion encaissés par MTM | 7 | 706 |
| La TVA collectée (si MTM facture de la TVA) | 4 | 4432 |
| Chaque banque, caisse ou portefeuille mobile | 5 | 52… / 57… / 552… |
| Les propriétaires (compte collectif) | 4 | 47… ou 41… |
| Les locataires (compte collectif) | 4 | 41… |

1. Ouvrez **Paramétrage › Plan comptable** et cherchez chaque compte.
2. S'il manque, créez-le avec le bouton de création de la page.

![Le plan comptable](img/mise-en-route/02-plan.png)

---

## Étape 3. Rattacher les comptes

Ouvrez **Paramétrage › Paramètres comptables**. L'onglet **À rattacher** montre un **compteur orange** : c'est le nombre d'éléments qui n'ont pas encore de compte. Votre objectif est de le **faire tomber à zéro**.

![Paramètres comptables : onglet À rattacher](img/mise-en-route/03-rattachements.png)

**Le plus rapide :** en haut de l'onglet, le cadre **Paramétrage MTM** applique d'un clic les choix retenus le 13 décembre 2026 (comptes, TVA, tiers, caisses et banques, règles des honoraires et des cautions). Il ne touche à rien de ce qui est déjà réglé ; voir [Paramètres](parametres.md#le-paramétrage-mtm-en-un-clic). Il reste ensuite surtout les catégories de dépenses et de recettes.

L'écran a trois blocs, du haut vers le bas.

### 3.1 Caisses, banques et portefeuilles
Chaque compte de trésorerie de l'ERP (banque, caisse, Wave, Orange Money…) reçoit un compte de **classe 5**.
- Cliquez sur **Choisir** sur la ligne, puis sélectionnez le compte.
- Un journal (BQ1, CA1…) est créé tout seul.
- Deux portefeuilles ne peuvent pas partager le même compte : créez un sous-compte pour chacun.

### 3.2 Catégories de dépenses et de recettes
Chaque catégorie (Salaires, Loyer bureaux, Fournitures…) reçoit un compte : une **charge** (classe 6) pour une dépense, un **produit** (classe 7) pour une recette.

**Astuce : quand l'ERP propose un compte, un clic suffit.** Sur l'exemple ci-dessous, « Salaires » propose le 6611. Cliquez sur **Accepter 6611**. Sinon, **Choisir** pour en prendre un autre.

![Catégories : les propositions de l'ERP](img/mise-en-route/10-categories.png)

### 3.3 Comptes collectifs des tiers
Choisissez le compte de classe 4 de **tous les propriétaires**, puis celui de **tous les locataires**. Chaque propriétaire et chaque locataire a ensuite sa propre ligne, rangée sous son compte collectif.

### 3.4 Les autres onglets (à regarder une fois)
- **Journaux** : la liste des journaux. Ceux de caisse et de banque sont déjà créés par l'étape 3.1.
- **Taxes** : le code de TVA. Créez-le ici si MTM facture de la TVA sur ses honoraires.

![Les journaux](img/mise-en-route/04-journaux.png)

![Les codes de taxes](img/mise-en-route/05-taxes.png)

**Vous avez fini quand** le compteur « À rattacher » est à zéro, ou que ce qu'il reste est volontaire.

---

## Étape 4. Régler les règles (la cause de votre erreur « Honoraires de gestion »)

Certaines écritures ne se déduisent pas d'une catégorie : une avance, une caution, les **honoraires de gestion** retenus sur un loyer… Pour celles-là, l'ERP vous demande de choisir le compte dans l'onglet **Règles**.

### L'erreur que vous voyez

![L'erreur : la règle « Honoraires de gestion » n'a pas de compte](img/mise-en-route/07-erreurs.png)

> « La règle « Honoraires de gestion » n'a pas de compte : réglez-la dans À comptabiliser › Règles. »

### Comment la corriger

1. Ouvrez **À comptabiliser** et cliquez sur l'onglet **Règles**.
2. Repérez la ligne **Honoraires de gestion** (une pastille orange « **Compte à régler** » la signale).
3. Dans la colonne **Compte**, écrivez le numéro du compte de produit des honoraires (repère : **706…**). Le nom du compte s'affiche dessous quand il est reconnu.
4. Si MTM applique de la TVA sur ses honoraires, choisissez le **code de taxe** dans le menu sous le compte. Sinon, laissez « Sans TVA ».
5. Cliquez sur **Enregistrer** à droite de la ligne.

![L'onglet Règles](img/mise-en-route/06-regles.png)

Voici la ligne une fois remplie (exemple d'essai : compte 7061, taxe TVA18) :

![La règle des honoraires de gestion, réglée](img/mise-en-route/09-honoraires.png)

### Ce que cela produit, avec un exemple chiffré (fictif)
Un loyer de **100 000 F** est encaissé pour un propriétaire. MTM retient **10 %** d'honoraires, soit 10 000 F, avec 18 % de TVA sur cette somme (1 800 F).

| Ligne | Compte | Débit | Crédit |
|---|---|---|---|
| Le propriétaire est débité des honoraires et de la TVA | Compte collectif propriétaires | 11 800 | |
| Honoraires de MTM | **Le compte que vous avez réglé** (706…) | | 10 000 |
| TVA sur les honoraires | Compte de la taxe choisie (4432…) | | 1 800 |

C'est exactement ce que vous venez de paramétrer : **sans le compte de la règle, la ligne « Honoraires » ne peut pas s'écrire**, et l'opération reste en erreur.

### Les autres règles
Parcourez toute la liste : chaque ligne marquée « Compte à régler » demande un compte. Les plus courantes :

| Règle | Que choisir | Repère (à confirmer) |
|---|---|---|
| Dépense versée en avance | Le compte d'avance (ce n'est pas une charge) | 4… |
| Dépense de remboursement | Le compte du remboursement | 4… |
| Caution reçue | Dépôts et cautionnements reçus | 165… |
| Retenue sur caution | Compte crédité de la somme retenue | 7… |
| Honoraires de gestion | Produit des honoraires + taxe | 706… |

Les lignes **Dépense** et **Recette** simples n'ont pas besoin de compte ici : elles prennent celui de leur catégorie (étape 3.2).

---

## Étape 5. Retraiter les erreurs et valider

1. Ouvrez **À comptabiliser**, onglet **En erreur**.
2. Cliquez sur **Retraiter** sur chaque ligne (ou sur **Traiter maintenant** en haut de la page pour tout reprendre d'un coup).
3. Les opérations réglées passent dans l'onglet **Pièces proposées**. Si une erreur reste, son message dit ce qu'il manque encore.
4. Ouvrez une pièce pour la contrôler : date, journal, comptes, montants.
5. Cochez les pièces correctes, puis cliquez sur **Valider la sélection**. Elles reçoivent leur numéro et entrent dans la comptabilité.

![Les pièces proposées, prêtes à valider](img/mise-en-route/08-proposees.png)

Une opération qui ne doit pas être comptabilisée se met de côté avec **Écarter** : indiquez le motif. Elle apparaît dans l'onglet **Écartés** et peut être reprise.

---

## Si ça ne marche pas

| Ce que vous voyez | Ce que ça veut dire | Que faire |
|---|---|---|
| « Aucun exercice : en ouvrir un » | Aucune année comptable n'est ouverte | Étape 1 |
| « La règle « … » n'a pas de compte » | Une règle n'a pas son compte | Étape 4, onglet Règles |
| « La catégorie « … » n'a pas de compte » | Une catégorie n'est pas rattachée | Étape 3.2 |
| « Compte bancaire … n'est rattaché à aucun compte de classe 5 » | Une banque ou caisse n'est pas rattachée | Étape 3.1 |
| Pas de bouton **Enregistrer** ou **Valider** | Vous n'avez pas le droit de régler ou valider | Demandez à la Direction de vous accorder le droit |
| Une erreur reste après **Retraiter** | Un autre élément manque | Lisez le message de la ligne : il dit lequel |

## À retenir

- On règle **une fois**, puis tout le monde profite des réglages.
- Une opération en erreur **n'est jamais perdue**.
- **Les comptes définitifs sont validés par l'expert-comptable.** Le questionnaire qui lui a été préparé couvre ces choix.

Pour aller plus loin : [paramètres](parametres.md), [comptabilisation](comptabilisation.md), [gestion locative](gestion-locative.md).
