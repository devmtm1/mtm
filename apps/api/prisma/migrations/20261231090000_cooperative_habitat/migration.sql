-- Coopérative d'habitat : réalisations, terrains proposés aux coopératives, photos, demandes de partenariat et clics WhatsApp.

-- CreateTable
CREATE TABLE "cooperative_projects" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "annee" INTEGER,
    "localisation" TEXT,
    "nombreParcelles" INTEGER,
    "surfaceParcelle" TEXT,
    "description" TEXT,
    "statut" TEXT NOT NULL DEFAULT 'livre',
    "logoKey" TEXT,
    "ordre" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cooperative_projects_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cooperative_offers" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "region" TEXT NOT NULL,
    "localisation" TEXT,
    "superficieParcelle" INTEGER NOT NULL,
    "superficieTotale" INTEGER,
    "typeDocument" TEXT NOT NULL,
    "prixIndicatif" DECIMAL(15,0),
    "nombreParcelles" INTEGER,
    "modalitesPaiement" TEXT,
    "description" TEXT,
    "statut" TEXT NOT NULL DEFAULT 'disponible',
    "ordre" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cooperative_offers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cooperative_medias" (
    "id" TEXT NOT NULL,
    "projectId" TEXT,
    "offerId" TEXT,
    "storageKey" TEXT NOT NULL,
    "resourceType" TEXT NOT NULL DEFAULT 'image',
    "legende" TEXT,
    "ordre" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cooperative_medias_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cooperative_requests" (
    "id" TEXT NOT NULL,
    "nomCooperative" TEXT NOT NULL,
    "nomRepresentant" TEXT NOT NULL,
    "fonction" TEXT NOT NULL,
    "telephone" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "region" TEXT,
    "nombreMembres" INTEGER,
    "nombreParcelles" INTEGER,
    "superficieSouhaitee" TEXT,
    "budgetParMembre" DECIMAL(15,0),
    "typeTitre" TEXT,
    "delai" TEXT,
    "informations" TEXT,
    "consentementLe" TIMESTAMP(3) NOT NULL,
    "statut" TEXT NOT NULL DEFAULT 'nouvelle',
    "noteInterne" TEXT,
    "offerId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cooperative_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cooperative_clics" (
    "id" TEXT NOT NULL,
    "offerId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cooperative_clics_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "cooperative_projects_slug_key" ON "cooperative_projects"("slug");

-- CreateIndex
CREATE INDEX "cooperative_projects_isActive_ordre_idx" ON "cooperative_projects"("isActive", "ordre");

-- CreateIndex
CREATE UNIQUE INDEX "cooperative_offers_slug_key" ON "cooperative_offers"("slug");

-- CreateIndex
CREATE INDEX "cooperative_offers_isActive_ordre_idx" ON "cooperative_offers"("isActive", "ordre");

-- CreateIndex
CREATE INDEX "cooperative_medias_projectId_idx" ON "cooperative_medias"("projectId");

-- CreateIndex
CREATE INDEX "cooperative_medias_offerId_idx" ON "cooperative_medias"("offerId");

-- CreateIndex
CREATE INDEX "cooperative_requests_statut_createdAt_idx" ON "cooperative_requests"("statut", "createdAt");

-- CreateIndex
CREATE INDEX "cooperative_requests_offerId_idx" ON "cooperative_requests"("offerId");

-- CreateIndex
CREATE INDEX "cooperative_clics_createdAt_idx" ON "cooperative_clics"("createdAt");

-- AddForeignKey
ALTER TABLE "cooperative_medias" ADD CONSTRAINT "cooperative_medias_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "cooperative_projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cooperative_medias" ADD CONSTRAINT "cooperative_medias_offerId_fkey" FOREIGN KEY ("offerId") REFERENCES "cooperative_offers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cooperative_requests" ADD CONSTRAINT "cooperative_requests_offerId_fkey" FOREIGN KEY ("offerId") REFERENCES "cooperative_offers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cooperative_clics" ADD CONSTRAINT "cooperative_clics_offerId_fkey" FOREIGN KEY ("offerId") REFERENCES "cooperative_offers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

