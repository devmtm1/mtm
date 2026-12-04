import {
  candidatsPointage,
  etatRapprochement,
  finDeMois,
  lignesComptabilisationReleve,
  memeReference,
  pointageAutomatique,
} from './rapprochement.regles';

const releve = (
  id: string,
  date: string,
  montant: number,
  reference: string | null = null,
) => ({ id, date, montant, reference });

describe('rapprochement bancaire — pointage', () => {
  it('rapproche une ligne du relevé et l’écriture de même montant à quelques jours', () => {
    const ecritures = [
      releve('e1', '2026-11-03', 50_000_00),
      releve('e2', '2026-11-20', 50_000_00),
      releve('e3', '2026-11-04', -50_000_00),
    ];
    expect(
      candidatsPointage(releve('r', '2026-11-05', 50_000_00), ecritures).map(
        (e) => e.id,
      ),
    ).toEqual(['e1']);
  });

  it('préfère la même référence, et ne pointe pas automatiquement ce qui est ambigu', () => {
    const ecritures = [
      releve('chq1', '2026-11-03', -20_000_00, 'CHQ 0012'),
      releve('chq2', '2026-11-04', -20_000_00, 'CHQ 0013'),
    ];
    const lignes = [
      releve('r1', '2026-11-06', -20_000_00, 'Paiement chq. 0013'),
      releve('r2', '2026-11-06', -20_000_00, null),
    ];
    // r1 désigne chq2 par sa référence ; r2 pourrait être l'un ou l'autre, et chq2 est demandé deux fois.
    expect(pointageAutomatique(lignes, ecritures)).toEqual([]);
    expect(pointageAutomatique([lignes[0]], ecritures)).toEqual([
      { releveLigneId: 'r1', ligneId: 'chq2' },
    ]);
  });

  it('compare les références sans espaces ni ponctuation', () => {
    expect(memeReference('VIR-2026/118', 'vir 2026 118')).toBe(true);
    expect(memeReference('12', '12')).toBe(false);
  });
});

describe('rapprochement bancaire — état', () => {
  it('le relevé égale le solde comptable, moins ce que la banque n’a pas passé, plus ce qui manque en comptabilité', () => {
    // Comptabilité : 1 000 000 au débit. Un chèque émis de 150 000 n'est pas encore débité par la banque ; un dépôt de
    // 80 000 non plus. La banque a prélevé 2 500 de frais, pas encore comptabilisés.
    const e = etatRapprochement({
      soldeComptable: 1_000_000,
      enAttente: [-150_000, 80_000],
      nonComptabilise: [-2_500],
      soldeReleve: 1_067_500,
    });
    expect(e.soldeReleveAttendu).toBe(1_000_000 + 150_000 - 80_000 - 2_500);
    expect(e.ecart).toBe(0);
  });

  it('n’a pas d’écart tant que le solde du relevé n’est pas saisi', () => {
    expect(
      etatRapprochement({
        soldeComptable: 0,
        enAttente: [],
        nonComptabilise: [],
      }).ecart,
    ).toBeNull();
  });
});

describe('rapprochement bancaire — comptabiliser une ligne du relevé', () => {
  it('des frais (sortie) : la charge au débit, la banque au crédit', () => {
    expect(
      lignesComptabilisationReleve({
        montant: -2_500_00,
        banque: '5211',
        contrepartie: '6311',
        libelle: 'Frais de tenue de compte',
      }).map((l) => [l.compte, l.debit, l.credit]),
    ).toEqual([
      ['6311', 2_500_00, 0],
      ['5211', 0, 2_500_00],
    ]);
  });

  it('des intérêts reçus (entrée) : la banque au débit', () => {
    expect(
      lignesComptabilisationReleve({
        montant: 1_000_00,
        banque: '5211',
        contrepartie: '7712',
        libelle: 'Intérêts',
      }).map((l) => [l.compte, l.debit, l.credit]),
    ).toEqual([
      ['7712', 0, 1_000_00],
      ['5211', 1_000_00, 0],
    ]);
  });

  it('connaît le dernier jour du mois', () => {
    expect(finDeMois('2026-11')).toBe('2026-11-30');
    expect(finDeMois('2028-02')).toBe('2028-02-29');
  });
});
