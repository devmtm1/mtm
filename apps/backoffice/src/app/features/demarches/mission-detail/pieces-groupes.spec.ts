import { describe, expect, it } from 'vitest';
import type { DocumentMission } from '../../../core/models/mission.model';
import { indicateursPieces, lignesPieces, referencePiece, regrouperPieces } from './pieces-groupes';

const piece = (surcharge: Partial<DocumentMission>): DocumentMission => ({
  id: Math.random().toString(36).slice(2),
  etapeId: null,
  resourceType: 'raw',
  type: 'autre',
  title: null,
  isGenerated: false,
  isPublic: false,
  version: 1,
  createdAt: '2026-12-01T10:00:00Z',
  createdBy: null,
  secureUrl: '',
  ...surcharge,
});

describe('pièces de la mission rangées par nature', () => {
  it('assemble PDF et Word d’une même génération et met la plus récente en cours', () => {
    const v1pdf = piece({ type: 'protocole', isGenerated: true, version: 1, createdAt: '2026-12-01T10:00:00Z' });
    const v1word = piece({ type: 'protocole_word', isGenerated: true, version: 1, createdAt: '2026-12-01T10:00:01Z' });
    const v2pdf = piece({ type: 'protocole', isGenerated: true, version: 2, createdAt: '2026-12-03T09:00:00Z' });
    const v2word = piece({ type: 'protocole_word', isGenerated: true, version: 2, createdAt: '2026-12-03T09:00:01Z' });
    const g = regrouperPieces([v1word, v2pdf, v1pdf, v2word]);
    expect(g.protocole.enCours?.libelle).toBe('Version n° 2');
    expect(g.protocole.enCours?.principal).toBe(v2pdf);
    expect(g.protocole.enCours?.word).toBe(v2word);
    expect(g.protocole.precedentes.map((v) => v.libelle)).toEqual(['Version n° 1']);
  });

  it('fait d’un protocole redéposé une version à part entière', () => {
    const genere = piece({ type: 'protocole', isGenerated: true, version: 1, createdAt: '2026-12-01T10:00:00Z' });
    const depose = piece({ type: 'protocole', isGenerated: false, createdAt: '2026-12-02T10:00:00Z' });
    const g = regrouperPieces([genere, depose]);
    expect(g.protocole.enCours?.principal).toBe(depose);
    expect(g.protocole.enCours?.depose).toBe(true);
  });

  it('range factures (la dernière d’abord), photos et autres pièces à part', () => {
    const ancienne = piece({ type: 'facture', createdAt: '2026-10-12T10:00:00Z' });
    const recente = piece({ type: 'facture', createdAt: '2026-12-02T10:00:00Z' });
    const photo = piece({ type: 'photo_visite', resourceType: 'image' });
    const cni = piece({ type: 'piece_fournie' });
    const g = regrouperPieces([ancienne, photo, recente, cni]);
    expect(g.factures.enCours).toBe(recente);
    expect(g.factures.precedentes).toEqual([ancienne]);
    expect(g.photos).toEqual([photo]);
    expect(g.autres).toEqual([cni]);
    expect(g.protocole.enCours).toBeNull();
  });
});

describe('tableau des pièces', () => {
  const v1 = piece({ type: 'protocole', isGenerated: true, version: 1, title: 'Protocole MTM-PRO-VF-001/2026 — document n° 1', createdAt: '2026-12-01T10:00:00Z' });
  const v2 = piece({ type: 'protocole', isGenerated: true, version: 2, title: 'Protocole MTM-PRO-VF-001/2026 — document n° 2', createdAt: '2026-12-03T09:00:00Z', isPublic: true });
  const v2word = piece({ type: 'protocole_word', isGenerated: true, version: 2, createdAt: '2026-12-03T09:00:01Z' });
  const f1 = piece({ type: 'facture', isGenerated: true, title: 'Facture MTM-FAC-VF-001/2026', createdAt: '2026-12-02T10:00:00Z' });
  const photo = piece({ type: 'photo_visite', resourceType: 'image', title: 'Terrain' });

  it('« Tous » ne montre que la version en cours et la dernière facture', () => {
    const lignes = lignesPieces([v1, v2, v2word, f1, photo], 'tous');
    expect(lignes.map((l) => l.piece)).toEqual([v2, f1, photo]);
    expect(lignes[0]).toMatchObject({ version: 'v2', enCours: true, word: v2word, format: 'pdf', reference: 'MTM-PRO-VF-001/2026' });
  });

  it('« Protocoles » montre tout l’historique, et la recherche filtre', () => {
    expect(lignesPieces([v1, v2, v2word], 'protocoles').map((l) => l.version)).toEqual(['v2', 'v1']);
    expect(lignesPieces([v1, v2, v2word, f1, photo], 'tous', 'fac').map((l) => l.piece)).toEqual([f1]);
  });

  it('compte les pièces publiées, internes et à publier', () => {
    const ind = indicateursPieces([v1, v2, v2word, f1, photo]);
    expect(ind).toMatchObject({ total: 5, publies: 1, internes: 4, aPublier: 1 });
    expect(ind.comptes).toEqual({ tous: 3, protocoles: 2, factures: 1, photos: 1, autres: 0 });
  });

  it('lit la référence dans le titre', () => {
    expect(referencePiece('Facture MTM-FAC-VF-001/2026')).toBe('MTM-FAC-VF-001/2026');
    expect(referencePiece('Photo de visite')).toBeNull();
  });
});
