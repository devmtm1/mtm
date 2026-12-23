import type { EChartsCoreOption } from 'echarts/core';
import { businessLabel } from '../pipes/label.pipe';
import { nombreFr } from '../../core/utils/format';

/**
 * Options ECharts prêtes à l'emploi, alignées sur la charte MTM (bleu marine,
 * rouge carmin, bleu clair) et en français. Centralisé pour que tous les
 * graphiques du back-office aient la même lecture.
 */
const SERIES_COLORS = ['#1A4974', '#B52C36', '#5EA8C7', '#2C6499', '#83191D', '#047857', '#B45309'];
const TEXT_COLOR = '#6B7280';
const GRID_LINE = '#E5E7EB';
const FONT = "'Plus Jakarta Sans', system-ui, sans-serif";

const MONTHS_FR = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

/** « 2026-09 » → « sept. 2026 ». */
export function periodeLabel(periode: string): string {
  const [year, month] = periode.split('-');
  const index = Number(month) - 1;
  return MONTHS_FR[index] ? `${MONTHS_FR[index]} ${year}` : periode;
}

/** Libellé d'axe court : le mois seul, l'année uniquement en janvier (ou sur le premier point). */
function axisLabel(periode: string, first: boolean): string {
  const [year, month] = periode.split('-');
  const index = Number(month) - 1;
  if (!MONTHS_FR[index]) return periode;
  return index === 0 || first ? `${MONTHS_FR[index]} ${year.slice(2)}` : MONTHS_FR[index];
}

function compactNumber(value: number): string {
  if (Math.abs(value) >= 1_000_000) return `${nombreFr((value / 1_000_000), { maximumFractionDigits: 1 })} M`;
  if (Math.abs(value) >= 1_000) return `${nombreFr((value / 1_000), { maximumFractionDigits: 0 })} k`;
  return nombreFr(value);
}

export interface MonthlyPoint {
  periode: string;
  valeur: number;
}

/** Histogramme mensuel (encaissements, dossiers créés…). */
export function monthlyBarChart(points: MonthlyPoint[], options: { unit?: 'FCFA' | 'count'; color?: string } = {}): EChartsCoreOption {
  const unit = options.unit ?? 'count';
  const format = (value: number) => (unit === 'FCFA' ? `${nombreFr(value)} FCFA` : nombreFr(value));
  return {
    color: [options.color ?? SERIES_COLORS[0]],
    textStyle: { fontFamily: FONT },
    grid: { left: 8, right: 8, top: 16, bottom: 8, containLabel: true },
    tooltip: {
      trigger: 'axis',
      formatter: (params: unknown) => {
        const first = (Array.isArray(params) ? params[0] : params) as { dataIndex: number; value: number };
        const point = points[first.dataIndex];
        return `${point ? periodeLabel(point.periode) : ''}<br/><strong>${format(first.value)}</strong>`;
      },
    },
    xAxis: {
      type: 'category',
      data: points.map((point, index) => axisLabel(point.periode, index === 0)),
      axisTick: { show: false },
      axisLine: { lineStyle: { color: GRID_LINE } },
      axisLabel: { color: TEXT_COLOR, fontSize: 11, interval: 0 },
    },
    yAxis: {
      type: 'value',
      splitLine: { lineStyle: { color: GRID_LINE, type: 'dashed' } },
      axisLabel: { color: TEXT_COLOR, fontSize: 11, formatter: (value: number) => compactNumber(value) },
      minInterval: unit === 'count' ? 1 : undefined,
    },
    series: [
      {
        type: 'bar',
        data: points.map((point) => point.valeur),
        barMaxWidth: 36,
        itemStyle: { borderRadius: [6, 6, 0, 0] },
      },
    ],
  };
}

