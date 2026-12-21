import { expect, it } from 'vitest';
import { isPort, isStrait, productionPerBot } from '../src/games/naval/chart';
import { NavalGame } from '../src/games/naval/game';
import { CAPTAINS, CHART_IDS, type MatchOptions, type Order } from '../src/games/naval/model';
import {
  decodeConfig,
  decodeOrder,
  encodeConfig,
  encodeOrder,
  NavalAdapter,
} from '../src/games/naval/orders';

function voyage(options: MatchOptions = {}) {
  const game = new NavalGame();
  game.start(
    CAPTAINS.map((name, slot) => ({ slot, name })),
    { seed: 26, ...options },
  );
  return game;
}
function play(g: NavalGame, orders: Partial<Order>[] = []) {
  expect(g.reveal(g.ships.map((s) => ({ ...g.idle(s.slot), ...orders[s.slot] })))).toBe(true);
  return g.reports.at(-1)!;
}

it('gives every bay three sheltered ports and equal access to one frontier of each resource', () => {
  const g = voyage();
  expect(g.chartId).toBe('tern');
  expect(g.sites).toHaveLength(27);
  expect(g.edges).toHaveLength(48);
  expect(new Set(g.edges.map(([a, b]) => [a, b].sort().join('-'))).size).toBe(48);
  expect(g.sites.filter(isPort)).toHaveLength(16);
  const light = g.sites.find((s) => s.kind === 'lighthouse')!,
    rich = g.sites.filter((s) => s.region === 'frontier');
  expect(rich).toHaveLength(4);
  expect(g.sites.filter((s) => s.kind === 'passage')).toHaveLength(6);
  expect(g.edges.filter(([a, b]) => isStrait(g.sites, a, b))).toHaveLength(4);
  for (const ship of g.ships) {
    const distances = g.distancesTo(ship.slot, ship.site),
      mine = g.sites[ship.site].sector;
    expect(distances[light.id]).toBe(4);
    expect(
      g.sites.filter((s) => s.sector === mine && s.region === 'sheltered').map((s) => distances[s.id]),
    ).toEqual([1, 1, 1]);
    const near = rich.filter((s) => distances[s.id] === 2);
    expect(near.map((s) => s.kind).sort()).toEqual(['station', 'yard']);
    for (const site of g.sites.filter((s) => s.sector !== mine && s.region === 'sheltered')) {
      expect(distances[site.id]).toBeGreaterThanOrEqual(site.startingBots === 1 ? 4 : 5);
      expect(Number.isFinite(distances[site.id])).toBe(true);
    }
    expect(g.sites.filter((s) => s.kind !== 'home').every((s) => Number.isFinite(distances[s.id]))).toBe(
      true,
    );
    expect(g.berths(ship.site + 1)).toHaveLength(2);
    expect(g.berths(ship.site + 2)).toHaveLength(2);
    expect(g.berths(12 + ship.slot)).toHaveLength(1);
  }
  for (const site of rich) {
    expect(g.ships.filter((s) => g.distancesTo(s.slot, s.site)[site.id] === 2)).toHaveLength(2);
    expect(g.berths(site.id)).toHaveLength(0);
    expect(productionPerBot(site)).toBe(2);
  }
});

it('lets all four captains build a producing region in either opening order', () => {
  for (const stationFirst of [true, false]) {
    const g = voyage();
    for (const first of [true, false]) {
      play(
        g,
        g.ships.map((s) => ({ path: [first === stationFirst ? 3 * s.slot + 2 : 12 + s.slot], lift: true })),
      );
      for (const s of g.ships) {
        if (first) {
          expect(s.titanium).toBe(stationFirst ? 4 : 5);
          expect(s.energy).toBe(stationFirst ? 4 : 2);
        } else {
          expect(s.titanium).toBe(stationFirst ? 7 : 8);
          expect(s.energy).toBe(stationFirst ? 5 : 3);
          expect(g.ports(s.slot)).toBe(3);
          expect(s.vp).toBe(0);
        }
      }
    }
    play(g);
    expect(g.ships[0]).toMatchObject({ titanium: stationFirst ? 10 : 11, energy: stationFirst ? 7 : 5 });
  }
});

