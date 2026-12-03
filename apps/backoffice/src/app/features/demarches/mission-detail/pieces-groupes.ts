import type { DocumentMission } from '../../../core/models/mission.model';

/**
 * Une version du protocole : le PDF et le Word d'une même génération vont ensemble ; un protocole modifié hors du
 * back-office et redéposé est une version à lui seul.
 */
export interface VersionProtocole {
  cle: string;
  libelle: string;
  date: string;
  /** Le document de référence (celui qu'on publie au client) : le PDF, ou le fichier déposé. */
  principal: DocumentMission;
  /** La version Word modifiable de la même génération, s'il y en a une. */
  word: DocumentMission | null;
  depose: boolean;
}

export interface GroupesPieces {
  protocole: { enCours: VersionProtocole | null; precedentes: VersionProtocole[] };
  factures: { enCours: DocumentMission | null; precedentes: DocumentMission[] };
  photos: DocumentMission[];
  autres: DocumentMission[];
}

const plusRecent = (a: { createdAt: string }, b: { createdAt: string }) => b.createdAt.localeCompare(a.createdAt);

/**
 * Range les pièces d'une mission par nature, pour qu'elles ne se mélangent pas : le protocole (version en cours, puis
 * les précédentes), les factures (la dernière émise, puis les anciennes), les photos, et le reste.
 */
export function regrouperPieces(pieces: DocumentMission[]): GroupesPieces {
  const protocoles = pieces.filter((p) => p.type === 'protocole' || p.type === 'protocole_word');
  const factures = pieces.filter((p) => p.type === 'facture').sort(plusRecent);
  const photos = pieces.filter((p) => p.type === 'photo_visite' || p.resourceType === 'image').sort(plusRecent);
  const ranges = new Set([...protocoles, ...factures, ...photos]);
  const autres = pieces.filter((p) => !ranges.has(p)).sort(plusRecent);

  // Générations : PDF et Word regroupés par numéro de version.
  const generations = new Map<number, { pdf?: DocumentMission; word?: DocumentMission }>();
  const versions: VersionProtocole[] = [];
  for (const piece of protocoles) {
    if (piece.isGenerated) {
      const generation = generations.get(piece.version) ?? {};
      if (piece.type === 'protocole_word') generation.word = piece;
      else generation.pdf = piece;
      generations.set(piece.version, generation);
    } else {
      versions.push({
        cle: piece.id,
        libelle: 'Version déposée (modifiée hors du back-office)',
        date: piece.createdAt,
        principal: piece,
        word: null,
        depose: true,
      });
    }
  }
  for (const [numero, { pdf, word }] of generations) {
    const principal = pdf ?? word;
    if (!principal) continue;
    versions.push({
      cle: `v${numero}`,
      libelle: `Version n° ${numero}`,
      date: [pdf?.createdAt, word?.createdAt].filter((d): d is string => Boolean(d)).sort().at(-1) ?? principal.createdAt,
      principal,
      word: pdf ? (word ?? null) : null,
      depose: false,
    });
  }
  versions.sort((a, b) => b.date.localeCompare(a.date));

  return {
    protocole: { enCours: versions[0] ?? null, precedentes: versions.slice(1) },
    factures: { enCours: factures[0] ?? null, precedentes: factures.slice(1) },
    photos,
    autres,
  };
}

export type FiltrePieces = 'tous' | 'protocoles' | 'factures' | 'photos' | 'autres';
export type FormatPiece = 'word' | 'pdf' | 'image' | 'fichier';

/** Une ligne du tableau des pièces. */
export interface LignePiece {
  piece: DocumentMission;
  groupe: 'protocole' | 'facture' | 'photo' | 'autre';
  /** Le Word de la même génération (protocole). */
  word: DocumentMission | null;
  /** « v2 », « Déposée » ; vide hors protocole. */
  version: string | null;
  /** Version en cours du protocole, ou dernière facture émise. */
  enCours: boolean;
  reference: string | null;
  format: FormatPiece;
}

