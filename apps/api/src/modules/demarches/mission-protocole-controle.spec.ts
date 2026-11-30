import {
  controleProtocole,
  type MissionAControler,
} from './mission-protocole-controle';

const complete: MissionAControler = {
  localisation: null,
  commune: 'Mbour',
  referenceFoncier: 'TF 12345',
  vendeurDeclare: 'Société Exemple',
  dateVisitePrevue: new Date('2026-12-10'),
  contactSite: 'M. Ndiaye 771112233',
  montantDevis: 250000,
  nombrePaiements: 1,
  responsable: true,
  client: {
    dateNaissance: new Date('1990-05-02'),
    lieuNaissance: 'Dakar',
    nationalite: 'Sénégalaise',
    adresse: 'Pikine',
    telephone: '771234567',
    pieceNumero: '1234567890123',
    pieceExpireLe: new Date('2030-01-01'),
  },
};
const maintenant = new Date('2026-11-30');

describe('Contrôle avant de générer le protocole', () => {
  it('ne signale rien quand la mission est complète', () => {
    expect(controleProtocole(complete, maintenant)).toEqual([]);
  });

  it('liste ce qui manque, rangé par rubrique du protocole', () => {
    const manques = controleProtocole(
      {
        ...complete,
        commune: null,
        referenceFoncier: ' ',
        dateVisitePrevue: null,
        responsable: false,
        montantDevis: null,
        client: { ...complete.client, pieceNumero: null, adresse: null },
      },
      maintenant,
    );
    expect(manques.map((m) => `${m.rubrique}: ${m.libelle}`)).toEqual([
      'Client: Pièce d’identité (type et numéro)',
      'Client: Adresse',
      'Bien: Commune ou localisation du bien',
      'Bien: Référence foncière',
      'Organisation: Date de visite prévue',
      'Organisation: Intervenant MTM désigné',
      'Honoraires: Montant convenu de la prestation',
    ]);
  });

  it('accepte la localisation à la place de la commune', () => {
    const manques = controleProtocole(
      { ...complete, commune: null, localisation: 'Golf, Mbour' },
      maintenant,
    );
    expect(manques).toEqual([]);
  });

  it('demande une pièce valide quand celle de la fiche est expirée', () => {
    const manques = controleProtocole(
      {
        ...complete,
        client: { ...complete.client, pieceExpireLe: new Date('2026-01-01') },
      },
      maintenant,
    );
    expect(manques).toEqual([
      {
        rubrique: 'Client',
        libelle: 'Pièce d’identité expirée : en demander une valide',
      },
    ]);
  });

  it('prévient qu’aucun paiement n’est enregistré quand le prix est fixé', () => {
    const manques = controleProtocole(
      { ...complete, nombrePaiements: 0 },
      maintenant,
    );
    expect(manques).toHaveLength(1);
    expect(manques[0].libelle).toContain('Aucun paiement enregistré');
  });

  it('ne parle pas de paiement tant que le prix n’est pas fixé : le prix passe d’abord', () => {
    const manques = controleProtocole(
      { ...complete, montantDevis: 0, nombrePaiements: 0 },
      maintenant,
    );
    expect(manques.map((m) => m.libelle)).toEqual([
      'Montant convenu de la prestation',
    ]);
  });
});