it('lets neighbors race for an empty frontier, then crews earn and defend its double income', () => {
  const contested = voyage();
  const report = play(contested, [
    { path: [20, 16], lift: true },
    { path: [21, 16], lift: true },
  ]);
  expect(report.events.some((e) => e.kind === 'tie' && e.site === 16)).toBe(true);
  expect(contested.sites[16].owner).toBeNull();
  for (const port of [16, 19]) {
    const g = voyage(),
      resource = port === 16 ? 'titanium' : 'energy';
    play(g, [{ path: [20, port], lift: true }]);
    expect(g.sites[port].owner).toBe(0);
    expect(g.ships[0]).toMatchObject({ energy: 1, titanium: 4, vp: 0 });
    play(g, [{ shore: 2, path: [20] }]);
    expect(g.ships[0][resource]).toBe(port === 16 ? 10 : 5);
    expect(g.fleet(0)).toHaveLength(2);
    expect(g.berths(port)).toHaveLength(2);
    const neighbor = port === 16 ? 1 : 3;
    g.ships[neighbor].site = port === 16 ? 21 : 23;
    expect(g.preview(neighbor, { ...g.idle(neighbor), path: [port], lift: true }).completion).toBe(4);
    const orders = g.ships.map((s) => (s.slot === neighbor ? { path: [port], lift: true } : {}));
    play(g, orders);
    expect(g.sites[port].owner).toBe(neighbor);
    expect(g.berths(port)).toHaveLength(0);
    expect(g.fleet(0)).toHaveLength(4);
  }
});

it('makes the opening Lighthouse race possible for every hull, with an economic opportunity cost', () => {
  const g = voyage({ hulls: ['gunboat', 'cutter', 'tug', 'trader'] });
  while (g.objective(1)?.id !== 'beacon') {
    g.start(
      CAPTAINS.map((name, slot) => ({ name, slot })),
      { seed: g.seed + 1, hulls: ['gunboat', 'cutter', 'tug', 'trader'] },
    );
  }
  play(
    g,
    g.ships.map((s) => ({ path: [20 + s.slot, 16 + s.slot] })),
  );
  expect(g.ships.map((s) => s.energy)).toEqual([2, 2, 2, 2]);
  const report = play(
    g,
    g.ships.map((s) => ({ path: [s.slot < 2 ? 24 : 25, 26], lift: true })),
  );
  expect(report.scored.length).toBeGreaterThan(0);
  for (const s of g.ships) {
    expect(s.site).toBe(26);
    expect(g.ports(s.slot)).toBe(1);
  }
});

it('scores only the highlighted frontier straits and encodes every route and campaign course', () => {
  const g = voyage();
  while (g.objective()?.id !== 'strait') play(g);
  g.sites[12].owner = 0;
  g.sites[16].owner = g.sites[17].owner = 1;
  g.sites[18].owner = 2;
  const report = play(g);
  expect(report.scored).toEqual([1]);
  for (const [a, b] of g.edges) {
    const order = { ...g.idle(0), path: [a, b] };
    expect(encodeOrder(order)).toHaveLength(4);
    expect(decodeOrder(encodeOrder(order))).toEqual(order);
  }
  for (const chartId of CHART_IDS) expect(decodeConfig(encodeConfig({ chartId })).chartId).toBe(chartId);
  const compact = CHART_IDS.filter((id) => id !== 'tern');
  for (const first of compact)
    for (const second of compact.filter((id) => id !== first)) {
      const config = encodeConfig({ campaign: true, course: [first, second] });
      expect(config).toHaveLength(9);
      expect(decodeConfig(config)).toMatchObject({ chartId: 'tern', course: [first, second] });
    }
  const bad = encodeConfig({});
  bad[8] = 7;
  expect(() => decodeConfig(bad)).toThrow();
  const old = encodeConfig({});
  old[0] = 4;
  expect(() => decodeConfig(old)).toThrow();
  expect(
    new NavalAdapter(voyage({ chartId: 'open' })).validate(
      0,
      encodeOrder({ ...g.idle(0), turn: 1, path: [26] }),
    ),
  ).toBe(1);
});
