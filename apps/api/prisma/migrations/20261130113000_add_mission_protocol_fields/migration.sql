ALTER TABLE "missions_verification"
  ADD COLUMN "natureBien" TEXT,
  ADD COLUMN "departement" TEXT,
  ADD COLUMN "quartier" TEXT,
  ADD COLUMN "lot" TEXT,
  ADD COLUMN "parcelle" TEXT,
  ADD COLUMN "superficieAnnoncee" DECIMAL(15,2),
  ADD COLUMN "referenceFoncier" TEXT,
  ADD COLUMN "vendeurDeclare" TEXT,
  ADD COLUMN "dateVisitePrevue" TIMESTAMP(3),
  ADD COLUMN "heureVisite" TEXT,
  ADD COLUMN "lieuRdv" TEXT,
  ADD COLUMN "dateDebutRecherche" TIMESTAMP(3),
  ADD COLUMN "dateRemiseRapport" TIMESTAMP(3),
  ADD COLUMN "protocoleReference" TEXT,
  ADD COLUMN "protocoleEmisLe" TIMESTAMP(3);

CREATE UNIQUE INDEX "missions_verification_protocoleReference_key"
  ON "missions_verification"("protocoleReference");
