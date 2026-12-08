-- Comptabilité générale (étape 4) : plan tiers (un compte par client, locataire, propriétaire, fournisseur, salarié), compteurs
-- de codes, comptes collectifs par type, et référentiel des fournisseurs. Les comptes des fiches existantes se créent
-- depuis l'écran Tiers (« Créer les comptes manquants »).
-- CreateTable
CREATE TABLE "compta_tiers" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "intitule" TEXT NOT NULL,
    "compteCollectifNumero" TEXT,
    "proprietaireId" TEXT,
    "locataireId" TEXT,
    "prospectId" TEXT,
    "userId" TEXT,
    "fournisseurId" TEXT,
    "delaiReglementJours" INTEGER,
    "modeReglement" TEXT,
    "statut" TEXT NOT NULL DEFAULT 'actif',
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "compta_tiers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "compta_compteurs_tiers" (
    "type" TEXT NOT NULL,
    "dernier" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "compta_compteurs_tiers_pkey" PRIMARY KEY ("type")
);

-- CreateTable
CREATE TABLE "compta_collectifs_tiers" (
    "type" TEXT NOT NULL,
    "compteNumero" TEXT NOT NULL,
    "modifieParId" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "compta_collectifs_tiers_pkey" PRIMARY KEY ("type")
);

-- CreateTable
CREATE TABLE "fournisseurs" (
    "id" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "ninea" TEXT,
    "rccm" TEXT,
    "telephone" TEXT,
    "email" TEXT,
    "adresse" TEXT,
    "notes" TEXT,
    "statut" TEXT NOT NULL DEFAULT 'actif',
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fournisseurs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "compta_tiers_code_key" ON "compta_tiers"("code");

-- CreateIndex
CREATE UNIQUE INDEX "compta_tiers_proprietaireId_key" ON "compta_tiers"("proprietaireId");

-- CreateIndex
CREATE UNIQUE INDEX "compta_tiers_locataireId_key" ON "compta_tiers"("locataireId");

-- CreateIndex
CREATE UNIQUE INDEX "compta_tiers_prospectId_key" ON "compta_tiers"("prospectId");

-- CreateIndex
CREATE UNIQUE INDEX "compta_tiers_userId_key" ON "compta_tiers"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "compta_tiers_fournisseurId_key" ON "compta_tiers"("fournisseurId");

-- CreateIndex
CREATE INDEX "compta_tiers_type_idx" ON "compta_tiers"("type");

-- CreateIndex
CREATE INDEX "compta_tiers_intitule_idx" ON "compta_tiers"("intitule");

-- CreateIndex
CREATE INDEX "fournisseurs_nom_idx" ON "fournisseurs"("nom");

-- AddForeignKey
ALTER TABLE "compta_tiers" ADD CONSTRAINT "compta_tiers_compteCollectifNumero_fkey" FOREIGN KEY ("compteCollectifNumero") REFERENCES "compta_comptes"("numero") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compta_tiers" ADD CONSTRAINT "compta_tiers_proprietaireId_fkey" FOREIGN KEY ("proprietaireId") REFERENCES "proprietaires"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compta_tiers" ADD CONSTRAINT "compta_tiers_locataireId_fkey" FOREIGN KEY ("locataireId") REFERENCES "locataires"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compta_tiers" ADD CONSTRAINT "compta_tiers_prospectId_fkey" FOREIGN KEY ("prospectId") REFERENCES "prospects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compta_tiers" ADD CONSTRAINT "compta_tiers_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compta_tiers" ADD CONSTRAINT "compta_tiers_fournisseurId_fkey" FOREIGN KEY ("fournisseurId") REFERENCES "fournisseurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compta_collectifs_tiers" ADD CONSTRAINT "compta_collectifs_tiers_compteNumero_fkey" FOREIGN KEY ("compteNumero") REFERENCES "compta_comptes"("numero") ON DELETE RESTRICT ON UPDATE CASCADE;