/** Répartition (dossiers par statut, lots par état…) en anneau, libellés français. */
export function donutChart(
  distribution: Partial<Record<string, number>>,
  options: { centre?: string } = {},
): EChartsCoreOption {
  const data = Object.entries(distribution)
    .filter((entry): entry is [string, number] => typeof entry[1] === 'number' && entry[1] > 0)
    .map(([code, value]) => ({ name: businessLabel(code), value }));
  const total = data.reduce((somme, part) => somme + part.value, 0);
  return {
    color: SERIES_COLORS,
    textStyle: { fontFamily: FONT },
    // Le total au centre de l'anneau : sinon un seul groupe donne un disque plein qui ne dit rien.
    ...(options.centre
      ? {
          title: {
            text: nombreFr(total),
            subtext: options.centre,
            left: 'center',
            top: '31%',
            itemGap: 2,
            textStyle: { fontFamily: FONT, fontSize: 28, fontWeight: 700, color: '#1F2937' },
            subtextStyle: { fontFamily: FONT, fontSize: 12, color: TEXT_COLOR },
          },
        }
      : {}),
    tooltip: { trigger: 'item', formatter: '{b} : {c} ({d} %)' },
    legend: { bottom: 0, left: 'center', icon: 'circle', textStyle: { color: TEXT_COLOR, fontSize: 11 }, itemWidth: 10, itemHeight: 10 },
    series: [
      {
        type: 'pie',
        radius: ['52%', '76%'],
        center: ['50%', '42%'],
        avoidLabelOverlap: true,
        label: { show: false },
        itemStyle: { borderColor: '#FFFFFF', borderWidth: 2 },
        data,
      },
    ],
  };
}

export interface PointRevenuDepenses {
  periode: string;
  revenu: number;
  depenses: number;
}

/** Revenu et dépenses mois par mois, côte à côte (pilotage financier). */
export function revenuDepensesChart(points: PointRevenuDepenses[]): EChartsCoreOption {
  const format = (value: number) => `${nombreFr(Math.round(value))} FCFA`;
  return {
    color: ['#1A4974', '#B52C36'],
    textStyle: { fontFamily: FONT },
    grid: { left: 8, right: 8, top: 32, bottom: 8, containLabel: true },
    legend: { top: 0, right: 0, icon: 'circle', textStyle: { color: TEXT_COLOR, fontSize: 11 } },
    tooltip: {
      trigger: 'axis',
      formatter: (params: unknown) => {
        const lignes = (Array.isArray(params) ? params : [params]) as { dataIndex: number; seriesName: string; value: number }[];
        const point = points[lignes[0]?.dataIndex ?? 0];
        const corps = lignes.map((ligne) => `${ligne.seriesName} : <strong>${format(ligne.value)}</strong>`).join('<br/>');
        return `${point ? periodeLabel(point.periode) : ''}<br/>${corps}`;
      },
    },
    xAxis: {
      type: 'category',
      data: points.map((point, index) => axisLabel(point.periode, index === 0)),
      axisTick: { show: false },
      axisLine: { lineStyle: { color: GRID_LINE } },
      axisLabel: { color: TEXT_COLOR, fontSize: 11, interval: 0 },
    },
    yAxis: {
      type: 'value',
      splitLine: { lineStyle: { color: GRID_LINE, type: 'dashed' } },
      axisLabel: { color: TEXT_COLOR, fontSize: 11, formatter: (value: number) => compactNumber(value) },
    },
    series: [
      { name: 'Revenu MTM', type: 'bar', data: points.map((p) => p.revenu), barMaxWidth: 28, itemStyle: { borderRadius: [6, 6, 0, 0] } },
      { name: 'Dépenses', type: 'bar', data: points.map((p) => p.depenses), barMaxWidth: 28, itemStyle: { borderRadius: [6, 6, 0, 0] } },
    ],
  };
}

