-- Étape 15 de la comptabilité : clôture du mois.
-- Les soldes de chaque mois clôturé, par compte et par tiers, gardés pour la rapidité des états.
-- AlterTable
ALTER TABLE "compta_periodes" ADD COLUMN     "soldesGardesLe" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "compta_soldes_mensuels" (
    "id" TEXT NOT NULL,
    "periodeId" TEXT NOT NULL,
    "compteNumero" TEXT NOT NULL,
    "tiersId" TEXT,
    "debit" DECIMAL(15,2) NOT NULL,
    "credit" DECIMAL(15,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "compta_soldes_mensuels_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "compta_soldes_mensuels_periodeId_idx" ON "compta_soldes_mensuels"("periodeId");

-- CreateIndex
CREATE INDEX "compta_soldes_mensuels_compteNumero_idx" ON "compta_soldes_mensuels"("compteNumero");

-- AddForeignKey
ALTER TABLE "compta_soldes_mensuels" ADD CONSTRAINT "compta_soldes_mensuels_periodeId_fkey" FOREIGN KEY ("periodeId") REFERENCES "compta_periodes"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Les mois déjà clôturés : leurs soldes, calculés une fois ici.
INSERT INTO "compta_soldes_mensuels" ("id", "periodeId", "compteNumero", "tiersId", "debit", "credit")
SELECT gen_random_uuid()::text, p."periodeId", l."compteNumero", l."tiersId",
       COALESCE(SUM(l."debit"), 0), COALESCE(SUM(l."credit"), 0)
  FROM "compta_lignes" l
  JOIN "compta_pieces" p ON p."id" = l."pieceId"
  JOIN "compta_periodes" pe ON pe."id" = p."periodeId"
 WHERE pe."statut" = 'cloturee' AND p."statut" = 'validee'
 GROUP BY p."periodeId", l."compteNumero", l."tiersId"
HAVING COALESCE(SUM(l."debit"), 0) <> 0 OR COALESCE(SUM(l."credit"), 0) <> 0;

UPDATE "compta_periodes" SET "soldesGardesLe" = CURRENT_TIMESTAMP WHERE "statut" = 'cloturee';
