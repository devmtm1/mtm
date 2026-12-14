/**
 * Le niveau de vérification vient du back-office en clair (« Vérifié », « Non vérifié », « En cours »…). Un bien n'est
 * présenté comme contrôlé que s'il est réellement vérifié : la promesse « biens vérifiés » ne doit jamais apparaître sur
 * une fiche qui ne l'est pas.
 */
export function estVerifie(niveau: string | null | undefined): boolean {
  if (!niveau) return false;
  return /v[ée]rifi[ée]/i.test(niveau) && !/\bnon\b|\bpas\b|en cours|[àa] v[ée]rifier/i.test(niveau);
}
