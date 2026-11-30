-- CreateTable
CREATE TABLE "visites_terrain" (
    "id" TEXT NOT NULL,
    "referenceInterne" TEXT NOT NULL,
    "terrainId" TEXT,
    "lieu" TEXT,
    "commune" TEXT,
    "dateVisite" DATE NOT NULL,
    "heure" TEXT,
    "motif" TEXT NOT NULL DEFAULT 'premiere',
    "equipe" TEXT,
    "latitude" DECIMAL(10,7),
    "longitude" DECIMAL(10,7),
    "acces" TEXT,
    "environnement" TEXT,
    "occupation" TEXT,
    "constructions" TEXT,
    "risques" TEXT,
    "observations" TEXT,
    "conclusion" TEXT NOT NULL DEFAULT 'rien_a_signaler',
    "suite" TEXT,
    "auteurId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "visites_terrain_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "visites_terrain_fichiers" (
    "id" TEXT NOT NULL,
    "visiteId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "title" TEXT,
    "storageKey" TEXT NOT NULL,
    "resourceType" TEXT NOT NULL,
    "taille" INTEGER,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "visites_terrain_fichiers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "visites_terrain_referenceInterne_key" ON "visites_terrain"("referenceInterne");

-- CreateIndex
CREATE INDEX "visites_terrain_terrainId_dateVisite_idx" ON "visites_terrain"("terrainId", "dateVisite");

-- CreateIndex
CREATE INDEX "visites_terrain_auteurId_idx" ON "visites_terrain"("auteurId");

-- CreateIndex
CREATE INDEX "visites_terrain_dateVisite_idx" ON "visites_terrain"("dateVisite");

-- CreateIndex
CREATE INDEX "visites_terrain_conclusion_idx" ON "visites_terrain"("conclusion");

-- CreateIndex
CREATE INDEX "visites_terrain_fichiers_visiteId_role_idx" ON "visites_terrain_fichiers"("visiteId", "role");

-- AddForeignKey
ALTER TABLE "visites_terrain" ADD CONSTRAINT "visites_terrain_terrainId_fkey" FOREIGN KEY ("terrainId") REFERENCES "terrains"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visites_terrain" ADD CONSTRAINT "visites_terrain_auteurId_fkey" FOREIGN KEY ("auteurId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visites_terrain_fichiers" ADD CONSTRAINT "visites_terrain_fichiers_visiteId_fkey" FOREIGN KEY ("visiteId") REFERENCES "visites_terrain"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visites_terrain_fichiers" ADD CONSTRAINT "visites_terrain_fichiers_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

