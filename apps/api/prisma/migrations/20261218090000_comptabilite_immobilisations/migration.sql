-- Étape 14 de la comptabilité : immobilisations et amortissements.
-- Les fiches d'immobilisation (reliées au patrimoine matériel) et les dotations passées, mois par mois.
-- CreateTable
CREATE TABLE "compta_immobilisations" (
    "id" TEXT NOT NULL,
    "numero" INTEGER NOT NULL,
    "designation" TEXT NOT NULL,
    "compteNumero" TEXT NOT NULL,
    "compteAmortissementNumero" TEXT,
    "compteDotationNumero" TEXT,
    "sectionId" TEXT,
    "materielId" TEXT,
    "parentId" TEXT,
    "dateAcquisition" DATE NOT NULL,
    "dateMiseEnService" DATE NOT NULL,
    "valeurOrigine" DECIMAL(15,2) NOT NULL,
    "valeurResiduelle" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "dureeMois" INTEGER,
    "comptabiliseDepuis" DATE NOT NULL,
    "fournisseur" TEXT,
    "reference" TEXT,
    "notes" TEXT,
    "statut" TEXT NOT NULL DEFAULT 'en_service',
    "dateSortie" DATE,
    "prixCession" DECIMAL(15,2),
    "motifSortie" TEXT,
    "pieceSortieId" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "compta_immobilisations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "compta_dotations_amortissement" (
    "id" TEXT NOT NULL,
    "immobilisationId" TEXT NOT NULL,
    "mois" DATE NOT NULL,
    "montant" DECIMAL(15,2) NOT NULL,
    "pieceId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "compta_dotations_amortissement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "compta_immobilisations_numero_key" ON "compta_immobilisations"("numero");

-- CreateIndex
CREATE UNIQUE INDEX "compta_immobilisations_materielId_key" ON "compta_immobilisations"("materielId");

-- CreateIndex
CREATE UNIQUE INDEX "compta_immobilisations_pieceSortieId_key" ON "compta_immobilisations"("pieceSortieId");

-- CreateIndex
CREATE INDEX "compta_immobilisations_compteNumero_idx" ON "compta_immobilisations"("compteNumero");

-- CreateIndex
CREATE INDEX "compta_immobilisations_statut_idx" ON "compta_immobilisations"("statut");

-- CreateIndex
CREATE INDEX "compta_dotations_amortissement_pieceId_idx" ON "compta_dotations_amortissement"("pieceId");

-- CreateIndex
CREATE UNIQUE INDEX "compta_dotations_amortissement_immobilisationId_mois_key" ON "compta_dotations_amortissement"("immobilisationId", "mois");

-- AddForeignKey
ALTER TABLE "compta_immobilisations" ADD CONSTRAINT "compta_immobilisations_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "compta_sections"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compta_immobilisations" ADD CONSTRAINT "compta_immobilisations_materielId_fkey" FOREIGN KEY ("materielId") REFERENCES "materiels"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compta_immobilisations" ADD CONSTRAINT "compta_immobilisations_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "compta_immobilisations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compta_immobilisations" ADD CONSTRAINT "compta_immobilisations_pieceSortieId_fkey" FOREIGN KEY ("pieceSortieId") REFERENCES "compta_pieces"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compta_dotations_amortissement" ADD CONSTRAINT "compta_dotations_amortissement_immobilisationId_fkey" FOREIGN KEY ("immobilisationId") REFERENCES "compta_immobilisations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compta_dotations_amortissement" ADD CONSTRAINT "compta_dotations_amortissement_pieceId_fkey" FOREIGN KEY ("pieceId") REFERENCES "compta_pieces"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

