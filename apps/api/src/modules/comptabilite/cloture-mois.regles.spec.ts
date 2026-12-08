import {
  attenduProprietaire,
  bilanControles,
  joursCaisseManquants,
  joursEnClair,
  refusFermeture,
  soldesAGarder,
  type Controle,
} from './cloture-mois.regles';

const controle = (
  code: Controle['code'],
  etat: Controle['etat'],
  resume: string = code,
): Controle => ({
  code,
  libelle: code,
  etat,
  resume,
  details: [],
  lien: null,
});

describe('Clôture du mois : règles', () => {
  it('ne ferme le mois que si aucun contrôle n’est rouge', () => {
    expect(
      bilanControles([controle('brouillard', 'ok'), controle('tva', 'info')])
        .peutFermer,
    ).toBe(true);
    const b = bilanControles([
      controle(
        'brouillard',
        'bloquant',
        'une pièce au brouillard en novembre 2026',
      ),
      controle('caisses', 'ok'),
      controle('tva', 'bloquant', 'TVA de novembre 2026 à liquider'),
    ]);
    expect(b.peutFermer).toBe(false);
    expect(b.bloquants.map((c) => c.code)).toEqual(['brouillard', 'tva']);
    expect(refusFermeture('Novembre 2026', b.bloquants)).toBe(
      'Novembre 2026 ne peut pas encore être clôturé : une pièce au brouillard en novembre 2026 ; TVA de novembre 2026 à liquider.',
    );
    expect(refusFermeture('Novembre 2026', [])).toBeNull();
  });

  it('compte les jours sans clôture de caisse, sauf le dimanche et avant le solde initial', () => {
    // Novembre 2026 : le 1er, le 8, le 15, le 22 et le 29 sont des dimanches.
    const faites = new Set(['2026-11-02', '2026-11-03', '2026-11-05']);
    const manquants = joursCaisseManquants({
      du: '2026-11-01',
      au: '2026-11-07',
      depuis: '2025-01-01',
      faites,
    });
    expect(manquants).toEqual(['2026-11-04', '2026-11-06', '2026-11-07']);
    expect(
      joursCaisseManquants({
        du: '2026-11-01',
        au: '2026-11-30',
        depuis: '2026-11-28',
        faites: new Set(),
      }),
    ).toEqual(['2026-11-28', '2026-11-30']);
    expect(joursEnClair(manquants, 'novembre')).toBe('les 4, 6 et 7 novembre');
    expect(joursEnClair(['2026-11-04'], 'novembre')).toBe('le 4 novembre');
  });

  it('calcule ce que la gestion doit au propriétaire comme les pièces le passent', () => {
    // Un loyer de 200 000 F à 10 % avec TVA à 18 % : 23 600 F retenus, 176 400 F dus (exemple du plan).
    expect(
      attenduProprietaire({
        encaissementsLocatifs: [{ montant: 20_000_000, taux: 10 }],
        tauxTva: 18,
        ventes: [],
        reverse: 0,
      }),
    ).toBe(17_640_000);
    // Après un reversement de 176 400 F : plus rien.
    expect(
      attenduProprietaire({
        encaissementsLocatifs: [{ montant: 20_000_000, taux: 10 }],
        tauxTva: 18,
        ventes: [],
        reverse: 17_640_000,
      }),
    ).toBe(0);
    // Une vente de 10 000 000 F avec 1 000 000 F de commission, payée à moitié : 4 500 000 F pour le propriétaire.
    expect(
      attenduProprietaire({
        encaissementsLocatifs: [],
        tauxTva: 18,
        ventes: [
          {
            commission: 100_000_000,
            prixVente: 1_000_000_000,
            encaisse: 500_000_000,
          },
        ],
        reverse: 0,
      }),
    ).toBe(450_000_000);
    // Sans taux de gestion, rien n'est retenu.
    expect(
      attenduProprietaire({
        encaissementsLocatifs: [{ montant: 5_000_000, taux: 0 }],
        tauxTva: 18,
        ventes: [],
        reverse: 0,
      }),
    ).toBe(5_000_000);
  });

  it('ne garde que les soldes qui ne sont pas nuls', () => {
    expect(
      soldesAGarder([
        { compteNumero: '5211', debit: 100, credit: 0 },
        { compteNumero: '6052', debit: 0, credit: 0 },
        { compteNumero: '4011', debit: 50, credit: 50 },
      ]).map((l) => l.compteNumero),
    ).toEqual(['5211', '4011']);
  });
});
