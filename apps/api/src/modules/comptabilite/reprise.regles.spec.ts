import type { CompteDeLigne, ReferenceDeLigne } from './pieces.regles';
import {
  bornesMois,
  colonnesBalance,
  erreurBalance,
  erreurDateBascule,
  etatMois,
  lireBalance,
  moisDeReprise,
  type ReferentielBalance,
} from './reprise.regles';

const compte = (
  numero: string,
  autres: Partial<CompteDeLigne> = {},
): [string, CompteDeLigne] => [
  numero,
  {
    numero,
    classe: Number(numero[0]),
    aDesSousComptes: false,
    statut: 'actif',
    collectif: false,
    analytiqueObligatoire: false,
    ...autres,
  },
];
const actif = (code: string): [string, ReferenceDeLigne] => [
  code,
  { code, statut: 'actif' },
];

const ref: ReferentielBalance = {
  comptes: new Map([
    compte('101'),
    compte('4111', { collectif: true }),
    compte('5211'),
    compte('571'),
    compte('52', { aDesSousComptes: true }),
  ]),
  tiers: new Map([actif('CLI00001'), actif('CLI00002')]),
  tiersParNom: new Map([
    ['awa diop', ['CLI00001']],
    ['moussa fall', ['CLI00002']],
  ]),
  sections: new Map(),
};

describe('reprise — lecture de la balance', () => {
  it('reconnaît les en-têtes Sage', () => {
    expect(
      colonnesBalance([
        'N° compte',
        'Intitulé',
        'Débit',
        'Crédit',
        'Solde débiteur',
        'Solde créditeur',
      ]),
    ).toEqual({
      compte: 0,
      tiers: null,
      section: null,
      debit: 4,
      credit: 5,
      solde: null,
    });
    expect(colonnesBalance(['Compte', 'Tiers', 'Solde'])).toMatchObject({
      compte: 0,
      tiers: 1,
      solde: 2,
    });
    expect(colonnesBalance(['Compte', 'Intitulé'])).toBeNull();
  });

  it('lit une balance équilibrée, regroupe et ignore les totaux', () => {
    const b = lireBalance(
      [
        ['Compte', 'Tiers', 'Débit', 'Crédit'],
        ['5211', '', '1 500 000', ''],
        ['571', '', '250 000', ''],
        ['4111', 'CLI00001', '100 000', ''],
        ['4111', 'Moussa Fall', '50 000', ''],
        ['4111', 'CLI00001', '', '20 000'],
        ['Total classe 4', '', '130 000', ''],
        ['', '', '', ''],
        ['101', '', '', '1 880 000'],
      ],
      ref,
    );
    expect(b.rejets).toEqual([]);
    expect(b.lignesLues).toBe(6);
    expect(b.lignes).toEqual([
      {
        compteNumero: '101',
        tiersCode: null,
        sectionCode: null,
        debit: 0,
        credit: 188_000_000,
      },
      {
        compteNumero: '4111',
        tiersCode: 'CLI00001',
        sectionCode: null,
        debit: 8_000_000,
        credit: 0,
      },
      {
        compteNumero: '4111',
        tiersCode: 'CLI00002',
        sectionCode: null,
        debit: 5_000_000,
        credit: 0,
      },
      {
        compteNumero: '5211',
        tiersCode: null,
        sectionCode: null,
        debit: 150_000_000,
        credit: 0,
      },
      {
        compteNumero: '571',
        tiersCode: null,
        sectionCode: null,
        debit: 25_000_000,
        credit: 0,
      },
    ]);
    expect(b.totaux.ecart).toBe(0);
    expect(erreurBalance(b)).toBeNull();
  });

  it('refuse une balance déséquilibrée', () => {
    const b = lireBalance(
      [
        ['Compte', 'Solde'],
        ['5211', '1 000 000'],
        ['101', '-900 000'],
      ],
      ref,
    );
    expect(b.rejets).toEqual([]);
    expect(b.totaux.ecart).toBe(10_000_000);
    expect(erreurBalance(b)).toMatch(/n’est pas équilibrée.*écart de 100/);
  });

  it('refuse les lignes fautives, avec leur raison', () => {
    const b = lireBalance(
      [
        ['Compte', 'Tiers', 'Débit', 'Crédit'],
        ['4111', '', '100', ''],
        ['52', '', '100', ''],
        ['999', '', '100', ''],
        ['4111', 'Inconnu', '100', ''],
        ['abc', '', '100', ''],
        ['101', '', '', '500'],
      ],
      ref,
    );
    expect(b.rejets.map((r) => r.ligne)).toEqual([2, 3, 4, 5, 6]);
    expect(b.rejets[0].raison).toMatch(/tiers/);
    expect(b.rejets[1].raison).toMatch(/regroupe des sous-comptes/);
    expect(b.rejets[2].raison).toMatch(/n’existe pas/);
    expect(b.rejets[3].raison).toMatch(/plan tiers/);
    expect(erreurBalance(b)).toMatch(/5 ligne\(s\) refusée\(s\)/);
  });

  it('lit les numéros Sage à longueur fixe', () => {
    const b = lireBalance(
      [
        ['Compte', 'Débit', 'Crédit'],
        ['52110000', '100', ''],
        ['57100000', '100', ''],
        ['10100000', '', '200'],
      ],
      ref,
    );
    expect(b.rejets).toEqual([]);
    expect(b.lignes.map((l) => l.compteNumero)).toEqual(['101', '5211', '571']);
  });

  it('écarte un solde nul', () => {
    const b = lireBalance(
      [
        ['Compte', 'Débit', 'Crédit'],
        ['5211', '100', '100'],
      ],
      ref,
    );
    expect(b.lignes).toEqual([]);
    expect(erreurBalance(b)).toMatch(/aucun solde/);
  });
});

describe('reprise — mois', () => {
  it('exige le premier jour d’un mois', () => {
    expect(erreurDateBascule('2026-10-01')).toBeNull();
    expect(erreurDateBascule('2026-10-15')).not.toBeNull();
  });

  it('découpe les mois jusqu’à aujourd’hui', () => {
    expect(
      moisDeReprise(
        new Date('2026-11-01T00:00:00Z'),
        new Date('2027-02-10T00:00:00Z'),
      ),
    ).toEqual(['2026-11', '2026-12', '2027-01', '2027-02']);
    expect(bornesMois('2026-12')).toEqual({
      debut: new Date('2026-12-01T00:00:00Z'),
      fin: new Date('2027-01-01T00:00:00Z'),
    });
  });

  it('donne l’état d’un mois', () => {
    const zero = { manquants: 0, aTraiter: 0, erreurs: 0, brouillard: 0 };
    expect(etatMois(zero)).toBe('complet');
    expect(etatMois({ ...zero, manquants: 1, brouillard: 2 })).toBe(
      'a_reprendre',
    );
    expect(etatMois({ ...zero, brouillard: 1 })).toBe('a_controler');
  });
});
