-- Texte du protocole modifié à la main dans le back-office (null : rédigé depuis la fiche à chaque génération).
ALTER TABLE "missions_verification" ADD COLUMN "protocoleTexte" JSONB;
ALTER TABLE "missions_verification" ADD COLUMN "protocoleTexteModifieLe" TIMESTAMP(3);
