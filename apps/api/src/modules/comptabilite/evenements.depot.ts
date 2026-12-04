import type { PrismaTransaction } from '../../database/prisma.service';
import { cleEvenement, type SourceEvenement } from './comptabilisation.regles';

export interface EvenementADeposer {
  source: SourceEvenement;
  sourceId: string;
  /** validation | confirmation */
  type: string;
  date: Date;
  libelle: string;
  /** En francs (Decimal ou nombre), comme l'opération. */
  montant: { toString(): string } | number;
}

/**
 * Dépose un événement comptable, dans la transaction de l'opération elle-même : si l'opération est enregistrée,
 * l'événement l'est aussi, sinon ni l'un ni l'autre. Déposer deux fois le même événement ne fait rien.
 */
export async function deposerEvenement(
  tx: PrismaTransaction,
  e: EvenementADeposer,
): Promise<void> {
  const cle = cleEvenement(e.source, e.sourceId, e.type);
  await tx.evenementComptable.upsert({
    where: { cle },
    create: {
      source: e.source,
      sourceId: e.sourceId,
      type: e.type,
      cle,
      date: e.date,
      libelle: e.libelle.slice(0, 200),
      montant: String(e.montant),
    },
    update: {},
  });
}
