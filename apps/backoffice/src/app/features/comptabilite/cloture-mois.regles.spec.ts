import type { ControleCloture } from '../../core/services/api/comptabilite-api.service';
import { avancementCloture } from './cloture-mois.regles';

const c = (etat: ControleCloture['etat']): ControleCloture => ({
  code: 'brouillard',
  libelle: 'Rien au brouillard',
  etat,
  resume: '',
  details: [],
  lien: null,
});

describe('Clôture du mois : avancement', () => {
  it('compte les contrôles au vert', () => {
    expect(avancementCloture([c('ok'), c('bloquant'), c('bloquant')])).toEqual({
      verts: 1,
      total: 3,
      texte: '1 contrôle sur 3 au vert ; 2 à régler avant de clôturer.',
    });
    expect(avancementCloture([c('ok'), c('info')]).texte).toBe(
      'Tous les contrôles sont au vert : le mois peut être clôturé.',
    );
    expect(avancementCloture([]).texte).toBe('');
  });
});
