import type { PrismaTransaction } from '../../database/prisma.service';
import {
  cleEvenement,
  derniereVersion,
  typesNouvelleVersion,
  type SourceEvenement,
} from './comptabilisation.regles';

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

async function typesDeposes(
  tx: PrismaTransaction,
  source: SourceEvenement,
  sourceId: string,
) {
  // `?? []` : les doublures de Prisma des tests unitaires ne renvoient rien.
  return (
    (await tx.evenementComptable.findMany({
      where: { source, sourceId },
      select: { type: true, montant: true },
      orderBy: { createdAt: 'asc' },
    })) ?? []
  );
}

/**
 * Une nouvelle version d'une opération qui peut se corriger ou se revalider : l'annulation de la version précédente
 * (si elle n'est pas déjà annulée), puis la nouvelle. Avec `siMontantChange`, rien n'est déposé quand la dernière
 * version porte déjà ce montant (une facture régénérée au même prix).
 */
export async function deposerVersion(
  tx: PrismaTransaction,
  e: Omit<EvenementADeposer, 'type'>,
  base: string,
  options: { siMontantChange?: boolean } = {},
): Promise<void> {
  const deposes = await typesDeposes(tx, e.source, e.sourceId);
  const types = deposes.map((d) => d.type);
  if (options.siMontantChange) {
    const n = derniereVersion(types, base);
    const derniere = deposes.find(
      (d) => d.type === (n <= 1 ? base : `${base}-${n}`),
    );
    if (
      derniere &&
      !types.includes(`annulation-${n}`) &&
      Number(derniere.montant) === Number(String(e.montant))
    )
      return;
  }
  for (const type of typesNouvelleVersion(types, base)) {
    await deposerEvenement(tx, { ...e, type });
  }
}

/** L'annulation de la dernière version (rejet, suppression), si elle n'est pas déjà annulée. */
export async function deposerAnnulation(
  tx: PrismaTransaction,
  e: Omit<EvenementADeposer, 'type'>,
  base: string,
): Promise<void> {
  const types = (await typesDeposes(tx, e.source, e.sourceId)).map(
    (d) => d.type,
  );
  const n = derniereVersion(types, base);
  if (n === 0 || types.includes(`annulation-${n}`)) return;
  await deposerEvenement(tx, { ...e, type: `annulation-${n}` });
}
