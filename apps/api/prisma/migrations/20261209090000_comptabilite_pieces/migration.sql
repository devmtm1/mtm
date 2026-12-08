-- Comptabilité, étape 5 : saisie et validation des pièces.
--
-- Une pièce naît au brouillard, où elle se corrige ; validée, elle reçoit son numéro (sans trou, par journal et par
-- exercice) et ne se modifie plus. La base elle-même y veille, quel que soit le programme qui lui parle :
--   * une pièce validée ne se modifie ni ne se supprime (seul l'ajout d'un justificatif qui manquait est permis) ;
--   * ses lignes non plus ;
--   * une pièce ne passe validée que si elle est équilibrée, avec au moins deux lignes, et porte son numéro.
-- Une erreur se corrige par une contre-passation : une nouvelle pièce, débit et crédit inversés.
-- Les modèles de saisie gardent les lignes des pièces qui reviennent.

-- CreateTable
CREATE TABLE "compta_pieces" (
    "id" TEXT NOT NULL,
    "journalId" TEXT NOT NULL,
    "exerciceId" TEXT NOT NULL,
    "periodeId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "numero" INTEGER,
    "statut" TEXT NOT NULL DEFAULT 'brouillard',
    "libelle" TEXT NOT NULL,
    "reference" TEXT,
    "totalDebit" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "totalCredit" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "justificatifKey" TEXT,
    "justificatifType" TEXT,
    "justificatifNom" TEXT,
    "contrePasseDeId" TEXT,
    "motifContrePassation" TEXT,
    "origine" TEXT NOT NULL DEFAULT 'saisie',
    "createdById" TEXT,
    "valideeLe" TIMESTAMP(3),
    "valideeParId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "compta_pieces_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "compta_lignes" (
    "id" TEXT NOT NULL,
    "pieceId" TEXT NOT NULL,
    "ordre" INTEGER NOT NULL,
    "compteNumero" TEXT NOT NULL,
    "tiersId" TEXT,
    "sectionId" TEXT,
    "libelle" TEXT NOT NULL,
    "debit" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "credit" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "echeance" DATE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "compta_lignes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "compta_modeles_saisie" (
    "id" TEXT NOT NULL,
    "intitule" TEXT NOT NULL,
    "journalId" TEXT,
    "libelle" TEXT,
    "lignes" JSONB NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "compta_modeles_saisie_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "compta_pieces_contrePasseDeId_key" ON "compta_pieces"("contrePasseDeId");

-- CreateIndex
CREATE INDEX "compta_pieces_statut_date_idx" ON "compta_pieces"("statut", "date");

-- CreateIndex
CREATE INDEX "compta_pieces_exerciceId_date_idx" ON "compta_pieces"("exerciceId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "compta_pieces_journalId_exerciceId_numero_key" ON "compta_pieces"("journalId", "exerciceId", "numero");

-- CreateIndex
CREATE INDEX "compta_lignes_compteNumero_idx" ON "compta_lignes"("compteNumero");

-- CreateIndex
CREATE INDEX "compta_lignes_tiersId_idx" ON "compta_lignes"("tiersId");

-- CreateIndex
CREATE INDEX "compta_lignes_sectionId_idx" ON "compta_lignes"("sectionId");

-- CreateIndex
CREATE UNIQUE INDEX "compta_lignes_pieceId_ordre_key" ON "compta_lignes"("pieceId", "ordre");

-- CreateIndex
CREATE UNIQUE INDEX "compta_modeles_saisie_intitule_key" ON "compta_modeles_saisie"("intitule");

-- AddForeignKey
ALTER TABLE "compta_pieces" ADD CONSTRAINT "compta_pieces_journalId_fkey" FOREIGN KEY ("journalId") REFERENCES "compta_journaux"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compta_pieces" ADD CONSTRAINT "compta_pieces_exerciceId_fkey" FOREIGN KEY ("exerciceId") REFERENCES "compta_exercices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compta_pieces" ADD CONSTRAINT "compta_pieces_periodeId_fkey" FOREIGN KEY ("periodeId") REFERENCES "compta_periodes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compta_pieces" ADD CONSTRAINT "compta_pieces_contrePasseDeId_fkey" FOREIGN KEY ("contrePasseDeId") REFERENCES "compta_pieces"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compta_lignes" ADD CONSTRAINT "compta_lignes_pieceId_fkey" FOREIGN KEY ("pieceId") REFERENCES "compta_pieces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compta_lignes" ADD CONSTRAINT "compta_lignes_compteNumero_fkey" FOREIGN KEY ("compteNumero") REFERENCES "compta_comptes"("numero") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compta_lignes" ADD CONSTRAINT "compta_lignes_tiersId_fkey" FOREIGN KEY ("tiersId") REFERENCES "compta_tiers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compta_lignes" ADD CONSTRAINT "compta_lignes_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "compta_sections"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compta_modeles_saisie" ADD CONSTRAINT "compta_modeles_saisie_journalId_fkey" FOREIGN KEY ("journalId") REFERENCES "compta_journaux"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Un montant n'est jamais négatif, et une ligne va au débit ou au crédit, pas aux deux.
ALTER TABLE "compta_lignes" ADD CONSTRAINT "compta_lignes_montants_check"
  CHECK ("debit" >= 0 AND "credit" >= 0 AND NOT ("debit" > 0 AND "credit" > 0));

-- Une pièce est au brouillard ou validée ; validée, et seulement alors, elle a son numéro.
ALTER TABLE "compta_pieces" ADD CONSTRAINT "compta_pieces_statut_check"
  CHECK ("statut" IN ('brouillard', 'validee') AND (("statut" = 'validee') = ("numero" IS NOT NULL)));

CREATE FUNCTION compta_piece_protegee() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  total_debit  NUMERIC;
  total_credit NUMERIC;
  nombre       INTEGER;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD."statut" = 'validee' THEN
      RAISE EXCEPTION 'Une pièce validée ne se supprime pas : contre-passez-la.';
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW."statut" = 'validee' THEN
      RAISE EXCEPTION 'Une pièce naît au brouillard : elle se valide ensuite.';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD."statut" = 'validee' THEN
    -- Seul l'ajout d'un justificatif qui manquait est permis ; tout le reste est figé.
    IF OLD."justificatifKey" IS NULL
       AND (to_jsonb(NEW) - 'justificatifKey' - 'justificatifType' - 'justificatifNom' - 'updatedAt')
         = (to_jsonb(OLD) - 'justificatifKey' - 'justificatifType' - 'justificatifNom' - 'updatedAt') THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Une pièce validée ne se modifie pas : contre-passez-la.';
  END IF;

  IF NEW."statut" = 'validee' THEN
    SELECT COALESCE(SUM("debit"), 0), COALESCE(SUM("credit"), 0), COUNT(*)
      INTO total_debit, total_credit, nombre
      FROM "compta_lignes" WHERE "pieceId" = NEW."id";
    IF nombre < 2 OR total_debit = 0 OR total_debit <> total_credit THEN
      RAISE EXCEPTION 'Une pièce déséquilibrée ne se valide pas.';
    END IF;
    IF NEW."totalDebit" <> total_debit OR NEW."totalCredit" <> total_credit THEN
      RAISE EXCEPTION 'Les totaux de la pièce ne correspondent pas à ses lignes.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER compta_pieces_protegees
  BEFORE INSERT OR UPDATE OR DELETE ON "compta_pieces"
  FOR EACH ROW EXECUTE FUNCTION compta_piece_protegee();

CREATE FUNCTION compta_ligne_protegee() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    IF EXISTS (SELECT 1 FROM "compta_pieces" WHERE "id" = OLD."pieceId" AND "statut" = 'validee') THEN
      RAISE EXCEPTION 'Une écriture validée ne se modifie ni ne se supprime : contre-passez la pièce.';
    END IF;
  END IF;
  IF TG_OP <> 'DELETE' THEN
    IF EXISTS (SELECT 1 FROM "compta_pieces" WHERE "id" = NEW."pieceId" AND "statut" = 'validee') THEN
      RAISE EXCEPTION 'Une écriture validée ne se modifie ni ne se supprime : contre-passez la pièce.';
    END IF;
    RETURN NEW;
  END IF;
  RETURN OLD;
END;
$$;

CREATE TRIGGER compta_lignes_protegees
  BEFORE INSERT OR UPDATE OR DELETE ON "compta_lignes"
  FOR EACH ROW EXECUTE FUNCTION compta_ligne_protegee();
