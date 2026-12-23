-- Frais avancés pour un propriétaire : son accord, exigé au-delà d'un seuil (100 000 F par défaut) pour valider.

-- AlterTable
ALTER TABLE "operations_financieres" ADD COLUMN "accordProprietaire" TEXT;
