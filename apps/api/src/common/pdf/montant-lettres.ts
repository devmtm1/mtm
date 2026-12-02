/**
 * Montants en toutes lettres, en francs CFA : « cent dix mille francs CFA ». Sert aux factures, reçus et quittances
 * (« Arrêtée la présente facture à la somme de… ») et aux contrats.
 */
export function amountInWords(value: number): string {
  const units = [
    'zéro',
    'un',
    'deux',
    'trois',
    'quatre',
    'cinq',
    'six',
    'sept',
    'huit',
    'neuf',
    'dix',
    'onze',
    'douze',
    'treize',
    'quatorze',
    'quinze',
    'seize',
    'dix-sept',
    'dix-huit',
    'dix-neuf',
  ];
  const tens = [
    '',
    '',
    'vingt',
    'trente',
    'quarante',
    'cinquante',
    'soixante',
    'soixante',
    'quatre-vingt',
    'quatre-vingt',
  ];
  const below100 = (n: number): string => {
    if (n < 20) return units[n];
    const t = Math.floor(n / 10);
    const u = n % 10;
    if (t === 7 || t === 9)
      return `${tens[t]}-${units[10 + u]}`.replace(
        'soixante-onze',
        'soixante et onze',
      );
    if (u === 0) return t === 8 ? 'quatre-vingts' : tens[t];
    if (u === 1 && t !== 8) return `${tens[t]} et un`;
    return `${tens[t]}-${units[u]}`;
  };
  const below1000 = (n: number): string => {
    const h = Math.floor(n / 100);
    const rest = n % 100;
    let out = '';
    if (h === 1) out = 'cent';
    else if (h > 1) out = `${units[h]} cent${rest === 0 ? 's' : ''}`;
    if (rest > 0) out = out ? `${out} ${below100(rest)}` : below100(rest);
    return out;
  };
  const n = Math.round(Math.abs(value));
  if (n === 0) return 'zéro franc CFA';
  const parts: string[] = [];
  const scales: Array<[number, string, string]> = [
    [1_000_000_000, 'milliard', 'milliards'],
    [1_000_000, 'million', 'millions'],
    [1_000, 'mille', 'mille'],
  ];
  let remaining = n;
  for (const [scale, singular, plural] of scales) {
    const count = Math.floor(remaining / scale);
    if (count > 0) {
      if (scale === 1_000 && count === 1) parts.push('mille');
      // « cinq cent mille », « quatre-vingt mille » : devant « mille », cent et vingt ne prennent pas de s.
      else if (scale === 1_000)
        parts.push(`${below1000(count).replace(/(cent|vingt)s$/, '$1')} mille`);
      else parts.push(`${below1000(count)} ${count > 1 ? plural : singular}`);
      remaining %= scale;
    }
  }
  if (remaining > 0) parts.push(below1000(remaining));
  // « deux millions de francs CFA », mais « deux millions cinq cent mille francs CFA » : « de » après un nombre rond de
  // millions ou de milliards.
  const rond =
    remaining === 0 &&
    n >= 1_000_000 &&
    n % 1_000 === 0 &&
    /(million|milliard)s?$/.test(parts[parts.length - 1]);
  return `${parts.join(' ')} ${rond ? 'de ' : ''}francs CFA`;
}
