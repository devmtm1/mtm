-- Étape 17 : les états financiers définitifs d’un exercice clôturé, archivés avec leur empreinte SHA-256.
-- La rubrique des comptes existait déjà (colonne « rubrique » de compta_comptes) : vide, elle vient du référentiel.


-- CreateTable
CREATE TABLE "compta_etats_archives" (
    "id" TEXT NOT NULL,
    "exerciceId" TEXT NOT NULL,
    "contenu" TEXT NOT NULL,
    "empreinte" TEXT NOT NULL,
    "archiveParId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "compta_etats_archives_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "compta_etats_archives_exerciceId_key" ON "compta_etats_archives"("exerciceId");

-- AddForeignKey
ALTER TABLE "compta_etats_archives" ADD CONSTRAINT "compta_etats_archives_exerciceId_fkey" FOREIGN KEY ("exerciceId") REFERENCES "compta_exercices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

