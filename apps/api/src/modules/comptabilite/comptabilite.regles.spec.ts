import {
  codeExercice,
  erreurBornesExercice,
  erreurCloturePeriode,
  erreurReouverturePeriode,
  genererPeriodes,
  isoJour,
  jour,
  lireJour,
  propositionExercice,
  seChevauchent,
} from './comptabilite.regles';

const d = (s: string) => lireJour(s)!;

describe('dates saisies', () => {
  it('lit un vrai jour du calendrier', () => {
    expect(isoJour(d('2026-02-28'))).toBe('2026-02-28');
  });
  it.each(['2026-02-30', '2026-13-01', '31/12/2026', '', '2026-1-1'])(
    'refuse « %s »',
    (saisie) => expect(lireJour(saisie)).toBeNull(),
  );
});

describe('bornes d’un exercice', () => {
  it('accepte l’année civile', () => {
    expect(erreurBornesExercice(d('2026-01-01'), d('2026-12-31'))).toBeNull();
  });
  it('accepte un exercice à cheval de douze mois', () => {
    expect(erreurBornesExercice(d('2026-07-01'), d('2027-06-30'))).toBeNull();
  });
  it('accepte un premier exercice court', () => {
    expect(erreurBornesExercice(d('2026-10-01'), d('2026-12-31'))).toBeNull();
  });
  it('refuse un début en milieu de mois', () => {
    expect(erreurBornesExercice(d('2026-01-15'), d('2026-12-31'))).toMatch(
      /premier jour/,
    );
  });
  it('refuse une fin qui n’est pas le dernier jour du mois', () => {
    expect(erreurBornesExercice(d('2026-01-01'), d('2026-12-30'))).toMatch(
      /dernier jour/,
    );
  });
  it('refuse une fin avant le début', () => {
    expect(erreurBornesExercice(d('2026-12-01'), d('2026-01-31'))).toMatch(
      /suivre/,
    );
  });
  it('refuse plus de dix-huit mois', () => {
    expect(erreurBornesExercice(d('2026-01-01'), d('2027-07-31'))).toMatch(
      /au plus 18 mois/,
    );
  });
});

describe('périodes mensuelles', () => {
  it('découpe l’année civile en douze mois', () => {
    const periodes = genererPeriodes(d('2026-01-01'), d('2026-12-31'));
    expect(periodes).toHaveLength(12);
    expect(periodes[0]).toMatchObject({ numero: 1, libelle: 'Janvier 2026' });
    expect(isoJour(periodes[1].fin)).toBe('2026-02-28');
    expect(periodes[11]).toMatchObject({
      numero: 12,
      libelle: 'Décembre 2026',
    });
    expect(isoJour(periodes[11].fin)).toBe('2026-12-31');
  });
  it('passe d’une année à l’autre', () => {
    const periodes = genererPeriodes(d('2027-07-01'), d('2028-06-30'));
    expect(periodes.map((p) => p.libelle).slice(5, 8)).toEqual([
      'Décembre 2027',
      'Janvier 2028',
      'Février 2028',
    ]);
    expect(isoJour(periodes[7].fin)).toBe('2028-02-29');
  });
});

describe('code et proposition', () => {
  it('nomme l’exercice par son année, ou ses deux années', () => {
    expect(codeExercice(d('2026-01-01'), d('2026-12-31'))).toBe('2026');
    expect(codeExercice(d('2026-07-01'), d('2027-06-30'))).toBe('2026-2027');
  });
  it('propose l’année civile en cours au départ', () => {
    const p = propositionExercice(null, new Date('2026-12-03T10:00:00Z'));
    expect([isoJour(p.debut), isoJour(p.fin)]).toEqual([
      '2026-01-01',
      '2026-12-31',
    ]);
  });
  it('propose l’exercice qui suit le dernier, sans trou', () => {
    const p = propositionExercice(d('2026-12-31'));
    expect([isoJour(p.debut), isoJour(p.fin)]).toEqual([
      '2027-01-01',
      '2027-12-31',
    ]);
    const decale = propositionExercice(d('2027-06-30'));
    expect([isoJour(decale.debut), isoJour(decale.fin)]).toEqual([
      '2027-07-01',
      '2028-06-30',
    ]);
  });
  it('voit deux exercices qui se chevauchent', () => {
    const a = { debut: d('2026-01-01'), fin: d('2026-12-31') };
    expect(
      seChevauchent(a, { debut: d('2026-12-01'), fin: d('2027-11-30') }),
    ).toBe(true);
    expect(
      seChevauchent(a, { debut: d('2027-01-01'), fin: d('2027-12-31') }),
    ).toBe(false);
  });
});

describe('clôture et réouverture des mois', () => {
  const maintenant = new Date('2026-04-10T09:00:00Z');
  const mois = (statuts: string[]) =>
    statuts.map((statut, i) => ({
      numero: i + 1,
      statut,
      fin: jour(2026, i + 1, 0),
    }));

  it('clôture le premier mois terminé', () => {
    expect(
      erreurCloturePeriode(
        mois(['ouverte', 'ouverte']),
        1,
        'ouvert',
        maintenant,
      ),
    ).toBeNull();
  });
  it('refuse un mois pas encore terminé', () => {
    const m = mois(['cloturee', 'cloturee', 'cloturee', 'ouverte']);
    expect(erreurCloturePeriode(m, 4, 'ouvert', maintenant)).toMatch(
      /pas encore terminé/,
    );
  });
  it('refuse de sauter un mois', () => {
    expect(
      erreurCloturePeriode(
        mois(['ouverte', 'ouverte']),
        2,
        'ouvert',
        maintenant,
      ),
    ).toMatch(/dans l’ordre/);
  });
  it('refuse un mois déjà clôturé ou un exercice clôturé', () => {
    expect(
      erreurCloturePeriode(mois(['cloturee']), 1, 'ouvert', maintenant),
    ).toMatch(/déjà/);
    expect(
      erreurCloturePeriode(mois(['ouverte']), 1, 'cloture', maintenant),
    ).toMatch(/exercice/);
  });
  it('ne rouvre que le dernier mois clôturé', () => {
    const m = mois(['cloturee', 'cloturee', 'ouverte']);
    expect(erreurReouverturePeriode(m, 2, 'ouvert')).toBeNull();
    expect(erreurReouverturePeriode(m, 1, 'ouvert')).toMatch(
      /dernier mois clôturé/,
    );
    expect(erreurReouverturePeriode(m, 3, 'ouvert')).toMatch(/déjà ouvert/);
    expect(erreurReouverturePeriode(m, 2, 'cloture')).toMatch(/clôturé/);
  });
});
