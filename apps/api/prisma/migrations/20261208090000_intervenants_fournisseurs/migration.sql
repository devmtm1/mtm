-- Comptabilité générale (étape 4, suite) : chaque prestataire de chantier est rattaché à une fiche fournisseur, et donc
-- à son compte tiers FRS. Un même prestataire sur plusieurs chantiers garde une seule fiche (reconnu par son NINEA ou son
-- téléphone). Les prestataires existants se rattachent depuis l'écran Tiers (« Créer les comptes manquants »).
-- AlterTable
ALTER TABLE "intervenants_chantier" ADD COLUMN     "fournisseurId" TEXT;

-- CreateIndex
CREATE INDEX "intervenants_chantier_fournisseurId_idx" ON "intervenants_chantier"("fournisseurId");

-- CreateIndex
CREATE INDEX "fournisseurs_ninea_idx" ON "fournisseurs"("ninea");

-- AddForeignKey
ALTER TABLE "intervenants_chantier" ADD CONSTRAINT "intervenants_chantier_fournisseurId_fkey" FOREIGN KEY ("fournisseurId") REFERENCES "fournisseurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
