-- Comptabilité générale (étape 3) : journaux et leurs compteurs de pièces, codes taxes, sections analytiques, articles,
-- et rattachement des comptes de trésorerie et des catégories de Finances au plan comptable. Aucune donnée n'est chargée :
-- la comptabilité crée ou valide chaque élément depuis l'écran Paramètres.

-- AlterTable
ALTER TABLE "comptes_tresorerie" ADD COLUMN     "compteGeneralNumero" TEXT;

-- CreateTable
CREATE TABLE "compta_journaux" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "intitule" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "compteNumero" TEXT,
    "compteTresorerieId" TEXT,
    "statut" TEXT NOT NULL DEFAULT 'actif',
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "compta_journaux_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "compta_compteurs_journaux" (
    "journalId" TEXT NOT NULL,
    "exerciceId" TEXT NOT NULL,
    "dernier" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "compta_compteurs_journaux_pkey" PRIMARY KEY ("journalId","exerciceId")
);

-- CreateTable
CREATE TABLE "compta_taxes" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "intitule" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "taux" DECIMAL(5,2) NOT NULL,
    "compteNumero" TEXT NOT NULL,
    "statut" TEXT NOT NULL DEFAULT 'actif',
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "compta_taxes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "compta_sections" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "intitule" TEXT NOT NULL,
    "activite" TEXT,
    "statut" TEXT NOT NULL DEFAULT 'actif',
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "compta_sections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "compta_rattachements_categories" (
    "id" TEXT NOT NULL,
    "sens" TEXT NOT NULL,
    "categorie" TEXT NOT NULL,
    "compteNumero" TEXT NOT NULL,
    "sectionId" TEXT,
    "modifieParId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "compta_rattachements_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "compta_articles" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "intitule" TEXT NOT NULL,
    "compteNumero" TEXT NOT NULL,
    "taxeId" TEXT,
    "sectionId" TEXT,
    "statut" TEXT NOT NULL DEFAULT 'actif',
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "compta_articles_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "compta_journaux_code_key" ON "compta_journaux"("code");

-- CreateIndex
CREATE UNIQUE INDEX "compta_journaux_compteTresorerieId_key" ON "compta_journaux"("compteTresorerieId");

-- CreateIndex
CREATE UNIQUE INDEX "compta_taxes_code_key" ON "compta_taxes"("code");

-- CreateIndex
CREATE UNIQUE INDEX "compta_sections_code_key" ON "compta_sections"("code");

-- CreateIndex
CREATE UNIQUE INDEX "compta_rattachements_categories_sens_categorie_key" ON "compta_rattachements_categories"("sens", "categorie");

-- CreateIndex
CREATE UNIQUE INDEX "compta_articles_code_key" ON "compta_articles"("code");

-- CreateIndex
CREATE UNIQUE INDEX "comptes_tresorerie_compteGeneralNumero_key" ON "comptes_tresorerie"("compteGeneralNumero");

-- AddForeignKey
ALTER TABLE "comptes_tresorerie" ADD CONSTRAINT "comptes_tresorerie_compteGeneralNumero_fkey" FOREIGN KEY ("compteGeneralNumero") REFERENCES "compta_comptes"("numero") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compta_journaux" ADD CONSTRAINT "compta_journaux_compteNumero_fkey" FOREIGN KEY ("compteNumero") REFERENCES "compta_comptes"("numero") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compta_journaux" ADD CONSTRAINT "compta_journaux_compteTresorerieId_fkey" FOREIGN KEY ("compteTresorerieId") REFERENCES "comptes_tresorerie"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compta_compteurs_journaux" ADD CONSTRAINT "compta_compteurs_journaux_journalId_fkey" FOREIGN KEY ("journalId") REFERENCES "compta_journaux"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compta_compteurs_journaux" ADD CONSTRAINT "compta_compteurs_journaux_exerciceId_fkey" FOREIGN KEY ("exerciceId") REFERENCES "compta_exercices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compta_taxes" ADD CONSTRAINT "compta_taxes_compteNumero_fkey" FOREIGN KEY ("compteNumero") REFERENCES "compta_comptes"("numero") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compta_rattachements_categories" ADD CONSTRAINT "compta_rattachements_categories_compteNumero_fkey" FOREIGN KEY ("compteNumero") REFERENCES "compta_comptes"("numero") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compta_rattachements_categories" ADD CONSTRAINT "compta_rattachements_categories_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "compta_sections"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compta_articles" ADD CONSTRAINT "compta_articles_compteNumero_fkey" FOREIGN KEY ("compteNumero") REFERENCES "compta_comptes"("numero") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compta_articles" ADD CONSTRAINT "compta_articles_taxeId_fkey" FOREIGN KEY ("taxeId") REFERENCES "compta_taxes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compta_articles" ADD CONSTRAINT "compta_articles_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "compta_sections"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

