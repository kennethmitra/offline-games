import type { Player } from '../contract';
import type { Bot, CardId, MatchOptions, Objective, Ship, Site } from './model';

export const CARDS: Record<CardId, Objective> = {
  beacon: { id: 'beacon', name: 'Light the beacon', kind: 'Race', vp: 5, text: 'Be first to Lift at the Lighthouse.' },
  lens: { id: 'lens', name: 'Replacement lens', kind: 'Race', vp: 5, text: 'Be first to Lift at the Lighthouse carrying 2 titanium. Hand them over to score.' },
  raid: { id: 'raid', name: 'Raid', kind: 'Race', vp: 5, text: 'Be first to capture an outpost from another captain.' },
  strait: { id: 'strait', name: 'Strait watch', kind: 'Hold', vp: 5, text: 'Own a Station and the next Yard clockwise at the end of the round.' },
  harbor: { id: 'harbor', name: 'Harbor master', kind: 'Hold', vp: 5, text: 'Own the most outposts after captures. You need at least three.' },
  holds: { id: 'holds', name: 'Full holds', kind: 'Hold', vp: 5, text: 'Have the most titanium and energy combined after production.' },
  last: { id: 'last', name: 'Last light', kind: 'Race', vp: 8, text: 'Be first to Lift at the Lighthouse with 1 titanium and 1 extra energy. Hand them over to score.' },
};

export function cardOrder(seed: number, chart: number): CardId[] {
  let state = (seed ^ Math.imul(chart, 0x9e3779b1)) >>> 0;
  const deck: CardId[] = ['beacon', 'lens', 'raid', 'strait', 'harbor', 'holds'];
  for (let i = deck.length - 1; i > 0; i--) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const j = Math.floor((state / 0x100000000) * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return [...deck, 'last'];
}

const NAMES = ['Mica', 'Rivet', 'Pip', 'Kite', 'Tam', 'Juno', 'Brass', 'Nix', 'Crank', 'Ferry', 'Echo', 'Finn',
  'Glint', 'Hatch', 'Indy', 'Jet', 'Keel', 'Latch', 'Moss', 'Nori', 'Oar', 'Puck', 'Quill', 'Rue',
  'Sprocket', 'Tack', 'Ursa', 'Vale', 'Wick', 'Yarrow', 'Zinc', 'Bolt'];
export function addBot(bots: Bot[], ship: number | null, shore: number | null) {
  const id = bots.length;
  const suffix = Math.floor(id / NAMES.length);
  bots.push({ id, name: NAMES[id % NAMES.length] + (suffix ? '-' + (suffix + 1) : ''), ship, shore });
}

export function makeChart(players: Player[], chart: number, options: MatchOptions) {
  const sites: Site[] = [], ships: Ship[] = [], bots: Bot[] = [], edges: [number, number][] = [];
  const n = players.length, center = n * 3;
  for (let sector = 0; sector < n; sector++) {
    const slot = (sector - chart + 1 + n) % n;
    const home = sector * 3;
    sites.push({ id: home, kind: 'home', sector, name: 'Home ' + (sector + 1), owner: slot, gate: false },
      { id: home + 1, kind: 'yard', sector, name: 'Yard ' + (sector + 1), owner: slot, gate: false },
      { id: home + 2, kind: 'station', sector, name: 'Station ' + (sector + 1), owner: null, gate: false });
    edges.push([home, home + 1], [home, home + 2], [home + 1, home + 2], [home + 2, 3 * ((sector + 1) % n) + 1], [home + 2, center]);
  }
  sites.push({ id: center, kind: 'lighthouse', sector: null, name: 'Lighthouse', owner: null, gate: false });
  for (const { slot, name } of players) {
    ships.push({ slot, name, site: 3 * ((slot + chart - 1) % n), vp: 0, titanium: 2, energy: 2 });
    for (let b = 0; b < (options.bonusSeats?.includes(slot) ? 5 : 4); b++) addBot(bots, slot, null);
  }
  for (const site of sites.filter(isPort)) {
    addBot(bots, null, site.id);
    addBot(bots, null, site.id);
  }
  return { sites, ships, bots, edges };
}

export function isPort(site: Site | undefined): boolean { return site?.kind === 'yard' || site?.kind === 'station'; }
export function adjacent(edges: [number, number][], site: number): number[] {
  return edges.flatMap(([a, b]) => a === site ? [b] : b === site ? [a] : []);
}
export function beatFor(aboard: number, distance: number) { return 1 + distance + Math.max(0, 4 - aboard); }
