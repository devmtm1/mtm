import type {
  EcritureBanque,
  LigneReleveCompta,
} from '../../core/services/api/comptabilite-api.service';
import { finDeMois, moisPrecedent, refusPointage } from './rapprochement-bancaire.regles';

const releve = (montant: number): LigneReleveCompta => ({
  id: 'r',
  date: '2026-11-05',
  libelle: 'Virement',
  reference: null,
  montant,
  statutFinances: 'non_rapproche',
  motifFinances: null,
  pointage: null,
});

const ecriture = (montant: number): EcritureBanque => ({
  id: 'e',
  date: '2026-11-04',
  pieceId: 'p',
  piece: 'BQ1-2026-00001',
  journal: 'BQ1',
  libelle: 'Virement',
  reference: null,
  montant,
  pointage: null,
});

describe('pointage bancaire', () => {
  it('ne pointe que deux lignes de même montant', () => {
    expect(refusPointage(releve(-2500.5), ecriture(-2500.5))).toBeNull();
    expect(refusPointage(releve(2500), ecriture(-2500))).toMatch(/montants diffèrent/);
    expect(refusPointage(releve(2500), null)).toMatch(/Choisissez/);
  });

  it('prend la fin du mois choisi, et propose le mois dernier', () => {
    expect(finDeMois('2026-02')).toBe('2026-02-28');
    expect(moisPrecedent(new Date('2026-01-15T10:00:00Z'))).toBe('2025-12');
  });
});
