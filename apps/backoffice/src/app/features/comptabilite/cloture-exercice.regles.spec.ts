import { affectationProposee, bilanAffectation, resultatEnClair } from './cloture-exercice.regles';
import { avancementCloture } from './cloture-mois.regles';

describe('Clôture de l’exercice', () => {
  it('dit le résultat en clair', () => {
    expect(resultatEnClair(500000)).toBe('Bénéfice de 500 000 F');
    expect(resultatEnClair(-30000.5)).toBe('Perte de 30 000,50 F');
    expect(resultatEnClair(0)).toBe('Résultat nul');
  });

  it('propose tout le résultat en report à nouveau, puis suit ce qui reste à répartir', () => {
    expect(affectationProposee(500000)).toEqual([
      { compteNumero: '121', tiersCode: '', montant: '500 000' },
    ]);
    expect(affectationProposee(-30000)[0].compteNumero).toBe('129');
    expect(affectationProposee(0)).toEqual([]);
    expect(
      bilanAffectation(500000, [
        { compteNumero: '111', tiersCode: '', montant: '50 000' },
        { compteNumero: '121', tiersCode: '', montant: '400000' },
      ]),
    ).toEqual({ reparti: 45000000, reste: 5000000, illisible: false });
    expect(
      bilanAffectation(500000, [{ compteNumero: '121', tiersCode: '', montant: 'abc' }]).illisible,
    ).toBe(true);
  });

  it('parle de l’exercice quand tout est au vert', () => {
    expect(avancementCloture([{ etat: 'ok' }], 'l’exercice').texte).toBe(
      'Tous les contrôles sont au vert : l’exercice peut être clôturé.',
    );
  });
});