/** Anneau à partir de libellés déjà écrits en clair (et non de codes à traduire). */
export function donutLibelles(items: { label: string; valeur: number }[]): EChartsCoreOption {
  return {
    color: SERIES_COLORS,
    textStyle: { fontFamily: FONT },
    tooltip: {
      trigger: 'item',
      formatter: (params: unknown) => {
        const p = params as { name: string; value: number; percent: number };
        return `${p.name}<br/><strong>${nombreFr(Math.round(p.value))} FCFA</strong> (${p.percent} %)`;
      },
    },
    legend: { bottom: 0, left: 'center', icon: 'circle', textStyle: { color: TEXT_COLOR, fontSize: 11 }, itemWidth: 10, itemHeight: 10 },
    series: [
      {
        type: 'pie',
        radius: ['52%', '76%'],
        center: ['50%', '42%'],
        label: { show: false },
        itemStyle: { borderColor: '#FFFFFF', borderWidth: 2 },
        data: items.map((item) => ({ name: item.label, value: item.valeur })),
      },
    ],
  };
}

export interface PointEvolutionCompta {
  periode: string;
  produits: number;
  charges: number;
}

const ENCRE = '#1F2937';

/**
 * Évolution de l'exercice : produits et charges mois par mois (barres fines), et le résultat cumulé (ligne) qui dit
 * où l'on en est. Une seule échelle (les trois sont des francs). Les mois après `dernierMois` ne sont pas dessinés :
 * l'avenir n'est pas à zéro, il n'existe pas encore.
 */
export function evolutionComptaChart(points: PointEvolutionCompta[], dernierMois: string): EChartsCoreOption {
  const format = (value: number) => `${nombreFr(Math.round(value))} F`;
  let cumul = 0;
  let commence = false;
  const lignes = points.map((p) => {
    const connu = p.periode <= dernierMois;
    cumul += p.produits - p.charges;
    // La ligne ne part qu'au premier mois où il se passe quelque chose : pas de plateau à zéro avant.
    if (p.produits !== 0 || p.charges !== 0) commence = true;
    return {
      periode: p.periode,
      produits: connu ? p.produits : null,
      charges: connu ? p.charges : null,
      mois: connu ? p.produits - p.charges : null,
      cumul: connu && commence ? cumul : null,
      connu,
    };
  });
  const dernier = lignes.reduce((n, l, i) => (l.cumul === null ? n : i), -1);
  return {
    color: ['#1A4974', '#B52C36', ENCRE],
    textStyle: { fontFamily: FONT },
    grid: { left: 8, right: 56, top: 40, bottom: 8, containLabel: true },
    legend: {
      top: 0,
      left: 0,
      icon: 'roundRect',
      itemWidth: 12,
      itemHeight: 8,
      textStyle: { color: TEXT_COLOR, fontSize: 12 },
      data: ['Produits', 'Charges', 'Résultat cumulé'],
    },
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'line', lineStyle: { color: GRID_LINE, width: 1.5 } },
      formatter: (params: unknown) => {
        const premier = (Array.isArray(params) ? params[0] : params) as { dataIndex: number };
        const l = lignes[premier.dataIndex];
        if (!l || !l.connu) return '';
        const couleur = (c: string) => `<span style="display:inline-block;width:8px;height:8px;border-radius:2px;background:${c};margin-right:6px"></span>`;
        return [
          `<strong>${periodeLabel(l.periode)}</strong>`,
          `${couleur('#1A4974')}Produits : <strong>${format(l.produits ?? 0)}</strong>`,
          `${couleur('#B52C36')}Charges : <strong>${format(l.charges ?? 0)}</strong>`,
          `Résultat du mois : <strong>${format(l.mois ?? 0)}</strong>`,
          `${couleur(ENCRE)}Résultat cumulé : <strong>${format(l.cumul ?? 0)}</strong>`,
        ].join('<br/>');
      },
    },
    xAxis: {
      type: 'category',
      data: lignes.map((l, i) => axisLabel(l.periode, i === 0)),
      axisTick: { show: false },
      axisLine: { lineStyle: { color: '#9CA3AF', width: 1 } },
      axisLabel: { color: TEXT_COLOR, fontSize: 11, interval: 0, hideOverlap: true },
    },
    yAxis: {
      type: 'value',
      splitLine: { lineStyle: { color: GRID_LINE, type: 'dashed' } },
      axisLabel: { color: TEXT_COLOR, fontSize: 11, formatter: (value: number) => compactNumber(value) },
    },
    series: [
      {
        name: 'Produits',
        type: 'bar',
        data: lignes.map((l) => l.produits),
        barMaxWidth: 16,
        barGap: '15%',
        itemStyle: { borderRadius: [4, 4, 0, 0] },
      },
      {
        name: 'Charges',
        type: 'bar',
        data: lignes.map((l) => l.charges),
        barMaxWidth: 16,
        itemStyle: { borderRadius: [4, 4, 0, 0] },
      },
      {
        name: 'Résultat cumulé',
        type: 'line',
        data: lignes.map((l, i) =>
          i === dernier
            ? {
                value: l.cumul,
                label: {
                  show: true,
                  position: 'right',
                  color: ENCRE,
                  fontSize: 12,
                  fontWeight: 700,
                  formatter: () => compactNumber(l.cumul ?? 0),
                },
              }
            : l.cumul,
        ),
        lineStyle: { width: 2 },
        symbol: 'circle',
        // Un seul repère : le point d'aujourd'hui, avec sa valeur. Le reste se lit au survol.
        symbolSize: (_valeur: unknown, p: { dataIndex: number }) => (p.dataIndex === dernier ? 9 : 0),
        itemStyle: { borderColor: '#FFFFFF', borderWidth: 2 },
        z: 5,
      },
    ],
  };
}

