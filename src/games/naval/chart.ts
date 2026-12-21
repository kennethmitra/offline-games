import type { Player } from '../contract';
import {
  CHART_IDS,
  DEFAULT_CHART,
  type ChartId,
  type Bot,
  type CardId,
  type MatchOptions,
  type Objective,
  type Ship,
  type Site,
} from './model';

import { ternEdges, ternSites } from './tern';
import { startingDeck } from './systems';

export const CHARTS: Record<ChartId, { name: string; twist: string }> = {
  tern: {
    name: 'Tern Sound',
    twist: 'Build up in your home bay or race to a frontier outpost. Each bot on the frontier earns double.',
  },
  open: { name: 'Open Sea', twist: 'Every Station has a direct approach to the Lighthouse.' },
  reef: { name: 'Reef', twist: 'Only Yards have direct approaches to the Lighthouse.' },
  wide: { name: 'Wide Approaches', twist: 'Every Yard and Station has a direct approach to the Lighthouse.' },
  lanes: { name: 'Sea Lanes', twist: 'Stations link to their neighbors as well as the Lighthouse.' },
};
export function campaignCourse(seed: number, selected: readonly ChartId[] = []): ChartId[] {
  const charts = CHART_IDS.slice(1);
  if (
    selected.length > 2 ||
    new Set(selected).size !== selected.length ||
    selected.some((id) => !charts.includes(id))
  ) {
    throw new Error('Choose up to two different charts after Tern Sound.');
  }
  const first = selected[0] ?? charts[(seed >>> 0) % charts.length];
  const remaining = charts.filter((id) => id !== first);
  return [first, selected[1] ?? remaining[Math.floor((seed >>> 0) / charts.length) % remaining.length]];
}
export const CARDS: Record<CardId, Omit<Objective, 'vp'>> = {
  beacon: {
    id: 'beacon',
    name: 'Light the beacon',
    kind: 'Race',
    text: 'Be first to Lift at the Lighthouse.',
  },
  lens: {
    id: 'lens',
    name: 'Replacement lens',
    kind: 'Race',
    text: 'Be first to Lift at the Lighthouse carrying 2 titanium. Hand them over to score.',
  },
  raid: {
    id: 'raid',
    name: 'Raid',
    kind: 'Race',
    text: 'Be first to capture an outpost from another captain.',
  },
  strait: {
    id: 'strait',
    name: 'Strait watch',
    kind: 'Hold',
    text: 'Own both ends of any strait at the end of the round.',
  },
  broadside: {
    id: 'broadside',
    name: 'Broadside',
    kind: 'Race',
    text: 'Be first to break a rival room with a shot.',
  },
  shipyard: { id: 'shipyard', name: 'Shipyard', kind: 'Hold', text: 'Fit a module this round.' },
  last: {
    id: 'last',
    name: 'Last light',
    kind: 'Race',
    text: 'Be first to Lift at the Lighthouse with 1 titanium and 1 extra energy. Hand them over to score.',
  },
};

