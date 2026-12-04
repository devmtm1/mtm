-- Étape 13 de la comptabilité : TVA et retenues à la source.
-- La liquidation de la TVA de chaque mois, conservée avec sa pièce validée (une par mois).
-- CreateTable
CREATE TABLE "compta_liquidations_tva" (
    "id" TEXT NOT NULL,
    "mois" DATE NOT NULL,
    "pieceId" TEXT NOT NULL,
    "tvaCollectee" DECIMAL(15,2) NOT NULL,
    "tvaDeductible" DECIMAL(15,2) NOT NULL,
    "creditAnterieur" DECIMAL(15,2) NOT NULL,
    "tvaDue" DECIMAL(15,2) NOT NULL,
    "creditAReporter" DECIMAL(15,2) NOT NULL,
    "detail" JSONB NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "compta_liquidations_tva_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "compta_liquidations_tva_mois_key" ON "compta_liquidations_tva"("mois");

-- CreateIndex
CREATE UNIQUE INDEX "compta_liquidations_tva_pieceId_key" ON "compta_liquidations_tva"("pieceId");

-- AddForeignKey
ALTER TABLE "compta_liquidations_tva" ADD CONSTRAINT "compta_liquidations_tva_pieceId_fkey" FOREIGN KEY ("pieceId") REFERENCES "compta_pieces"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