export interface PointActivite {
  intitule: string;
  resultat: number;
}

/**
 * Ce que rapporte chaque activité : barres horizontales classées, bleu pour un gain et rouge pour une perte, avec
 * la valeur au bout de chaque barre. L'axe est caché : les chiffres sont écrits, pas à deviner.
 */
export function activitesChart(points: PointActivite[]): EChartsCoreOption {
  const tri = [...points].sort((a, b) => b.resultat - a.resultat);
  const format = (value: number) => `${nombreFr(Math.round(value))} F`;
  return {
    textStyle: { fontFamily: FONT },
    grid: { left: 8, right: 96, top: 4, bottom: 4, containLabel: true },
    tooltip: {
      trigger: 'item',
      formatter: (params: unknown) => {
        const p = params as { name: string; value: number };
        return `${p.name}<br/><strong>${format(p.value)}</strong>`;
      },
    },
    xAxis: { type: 'value', show: false },
    yAxis: {
      type: 'category',
      inverse: true,
      data: tri.map((p) => p.intitule),
      axisTick: { show: false },
      axisLine: { lineStyle: { color: '#9CA3AF' } },
      axisLabel: { color: ENCRE, fontSize: 12, width: 190, overflow: 'truncate' },
    },
    series: [
      {
        type: 'bar',
        barMaxWidth: 20,
        data: tri.map((p) => ({
          value: p.resultat,
          itemStyle: {
            color: p.resultat < 0 ? '#B52C36' : '#1A4974',
            borderRadius: p.resultat < 0 ? [4, 0, 0, 4] : [0, 4, 4, 0],
          },
          label: { position: p.resultat < 0 ? 'left' : 'right' },
        })),
        label: { show: true, color: ENCRE, fontSize: 12, fontWeight: 600, formatter: (p: { value: number }) => format(p.value) },
      },
    ],
  };
}

// ---------------------------------------------------------------------------
// Tableau de bord de la comptabilité : tuiles, répartition, cascade, trésorerie
// ---------------------------------------------------------------------------

/** Une courbe minuscule sans axes, pour une tuile de chiffre : la forme de l'année d'un coup d'œil. */
export function sparklineChart(valeurs: (number | null)[], couleur: string): EChartsCoreOption {
  return {
    animation: false,
    grid: { left: 2, right: 2, top: 4, bottom: 2 },
    xAxis: { type: 'category', show: false, data: valeurs.map((_, i) => i) },
    yAxis: { type: 'value', show: false, scale: true },
    series: [
      {
        type: 'line',
        data: valeurs,
        smooth: true,
        symbol: 'none',
        lineStyle: { width: 2, color: couleur },
        areaStyle: { color: couleur, opacity: 0.12 },
      },
    ],
  };
}