export function cardOrder(seed: number, chart: number): CardId[] {
  let state = (seed ^ Math.imul(chart, 0x9e3779b1)) >>> 0;
  const deck: CardId[] = ['beacon', 'lens', 'raid', 'strait', 'broadside', 'shipyard'];
  for (let i = deck.length - 1; i > 0; i--) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const j = Math.floor((state / 0x100000000) * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return [...deck, 'last'];
}

const NAMES = [
  'Mica',
  'Rivet',
  'Pip',
  'Kite',
  'Tam',
  'Juno',
  'Brass',
  'Nix',
  'Crank',
  'Ferry',
  'Echo',
  'Finn',
  'Glint',
  'Hatch',
  'Indy',
  'Jet',
  'Keel',
  'Latch',
  'Moss',
  'Nori',
  'Oar',
  'Puck',
  'Quill',
  'Rue',
  'Sprocket',
  'Tack',
  'Ursa',
  'Vale',
  'Wick',
  'Yarrow',
  'Zinc',
  'Bolt',
];
export function addBot(bots: Bot[], ship: number | null, shore: number | null) {
  const id = bots.length;
  const suffix = Math.floor(id / NAMES.length);
  bots.push({ id, name: NAMES[id % NAMES.length] + (suffix ? '-' + (suffix + 1) : ''), ship, shore });
}

export function chartEdges(n: number, chartId: ChartId): [number, number][] {
  if (chartId === 'tern') return ternEdges();
  const edges: [number, number][] = [],
    center = 3 * n;
  for (let sector = 0; sector < n; sector++) {
    const home = sector * 3;
    edges.push(
      [home, home + 1],
      [home, home + 2],
      [home + 1, home + 2],
      [home + 2, 3 * ((sector + 1) % n) + 1],
    );
    if (chartId !== 'reef') edges.push([home + 2, center]);
    if (chartId === 'reef' || chartId === 'wide') edges.push([home + 1, center]);
    if (chartId === 'lanes') edges.push([home + 2, 3 * ((sector + 1) % n) + 2]);
  }
  return edges;
}

export function chartSites(n: number, chart: number, chartId: ChartId): Site[] {
  if (chartId === 'tern') return ternSites(chart);
  const sites: Site[] = [];
  const center = n * 3;
  for (let sector = 0; sector < n; sector++) {
    const slot = (sector - chart + 1 + n) % n;
    const home = sector * 3;
    sites.push(
      { id: home, kind: 'home', sector, name: 'Home ' + (sector + 1), owner: slot },
      { id: home + 1, kind: 'yard', sector, name: 'Yard ' + (sector + 1), owner: slot },
      { id: home + 2, kind: 'station', sector, name: 'Station ' + (sector + 1), owner: null },
    );
  }
  sites.push({ id: center, kind: 'lighthouse', sector: null, name: 'Lighthouse', owner: null });
  return sites;
}

export function makeChart(
  players: Player[],
  chart: number,
  options: MatchOptions,
  chartId: ChartId = DEFAULT_CHART,
) {
  const n = players.length;
  const sites = chartSites(n, chart, chartId);
  const ships: Ship[] = [],
    bots: Bot[] = [];
  for (const { slot, name } of players) {
    const hull = options.hulls?.[slot] ?? 'gunboat';
    ships.push({
      slot,
      name,
      hull,
      deck: startingDeck(hull),
      broken: [],
      site: 3 * ((slot + chart - 1) % n),
      vp: 0,
      titanium: 2,
      energy: chartId === 'tern' ? 3 : 2,
    });
    for (let b = 0; b < 4; b++) addBot(bots, slot, null);
  }
  for (const site of sites.filter(isPort)) {
    for (let b = 0; b < (site.startingBots ?? 2); b++) addBot(bots, null, site.id);
    if (site.owner !== null && options.bonusSeats?.includes(site.owner)) addBot(bots, null, site.id);
  }
  return { sites, ships, bots, edges: chartEdges(n, chartId) };
}

export function isPort(site: Site | undefined): boolean {
  return site?.kind === 'yard' || site?.kind === 'station';
}
export function productionPerBot(site: Site): number {
  return isPort(site) ? (site.region === 'frontier' ? 2 : 1) : 0;
}
export function adjacent(edges: [number, number][], site: number): number[] {
  return edges.flatMap(([a, b]) => (a === site ? [b] : b === site ? [a] : []));
}
export function beatFor(aboard: number, distance: number) {
  return 1 + distance + Math.max(0, 4 - aboard);
}

/** Whether a chart edge is highlighted for Strait watch. */
export function isStrait(sites: Site[], a: number, b: number) {
  if (sites[a].region || sites[b].region)
    return sites[a].region === 'frontier' && sites[b].region === 'frontier';
  return isPort(sites[a]) && isPort(sites[b]) && sites[a].sector !== sites[b].sector;
}
