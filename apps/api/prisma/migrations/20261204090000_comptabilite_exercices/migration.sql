-- Comptabilité générale (étape 1) : exercices comptables et leurs périodes mensuelles.
CREATE TABLE "compta_exercices" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "libelle" TEXT NOT NULL,
    "debut" DATE NOT NULL,
    "fin" DATE NOT NULL,
    "statut" TEXT NOT NULL DEFAULT 'ouvert',
    "clotureLe" TIMESTAMP(3),
    "clotureParId" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "compta_exercices_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "compta_periodes" (
    "id" TEXT NOT NULL,
    "exerciceId" TEXT NOT NULL,
    "numero" INTEGER NOT NULL,
    "libelle" TEXT NOT NULL,
    "debut" DATE NOT NULL,
    "fin" DATE NOT NULL,
    "statut" TEXT NOT NULL DEFAULT 'ouverte',
    "clotureeLe" TIMESTAMP(3),
    "clotureeParId" TEXT,
    "motifReouverture" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "compta_periodes_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "compta_exercices_code_key" ON "compta_exercices"("code");
CREATE INDEX "compta_exercices_debut_idx" ON "compta_exercices"("debut");
CREATE UNIQUE INDEX "compta_periodes_exerciceId_numero_key" ON "compta_periodes"("exerciceId", "numero");
CREATE INDEX "compta_periodes_debut_fin_idx" ON "compta_periodes"("debut", "fin");

ALTER TABLE "compta_periodes" ADD CONSTRAINT "compta_periodes_exerciceId_fkey" FOREIGN KEY ("exerciceId") REFERENCES "compta_exercices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