export interface PointRepartition {
  intitule: string;
  montant: number;
}

const COULEURS_REPARTITION = ['#1A4974', '#B52C36', '#5EA8C7', '#B45309'];
const GRIS_AUTRES = '#9CA3AF';

/**
 * Où va l'argent : un anneau de quatre familles au plus, le reste regroupé en « Autres ». Le total est au centre,
 * et la légende donne la part de chacune.
 */
export function repartitionChargesChart(points: PointRepartition[]): EChartsCoreOption {
  const garde = points.slice(0, 4);
  const reste = points.slice(4).reduce((t, p) => t + p.montant, 0);
  const parts = reste > 0 ? [...garde, { intitule: 'Autres charges', montant: reste }] : garde;
  const total = parts.reduce((t, p) => t + p.montant, 0);
  const couleurs = parts.map((p, i) => (p.intitule === 'Autres charges' && reste > 0 ? GRIS_AUTRES : COULEURS_REPARTITION[i]));
  return {
    color: couleurs,
    textStyle: { fontFamily: FONT },
    tooltip: {
      trigger: 'item',
      formatter: (p: unknown) => {
        const { name, value, percent } = p as { name: string; value: number; percent: number };
        return `<strong>${name}</strong><br/>${nombreFr(Math.round(value))} F · ${Math.round(percent)} %`;
      },
    },
    legend: {
      orient: 'horizontal',
      left: 'center',
      bottom: 0,
      icon: 'roundRect',
      itemWidth: 10,
      itemHeight: 10,
      itemGap: 14,
      textStyle: { color: TEXT_COLOR, fontSize: 12 },
      formatter: (nom: string) => {
        const part = parts.find((p) => p.intitule === nom);
        const pourcent = part && total > 0 ? Math.round((part.montant / total) * 100) : 0;
        const court = nom.length > 18 ? `${nom.slice(0, 17)}…` : nom;
        return `${court}  ${pourcent} %`;
      },
    },
    title: {
      text: compactNumber(total),
      subtext: 'de charges',
      left: 'center',
      top: '28%',
      itemGap: 2,
      textStyle: { color: ENCRE, fontSize: 18, fontWeight: 700, fontFamily: FONT },
      subtextStyle: { color: TEXT_COLOR, fontSize: 12, fontFamily: FONT },
    },
    series: [
      {
        type: 'pie',
        radius: ['52%', '74%'],
        center: ['50%', '38%'],
        avoidLabelOverlap: true,
        label: { show: false },
        itemStyle: { borderColor: '#FFFFFF', borderWidth: 2 },
        data: parts.map((p) => ({ name: p.intitule, value: p.montant })),
      },
    ],
  };
}

/**
 * De ce que MTM encaisse à ce qu'il garde : une barre de produits, une barre de charges qui en retire une part,
 * puis le résultat. Si les charges dépassent les produits, le résultat est une perte, en rouge.
 */
