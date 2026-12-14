import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

/**
 * Harmonise l'écriture des régions et des communes des terrains et des
 * lotissements.
 *
 * Les zones sont saisies librement au back-office : « Ndayane », « NDAYANE »,
 * « Ndayane  » ou « Thies » / « Thiès » finissent par apparaître comme des
 * zones distinctes dans les filtres du site public. Ce script regroupe les
 * écritures qui ne diffèrent que par la casse, les accents ou les espaces, et
 * propose pour chaque groupe l'écriture la plus utilisée (de préférence pas
 * tout en majuscules, et avec ses accents).
 *
 * Il est en lecture seule par défaut : il se contente de lister les groupes et
 * ce qu'il changerait. Les modifications n'ont lieu qu'avec APPLIQUER=true, et
 * chacune est tracée dans le journal d'audit (section 17 CDC).
 *
 * Usage :
 *   ts-node scripts/normaliser-zones.ts                   # rapport seul
 *   APPLIQUER=true ts-node scripts/normaliser-zones.ts    # corrections tracées
 */

const prisma = new PrismaClient();

type Champ = 'region' | 'commune';

interface Ligne {
  id: string;
  region: string | null;
  commune: string | null;
}

/** La clé de regroupement : sans casse, sans accents, espaces réduits. */
export function cleZone(valeur: string): string {
  return valeur
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function propre(valeur: string): string {
  return valeur.replace(/\s+/g, ' ').trim();
}

/** L'écriture retenue pour un groupe : la plus fréquente, en évitant les majuscules pleines, avec accents si possible. */
export function ecritureRetenue(occurrences: Map<string, number>): string {
  const candidates = [...occurrences.entries()].map(([valeur, nombre]) => ({
    valeur: propre(valeur),
    nombre,
  }));
  const score = (valeur: string): number =>
    (valeur === valeur.toUpperCase() && /[a-zà-ÿ]/i.test(valeur) ? 0 : 2) +
    (valeur.normalize('NFD') !== valeur.normalize('NFD').replace(/[̀-ͯ]/g, '')
      ? 1
      : 0);
  candidates.sort(
    (a, b) =>
      score(b.valeur) - score(a.valeur) ||
      b.nombre - a.nombre ||
      a.valeur.localeCompare(b.valeur, 'fr'),
  );
  return candidates[0].valeur;
}

function corrections(lignes: Ligne[], champ: Champ): Map<string, string> {
  const groupes = new Map<string, Map<string, number>>();
  for (const ligne of lignes) {
    const valeur = ligne[champ];
    if (!valeur?.trim()) continue;
    const cle = cleZone(valeur);
    const groupe = groupes.get(cle) ?? new Map<string, number>();
    groupe.set(valeur, (groupe.get(valeur) ?? 0) + 1);
    groupes.set(cle, groupe);
  }
  // Valeur d'origine → écriture retenue, seulement quand elles diffèrent.
  const remplacements = new Map<string, string>();
  for (const groupe of groupes.values()) {
    const retenue = ecritureRetenue(groupe);
    for (const valeur of groupe.keys()) {
      if (valeur !== retenue) remplacements.set(valeur, retenue);
    }
  }
  return remplacements;
}

async function main(): Promise<void> {
  const appliquer = process.env.APPLIQUER === 'true';
  const terrains: Ligne[] = await prisma.terrain.findMany({
    select: { id: true, region: true, commune: true },
  });
  const programmes: Ligne[] = await prisma.programmeLotissement.findMany({
    select: { id: true, region: true, commune: true },
  });
  const toutes = [...terrains, ...programmes];

  let total = 0;
  for (const champ of ['region', 'commune'] as const) {
    const remplacements = corrections(toutes, champ);
    if (remplacements.size === 0) {
      console.log(`✓ ${champ} : aucune écriture en double.`);
      continue;
    }
    console.log(`\n${champ} : ${remplacements.size} écriture(s) à harmoniser`);
    for (const [avant, apres] of remplacements) {
      const nbTerrains = terrains.filter(
        (ligne) => ligne[champ] === avant,
      ).length;
      const nbProgrammes = programmes.filter(
        (ligne) => ligne[champ] === avant,
      ).length;
      console.log(
        `   « ${avant} » → « ${apres} » (${nbTerrains} terrain(s), ${nbProgrammes} lotissement(s))`,
      );
      if (!appliquer) continue;

      for (const [modele, lignes] of [
        ['Terrain', terrains],
        ['ProgrammeLotissement', programmes],
      ] as const) {
        for (const ligne of lignes.filter((l) => l[champ] === avant)) {
          await prisma.$transaction(async (tx) => {
            await tx.auditLog.create({
              data: {
                action: 'zone.normalize',
                entityType: modele,
                entityId: ligne.id,
                oldValue: { [champ]: avant },
                newValue: { [champ]: apres },
                justification:
                  'Harmonisation des zones — écritures en double dans les filtres du site public',
              },
            });
            if (modele === 'Terrain') {
              await tx.terrain.update({
                where: { id: ligne.id },
                data: { [champ]: apres },
              });
            } else {
              await tx.programmeLotissement.update({
                where: { id: ligne.id },
                data: { [champ]: apres },
              });
            }
          });
          total += 1;
        }
      }
    }
  }

  if (appliquer) console.log(`\n${total} fiche(s) corrigée(s) et tracée(s).`);
  else
    console.log(
      '\nRapport seul : relancez avec APPLIQUER=true pour appliquer ces corrections.',
    );
}

if (require.main === module) {
  main()
    .catch((error: unknown) => {
      console.error(error);
      process.exitCode = 1;
    })
    .finally(() => void prisma.$disconnect());
}
