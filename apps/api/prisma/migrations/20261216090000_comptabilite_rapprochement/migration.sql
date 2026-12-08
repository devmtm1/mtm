-- Comptabilité, étape 12 : rapprochement bancaire.
-- Le pointage des lignes du relevé (importé dans Finances) sur les écritures du compte 52x/55x de la banque, et les
-- états de rapprochement mensuels conservés tels qu'ils ont été arrêtés.
-- CreateTable
CREATE TABLE "compta_pointages_bancaires" (
    "releveLigneId" TEXT NOT NULL,
    "ligneId" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "compta_pointages_bancaires_pkey" PRIMARY KEY ("releveLigneId")
);

-- CreateTable
CREATE TABLE "compta_etats_rapprochement" (
    "id" TEXT NOT NULL,
    "compteTresorerieId" TEXT NOT NULL,
    "compteNumero" TEXT NOT NULL,
    "au" DATE NOT NULL,
    "soldeReleve" DECIMAL(15,2) NOT NULL,
    "soldeComptable" DECIMAL(15,2) NOT NULL,
    "ecrituresEnAttente" DECIMAL(15,2) NOT NULL,
    "releveNonComptabilise" DECIMAL(15,2) NOT NULL,
    "ecart" DECIMAL(15,2) NOT NULL,
    "detail" JSONB NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "compta_etats_rapprochement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "compta_pointages_bancaires_ligneId_key" ON "compta_pointages_bancaires"("ligneId");

-- CreateIndex
CREATE UNIQUE INDEX "compta_etats_rapprochement_compteTresorerieId_au_key" ON "compta_etats_rapprochement"("compteTresorerieId", "au");

-- AddForeignKey
ALTER TABLE "compta_pointages_bancaires" ADD CONSTRAINT "compta_pointages_bancaires_releveLigneId_fkey" FOREIGN KEY ("releveLigneId") REFERENCES "releve_lignes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compta_pointages_bancaires" ADD CONSTRAINT "compta_pointages_bancaires_ligneId_fkey" FOREIGN KEY ("ligneId") REFERENCES "compta_lignes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compta_etats_rapprochement" ADD CONSTRAINT "compta_etats_rapprochement_compteTresorerieId_fkey" FOREIGN KEY ("compteTresorerieId") REFERENCES "comptes_tresorerie"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