export function cascadeResultatChart(produits: number, charges: number): EChartsCoreOption {
  const resultat = produits - charges;
  const format = (v: number) => `${nombreFr(Math.round(v))} F`;
  const base = resultat >= 0 ? resultat : 0;
  return {
    textStyle: { fontFamily: FONT },
    grid: { left: 8, right: 8, top: 28, bottom: 8, containLabel: true },
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'none' },
      formatter: (params: unknown) => {
        const p = (Array.isArray(params) ? params[0] : params) as { dataIndex: number };
        const lignes = [
          `Produits : <strong>${format(produits)}</strong>`,
          `Charges : <strong>${format(charges)}</strong>`,
          `${resultat < 0 ? 'Perte' : 'Résultat'} : <strong>${format(Math.abs(resultat))}</strong>`,
        ];
        return lignes[p.dataIndex] ?? '';
      },
    },
    xAxis: {
      type: 'category',
      data: ['Produits', 'Charges', resultat < 0 ? 'Perte' : 'Résultat'],
      axisTick: { show: false },
      axisLine: { lineStyle: { color: '#9CA3AF', width: 1 } },
      axisLabel: { color: TEXT_COLOR, fontSize: 12, interval: 0 },
    },
    yAxis: {
      type: 'value',
      splitLine: { lineStyle: { color: GRID_LINE, type: 'dashed' } },
      axisLabel: { color: TEXT_COLOR, fontSize: 11, formatter: (value: number) => compactNumber(value) },
    },
    series: [
      // La partie invisible qui fait « flotter » la barre des charges.
      { type: 'bar', stack: 'cascade', silent: true, itemStyle: { color: 'transparent' }, data: [0, base, 0] },
      {
        type: 'bar',
        stack: 'cascade',
        barMaxWidth: 44,
        data: [
          { value: produits, itemStyle: { color: '#1A4974', borderRadius: [4, 4, 0, 0] } },
          { value: charges, itemStyle: { color: '#B52C36', borderRadius: [4, 4, 0, 0] } },
          { value: Math.abs(resultat), itemStyle: { color: resultat < 0 ? '#83191D' : ENCRE, borderRadius: [4, 4, 0, 0] } },
        ],
        label: {
          show: true,
          position: 'top',
          color: ENCRE,
          fontSize: 12,
          fontWeight: 700,
          formatter: (p: { dataIndex: number }) => compactNumber([produits, -charges, resultat][p.dataIndex] ?? 0),
        },
      },
    ],
  };
}

export interface PointTresorerie {
  periode: string;
  solde: number;
}

/** L'argent disponible à la fin de chaque mois : une aire douce, avec le dernier solde en repère. */
export function tresorerieComptaChart(points: PointTresorerie[], dernierMois: string): EChartsCoreOption {
  const connus = points.filter((p) => p.periode <= dernierMois);
  const format = (v: number) => `${nombreFr(Math.round(v))} F`;
  const dernier = connus.length - 1;
  return {
    color: ['#1A4974'],
    textStyle: { fontFamily: FONT },
    grid: { left: 8, right: 56, top: 24, bottom: 8, containLabel: true },
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'line', lineStyle: { color: GRID_LINE, width: 1.5 } },
      formatter: (params: unknown) => {
        const p = (Array.isArray(params) ? params[0] : params) as { dataIndex: number };
        const l = connus[p.dataIndex];
        return l ? `<strong>${periodeLabel(l.periode)}</strong><br/>Argent disponible : <strong>${format(l.solde)}</strong>` : '';
      },
    },
    xAxis: {
      type: 'category',
      data: connus.map((l, i) => axisLabel(l.periode, i === 0)),
      axisTick: { show: false },
      axisLine: { lineStyle: { color: '#9CA3AF', width: 1 } },
      axisLabel: { color: TEXT_COLOR, fontSize: 11, interval: 0, hideOverlap: true },
    },
    yAxis: {
      type: 'value',
      splitLine: { lineStyle: { color: GRID_LINE, type: 'dashed' } },
      axisLabel: { color: TEXT_COLOR, fontSize: 11, formatter: (value: number) => compactNumber(value) },
    },
    series: [
      {
        type: 'line',
        data: connus.map((l, i) =>
          i === dernier
            ? {
                value: l.solde,
                label: { show: true, position: 'right', color: ENCRE, fontSize: 12, fontWeight: 700, formatter: () => compactNumber(l.solde) },
              }
            : l.solde,
        ),
        smooth: true,
        lineStyle: { width: 2 },
        areaStyle: { opacity: 0.12 },
        symbol: 'circle',
        symbolSize: (_valeur: unknown, p: { dataIndex: number }) => (p.dataIndex === dernier ? 9 : 0),
        itemStyle: { borderColor: '#FFFFFF', borderWidth: 2 },
      },
    ],
  };
}
