-- Comptabilité, étape 8 : le branchement de la gestion locative.
--
-- reversements_loyers : le reversement des loyers à un propriétaire (encaissé, moins les honoraires de gestion et leur
-- TVA). Demandé, autorisé, puis payé avec sa preuve, comme les reversements des ventes ; le paiement devient une pièce.
--
-- mouvements_caution.modePaiement, sejours_locatifs.cautionVerseeMode / cautionRestitueeMode : le mode de paiement
-- d'une caution, qui désigne la caisse ou la banque de la pièce. Facultatifs : les cautions passées n'en ont pas.
--
-- compta_regles.taxeId : la taxe d'une règle de comptabilisation (la TVA sur les honoraires de gestion).

-- AlterTable
ALTER TABLE "mouvements_caution" ADD COLUMN     "modePaiement" TEXT;

-- AlterTable
ALTER TABLE "sejours_locatifs" ADD COLUMN     "cautionRestitueeMode" TEXT,
ADD COLUMN     "cautionVerseeMode" TEXT;

-- AlterTable
ALTER TABLE "compta_regles" ADD COLUMN     "taxeId" TEXT;

-- CreateTable
CREATE TABLE "reversements_loyers" (
    "id" TEXT NOT NULL,
    "numeroSeq" SERIAL NOT NULL,
    "proprietaireId" TEXT NOT NULL,
    "montant" DECIMAL(15,2) NOT NULL,
    "motif" TEXT NOT NULL,
    "statut" TEXT NOT NULL DEFAULT 'en_attente',
    "modePaiement" TEXT,
    "reference" TEXT,
    "datePaiement" DATE,
    "justificatifKey" TEXT,
    "justificatifType" TEXT,
    "motifRejet" TEXT,
    "createdById" TEXT NOT NULL,
    "autoriseParId" TEXT,
    "autoriseLe" TIMESTAMP(3),
    "motifAutorisation" TEXT,
    "payeParId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "reversements_loyers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "reversements_loyers_numeroSeq_key" ON "reversements_loyers"("numeroSeq");

-- CreateIndex
CREATE INDEX "reversements_loyers_proprietaireId_idx" ON "reversements_loyers"("proprietaireId");

-- CreateIndex
CREATE INDEX "reversements_loyers_statut_idx" ON "reversements_loyers"("statut");

-- AddForeignKey
ALTER TABLE "reversements_loyers" ADD CONSTRAINT "reversements_loyers_proprietaireId_fkey" FOREIGN KEY ("proprietaireId") REFERENCES "proprietaires"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reversements_loyers" ADD CONSTRAINT "reversements_loyers_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reversements_loyers" ADD CONSTRAINT "reversements_loyers_autoriseParId_fkey" FOREIGN KEY ("autoriseParId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reversements_loyers" ADD CONSTRAINT "reversements_loyers_payeParId_fkey" FOREIGN KEY ("payeParId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compta_regles" ADD CONSTRAINT "compta_regles_taxeId_fkey" FOREIGN KEY ("taxeId") REFERENCES "compta_taxes"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Un reversement porte toujours un montant positif, et un statut connu.
ALTER TABLE "reversements_loyers" ADD CONSTRAINT "reversements_loyers_montant_check" CHECK ("montant" > 0);
ALTER TABLE "reversements_loyers" ADD CONSTRAINT "reversements_loyers_statut_check"
  CHECK ("statut" IN ('en_attente', 'autorise', 'paye', 'rejete'));
