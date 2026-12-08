-- Étape 16 : clôture de l'exercice. Le résultat arrêté, la pièce des à-nouveaux et celle de l'affectation sur
-- l'exercice ; sur les pièces, les régularisations à extourner et le lien de l'extourne vers sa régularisation.

-- AlterTable
ALTER TABLE "compta_exercices" ADD COLUMN     "aNouveauxPieceId" TEXT,
ADD COLUMN     "affectationPieceId" TEXT,
ADD COLUMN     "resultat" DECIMAL(15,2);

-- AlterTable
ALTER TABLE "compta_pieces" ADD COLUMN     "aExtourner" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "extourneDeId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "compta_pieces_extourneDeId_key" ON "compta_pieces"("extourneDeId");

-- AddForeignKey
ALTER TABLE "compta_pieces" ADD CONSTRAINT "compta_pieces_extourneDeId_fkey" FOREIGN KEY ("extourneDeId") REFERENCES "compta_pieces"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

