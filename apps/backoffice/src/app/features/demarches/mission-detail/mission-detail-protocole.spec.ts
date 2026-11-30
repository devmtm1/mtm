import { messageProtocoleIncomplet } from './mission-detail';

describe('Message avant la génération du protocole', () => {
  it('range ce qui manque par rubrique, une ligne par rubrique', () => {
    expect(
      messageProtocoleIncomplet([
        { rubrique: 'Client', libelle: 'Adresse' },
        { rubrique: 'Client', libelle: 'Téléphone' },
        { rubrique: 'Honoraires', libelle: 'Montant convenu de la prestation' },
      ]),
    ).toBe(
      [
        'Il manque, dans la fiche de la mission :',
        '• Client : Adresse ; Téléphone',
        '• Honoraires : Montant convenu de la prestation',
      ].join('\n'),
    );
  });
});
