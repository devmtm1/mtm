import {
  codeTiers,
  erreurCollectif,
  erreurDelai,
  erreurNinea,
  memeFournisseur,
  nomComplet,
  normaliserNinea,
  normaliserTelephone,
  typeDuCode,
} from './tiers.regles';

describe('codes des tiers', () => {
  it('préfixe le type et numérote sur cinq chiffres', () => {
    expect(codeTiers('locataire', 12)).toBe('LOC00012');
    expect(codeTiers('client', 1)).toBe('CLI00001');
    expect(codeTiers('proprietaire', 123456)).toBe('PRO123456');
    expect(codeTiers('fournisseur', 7)).toBe('FRS00007');
    expect(codeTiers('salarie', 3)).toBe('SAL00003');
  });

  it('refuse un numéro nul, négatif ou décimal', () => {
    expect(() => codeTiers('client', 0)).toThrow();
    expect(() => codeTiers('client', -1)).toThrow();
    expect(() => codeTiers('client', 1.5)).toThrow();
  });

  it('retrouve le type d’après le préfixe', () => {
    expect(typeDuCode('PRO00004')).toBe('proprietaire');
    expect(typeDuCode('frs00001')).toBe('fournisseur');
    expect(typeDuCode('XYZ00001')).toBeNull();
  });
});

describe('noms et identifiants', () => {
  it('assemble le prénom et le nom', () => {
    expect(nomComplet('Awa', 'Ndiaye')).toBe('Awa Ndiaye');
    expect(nomComplet(null, 'SARL Bâtir')).toBe('SARL Bâtir');
    expect(nomComplet(' Awa ', '')).toBe('Awa');
  });

  it('nettoie et contrôle le NINEA', () => {
    expect(normaliserNinea('0045 678.2G3')).toBe('00456782G3');
    expect(erreurNinea('00456782G3')).toBeNull();
    expect(erreurNinea('')).toBeNull();
    expect(erreurNinea('123')).toMatch(/7 à 15/);
    expect(erreurNinea('00456782/G3')).toMatch(/chiffres et des lettres/);
  });
});

describe('règlement et collectif', () => {
  it('le délai de règlement est un nombre entier de jours, de 0 à 365', () => {
    expect(erreurDelai(null)).toBeNull();
    expect(erreurDelai(30)).toBeNull();
    expect(erreurDelai(0)).toBeNull();
    expect(erreurDelai(-1)).toMatch(/de 0 à 365/);
    expect(erreurDelai(400)).toMatch(/de 0 à 365/);
    expect(erreurDelai(2.5)).toMatch(/de 0 à 365/);
  });

  it('le compte collectif est un compte de détail actif de classe 4', () => {
    const compte = (numero: string, aDesSousComptes = false) => ({
      numero,
      classe: Number(numero[0]),
      aDesSousComptes,
      statut: 'actif',
    });
    expect(erreurCollectif('4731', compte('4731'))).toBeNull();
    expect(erreurCollectif('5211', compte('5211'))).toMatch(/classe 4/);
    expect(erreurCollectif('411', compte('411', true))).toMatch(/sous-comptes/);
  });
});

describe('reconnaître un fournisseur déjà connu', () => {
  it('réduit un téléphone à ses chiffres, sans indicatif', () => {
    expect(normaliserTelephone('+221 77 123 45 67')).toBe('771234567');
    expect(normaliserTelephone('00221771234567')).toBe('771234567');
    expect(normaliserTelephone('77.123.45.67')).toBe('771234567');
    expect(normaliserTelephone('12 34')).toBeNull();
    expect(normaliserTelephone(null)).toBeNull();
  });

  it('compare le NINEA quand les deux en ont un, sinon le téléphone', () => {
    expect(
      memeFournisseur(
        { ninea: '00456782G3', telephone: null },
        { ninea: '00456782G3', telephone: '77 000 00 00' },
      ),
    ).toBe(true);
    expect(
      memeFournisseur(
        { ninea: '00456782G3', telephone: '771234567' },
        { ninea: '11111111A1', telephone: '+221 77 123 45 67' },
      ),
    ).toBe(false);
    expect(
      memeFournisseur(
        { ninea: null, telephone: '+221 77 123 45 67' },
        { ninea: '00456782G3', telephone: '77 123 45 67' },
      ),
    ).toBe(true);
    expect(
      memeFournisseur(
        { ninea: null, telephone: null },
        { ninea: null, telephone: null },
      ),
    ).toBe(false);
  });
});
