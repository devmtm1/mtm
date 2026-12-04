-- Comptabilité, étape 11 : lettrage et suivi des tiers.
-- Le lettrage est rangé à part des lignes d'écriture : une ligne validée reste intouchable (déclencheur de l'étape 5),
-- lettrer ou délettrer ne crée ou ne supprime qu'un lettrage. La règle « Appel de loyer » reçoit sa date de départ.

-- AlterTable
ALTER TABLE "compta_regles" ADD COLUMN     "depuis" DATE;

-- CreateTable
CREATE TABLE "compta_lettrages" (
    "id" TEXT NOT NULL,
    "compteNumero" TEXT NOT NULL,
    "tiersId" TEXT,
    "numero" INTEGER NOT NULL,
    "complet" BOOLEAN NOT NULL,
    "mode" TEXT NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "compta_lettrages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "compta_lignes_lettrees" (
    "ligneId" TEXT NOT NULL,
    "lettrageId" TEXT NOT NULL,

    CONSTRAINT "compta_lignes_lettrees_pkey" PRIMARY KEY ("ligneId")
);

-- CreateIndex
CREATE INDEX "compta_lettrages_compteNumero_tiersId_idx" ON "compta_lettrages"("compteNumero", "tiersId");

-- CreateIndex
CREATE INDEX "compta_lignes_lettrees_lettrageId_idx" ON "compta_lignes_lettrees"("lettrageId");

-- AddForeignKey
ALTER TABLE "compta_lettrages" ADD CONSTRAINT "compta_lettrages_compteNumero_fkey" FOREIGN KEY ("compteNumero") REFERENCES "compta_comptes"("numero") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compta_lettrages" ADD CONSTRAINT "compta_lettrages_tiersId_fkey" FOREIGN KEY ("tiersId") REFERENCES "compta_tiers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compta_lignes_lettrees" ADD CONSTRAINT "compta_lignes_lettrees_ligneId_fkey" FOREIGN KEY ("ligneId") REFERENCES "compta_lignes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compta_lignes_lettrees" ADD CONSTRAINT "compta_lignes_lettrees_lettrageId_fkey" FOREIGN KEY ("lettrageId") REFERENCES "compta_lettrages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