/** « MTM-PRO-VF-001/2026 », lu dans le titre de la pièce. */
export function referencePiece(titre: string | null): string | null {
  return titre?.match(/MTM-[A-Z]+-[A-Z]+-\d+\/\d{4}/)?.[0] ?? null;
}

function formatDe(piece: DocumentMission): FormatPiece {
  if (piece.type === 'protocole_word') return 'word';
  if (piece.type === 'photo_visite' || piece.resourceType === 'image') return 'image';
  if (piece.isGenerated && ['protocole', 'facture', 'rapport'].includes(piece.type)) return 'pdf';
  return 'fichier';
}

/**
 * Les lignes du tableau. « Tous » montre ce qui compte aujourd'hui (la version en cours du protocole, la dernière
 * facture) et cache les anciennes ; les filtres « Protocoles » et « Factures » montrent tout l'historique.
 */
export function lignesPieces(pieces: DocumentMission[], filtre: FiltrePieces, recherche = ''): LignePiece[] {
  const g = regrouperPieces(pieces);
  const versionsProtocole = [
    ...(g.protocole.enCours ? [{ v: g.protocole.enCours, enCours: true }] : []),
    ...g.protocole.precedentes.map((v) => ({ v, enCours: false })),
  ].map(
    ({ v, enCours }): LignePiece => ({
      piece: v.principal,
      groupe: 'protocole',
      word: v.word,
      version: v.depose ? 'Déposée' : v.libelle.replace('Version n° ', 'v'),
      enCours,
      reference: referencePiece(v.principal.title),
      format: v.depose ? formatDe(v.principal) : 'pdf',
    }),
  );
  const factures = [g.factures.enCours, ...g.factures.precedentes]
    .filter((p): p is DocumentMission => Boolean(p))
    .map(
      (piece, index): LignePiece => ({
        piece,
        groupe: 'facture',
        word: null,
        version: null,
        enCours: index === 0,
        reference: referencePiece(piece.title),
        format: formatDe(piece),
      }),
    );
  const simples = (liste: DocumentMission[], groupe: 'photo' | 'autre') =>
    liste.map(
      (piece): LignePiece => ({
        piece,
        groupe,
        word: null,
        version: null,
        enCours: false,
        reference: referencePiece(piece.title),
        format: formatDe(piece),
      }),
    );

  const parFiltre: Record<FiltrePieces, LignePiece[]> = {
    tous: [
      ...versionsProtocole.filter((l) => l.enCours),
      ...factures.filter((l) => l.enCours),
      ...simples(g.photos, 'photo'),
      ...simples(g.autres, 'autre'),
    ],
    protocoles: versionsProtocole,
    factures,
    photos: simples(g.photos, 'photo'),
    autres: simples(g.autres, 'autre'),
  };
  const terme = recherche.trim().toLowerCase();
  const lignes = parFiltre[filtre];
  return terme
    ? lignes.filter((l) => `${l.piece.title ?? ''} ${l.reference ?? ''} ${l.piece.type}`.toLowerCase().includes(terme))
    : lignes;
}

/** Les comptes des filtres et les indicateurs du haut de l'onglet. */
export function indicateursPieces(pieces: DocumentMission[]) {
  const g = regrouperPieces(pieces);
  const versions = (g.protocole.enCours ? 1 : 0) + g.protocole.precedentes.length;
  const publies = pieces.filter((p) => p.isPublic).length;
  // À publier : ce que le client attend et qui est encore interne (protocole en cours, dernière facture).
  const aPublier = [g.protocole.enCours?.principal, g.factures.enCours].filter(
    (p): p is DocumentMission => Boolean(p) && !p!.isPublic,
  ).length;
  return {
    total: pieces.length,
    publies,
    internes: pieces.length - publies,
    aPublier,
    comptes: {
      tous: lignesPieces(pieces, 'tous').length,
      protocoles: versions,
      factures: (g.factures.enCours ? 1 : 0) + g.factures.precedentes.length,
      photos: g.photos.length,
      autres: g.autres.length,
    } satisfies Record<FiltrePieces, number>,
  };
}
