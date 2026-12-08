-- Étape 19 : échanges avec Sage 100.
-- Le format du fichier d'écritures (une seule ligne), l'historique des exports, et les comparaisons mensuelles
-- de la balance de l'ERP avec celle de Sage pendant la marche en parallèle.


-- CreateTable
CREATE TABLE "compta_format_sage" (
    "id" TEXT NOT NULL DEFAULT 'principal',
    "colonnes" TEXT NOT NULL,
    "separateur" TEXT NOT NULL DEFAULT ';',
    "formatDate" TEXT NOT NULL DEFAULT 'JJ/MM/AAAA',
    "separateurDecimal" TEXT NOT NULL DEFAULT ',',
    "entete" BOOLEAN NOT NULL DEFAULT false,
    "longueurCompte" INTEGER,
    "encodage" TEXT NOT NULL DEFAULT 'windows-1252',
    "tronquerTextes" BOOLEAN NOT NULL DEFAULT true,
    "modifieParId" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "compta_format_sage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "compta_exports_sage" (
    "id" TEXT NOT NULL,
    "exerciceId" TEXT NOT NULL,
    "du" DATE NOT NULL,
    "au" DATE NOT NULL,
    "journaux" TEXT,
    "aNouveaux" BOOLEAN NOT NULL DEFAULT false,
    "nombrePieces" INTEGER NOT NULL,
    "nombreLignes" INTEGER NOT NULL,
    "totalDebit" DECIMAL(15,2) NOT NULL,
    "totalCredit" DECIMAL(15,2) NOT NULL,
    "nomFichier" TEXT NOT NULL,
    "empreinte" TEXT NOT NULL,
    "creeParId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "compta_exports_sage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "compta_comparaisons_sage" (
    "id" TEXT NOT NULL,
    "exerciceId" TEXT NOT NULL,
    "mois" TEXT NOT NULL,
    "nomFichier" TEXT NOT NULL,
    "comptesCompares" INTEGER NOT NULL,
    "ecarts" INTEGER NOT NULL,
    "totalEcart" DECIMAL(15,2) NOT NULL,
    "detail" TEXT NOT NULL,
    "creeParId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "compta_comparaisons_sage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "compta_exports_sage_exerciceId_du_idx" ON "compta_exports_sage"("exerciceId", "du");

-- CreateIndex
CREATE INDEX "compta_comparaisons_sage_exerciceId_mois_idx" ON "compta_comparaisons_sage"("exerciceId", "mois");

-- AddForeignKey
ALTER TABLE "compta_exports_sage" ADD CONSTRAINT "compta_exports_sage_exerciceId_fkey" FOREIGN KEY ("exerciceId") REFERENCES "compta_exercices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compta_comparaisons_sage" ADD CONSTRAINT "compta_comparaisons_sage_exerciceId_fkey" FOREIGN KEY ("exerciceId") REFERENCES "compta_exercices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

