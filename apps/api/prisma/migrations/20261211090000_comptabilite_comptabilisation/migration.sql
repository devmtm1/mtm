-- Comptabilité, étape 7 : le moteur de comptabilisation.
--
-- compta_evenements : chaque opération de l'ERP qui doit passer en comptabilité (opération financière validée,
-- mouvement de fonds confirmé) y dépose un événement, dans la même transaction qu'elle-même. Le moteur en fait une
-- pièce au brouillard. La clé unique interdit qu'une même opération soit comptabilisée deux fois ; un événement qui ne
-- peut pas devenir une pièce (compte manquant, mois clôturé) reste en erreur, avec son message, au lieu d'être perdu.
--
-- compta_regles : les règles de comptabilisation (journal, compte de contrepartie, tiers, section), réglées par la
-- comptabilité. Elles naissent vides : aucun numéro de compte n'est inventé.

-- CreateTable
CREATE TABLE "compta_evenements" (
    "id" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "cle" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "libelle" TEXT NOT NULL,
    "montant" DECIMAL(15,2) NOT NULL,
    "statut" TEXT NOT NULL DEFAULT 'a_traiter',
    "erreur" TEXT,
    "tentatives" INTEGER NOT NULL DEFAULT 0,
    "pieceId" TEXT,
    "traiteLe" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "compta_evenements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "compta_regles" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "journalId" TEXT,
    "compteNumero" TEXT,
    "tiersId" TEXT,
    "sectionId" TEXT,
    "modifieParId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "compta_regles_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "compta_evenements_cle_key" ON "compta_evenements"("cle");

-- CreateIndex
CREATE UNIQUE INDEX "compta_evenements_pieceId_key" ON "compta_evenements"("pieceId");

-- CreateIndex
CREATE INDEX "compta_evenements_statut_createdAt_idx" ON "compta_evenements"("statut", "createdAt");

-- CreateIndex
CREATE INDEX "compta_evenements_source_sourceId_idx" ON "compta_evenements"("source", "sourceId");

-- CreateIndex
CREATE UNIQUE INDEX "compta_regles_code_key" ON "compta_regles"("code");

-- AddForeignKey
ALTER TABLE "compta_evenements" ADD CONSTRAINT "compta_evenements_pieceId_fkey" FOREIGN KEY ("pieceId") REFERENCES "compta_pieces"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compta_regles" ADD CONSTRAINT "compta_regles_journalId_fkey" FOREIGN KEY ("journalId") REFERENCES "compta_journaux"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compta_regles" ADD CONSTRAINT "compta_regles_compteNumero_fkey" FOREIGN KEY ("compteNumero") REFERENCES "compta_comptes"("numero") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compta_regles" ADD CONSTRAINT "compta_regles_tiersId_fkey" FOREIGN KEY ("tiersId") REFERENCES "compta_tiers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compta_regles" ADD CONSTRAINT "compta_regles_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "compta_sections"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Un événement est à traiter, comptabilisé (avec sa pièce), en erreur, ou ignoré sur décision.
ALTER TABLE "compta_evenements" ADD CONSTRAINT "compta_evenements_statut_check"
  CHECK ("statut" IN ('a_traiter', 'comptabilise', 'erreur', 'ignore'));
ALTER TABLE "compta_evenements" ADD CONSTRAINT "compta_evenements_montant_check" CHECK ("montant" > 0);
