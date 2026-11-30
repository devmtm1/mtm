-- Un groupe de terrains est soit un lotissement (public), soit un programme (groupe d'inscrits, interne).
-- Les groupes existants sont des lotissements : le site public ne change pas.
ALTER TABLE "programmes_lotissement" ADD COLUMN "type" TEXT NOT NULL DEFAULT 'lotissement';
CREATE INDEX "programmes_lotissement_type_idx" ON "programmes_lotissement"("type");
