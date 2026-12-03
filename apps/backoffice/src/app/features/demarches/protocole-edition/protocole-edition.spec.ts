import { describe, expect, it } from 'vitest';
import { versApi } from './protocole-edition';

describe('modification du protocole dans le back-office', () => {
  it('découpe une liste en éléments, sans lignes vides', () => {
    expect(versApi({ type: 'puces', elements: [], cle: 1, lignesPuces: 'Visite du site\n\n  Photos  \n' })).toEqual({
      type: 'puces',
      elements: ['Visite du site', 'Photos'],
    });
  });

  it('renvoie les autres blocs à l’API sans l’identifiant d’affichage', () => {
    expect(versApi({ type: 'texte', texte: 'Clause', gras: true, cle: 2 })).toEqual({ type: 'texte', texte: 'Clause', gras: true });
    expect(
      versApi({ type: 'tableau', titre: 'Annexe', colonnes: [{ label: 'Pièce', width: 100 }], lignes: [['CNI']], cle: 3 }),
    ).toEqual({ type: 'tableau', titre: 'Annexe', colonnes: [{ label: 'Pièce', width: 100 }], lignes: [['CNI']] });
  });
});
