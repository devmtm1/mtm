-- Comptabilité générale (étape 2) : le plan comptable SYSCOHADA. Le plan de référence est chargé par le seed.
CREATE TABLE "compta_comptes" (
    "id" TEXT NOT NULL,
    "numero" TEXT NOT NULL,
    "intitule" TEXT NOT NULL,
    "classe" INTEGER NOT NULL,
    "nature" TEXT NOT NULL,
    "collectif" BOOLEAN NOT NULL DEFAULT false,
    "lettrable" BOOLEAN NOT NULL DEFAULT false,
    "reportANouveau" TEXT NOT NULL DEFAULT 'solde',
    "analytiqueObligatoire" BOOLEAN NOT NULL DEFAULT false,
    "rubrique" TEXT,
    "statut" TEXT NOT NULL DEFAULT 'actif',
    "origine" TEXT NOT NULL DEFAULT 'saisie',
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "compta_comptes_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "compta_comptes_numero_key" ON "compta_comptes"("numero");
CREATE INDEX "compta_comptes_classe_idx" ON "compta_comptes"("classe");
