import { expect, it } from 'vitest';
import { adjacent, campaignCourse, cardOrder, chartEdges, isStrait } from '../src/games/naval/chart';
import { NavalGame } from '../src/games/naval/game';
import {
  CAPTAINS,
  CHART_IDS,
  HULLS,
  MODULE_IDS,
  ROOMS,
  SLOTS,
  type CardId,
  type MatchOptions,
  type Order,
} from '../src/games/naval/model';
import {
  decodeConfig,
  decodeOrder,
  encodeConfig,
  encodeOrder,
  NavalAdapter,
} from '../src/games/naval/orders';
import { MODULES } from '../src/games/naval/systems';

function match(options: MatchOptions = {}) {
  const game = new NavalGame();
  game.start(
    CAPTAINS.map((name, slot) => ({ slot, name })),
    { chartId: 'open', seed: 72, ...options },
  );
  return game;
}
function play(g: NavalGame, changes: Partial<Order>[] = []) {
  expect(g.reveal(g.ships.map((s) => ({ ...g.idle(s.slot), ...changes[s.slot] })))).toBe(true);
  return g.reports.at(-1)!;
}
function atCard(card: CardId, options: MatchOptions = {}) {
  const g = match(options);
  while (g.objective()?.id !== card) play(g);
  for (const s of g.ships) {
    s.energy = 6;
    s.titanium = 6;
    s.deck = [null, null, null];
    s.vp = 0;
  }
  return g;
}

it('opens with four aboard, gives the handicap to the Yard, and produces into a moving ship', () => {
  const g = match({ bonusSeats: [1], hulls: [...HULLS] });
  expect(g.ships.map((s) => s.deck)).toEqual([
    [null, null, 'armor'],
    ['turbine', null, null],
    [null, 'crane', null],
    ['smelter', null, null],
  ]);
  expect(g.fleet(1)).toHaveLength(4);
  expect(g.berths(4)).toHaveLength(3);
  expect(g.objective()).toBeNull();
  expect(g.objective(1)?.vp).toBe(2);
  const ids = g.berths(2).map((b) => b.id);
  play(g, [{ path: [2], lift: true }]);
  expect(g.ships[0]).toMatchObject({ site: 2, titanium: 4, energy: 3 });
  expect(g.berths(2).map((b) => b.id)).toEqual(ids);
  play(g, [{ shore: 1, path: [12] }]);
  expect(g.fleet(0)).toHaveLength(5);
  expect(g.ships[0].energy).toBe(4);
  expect(g.preview(1, { ...g.idle(1), shore: 0 }).legal).toBe(false);
  expect(g.neighbors(1, 1)).not.toContain(0);
});

it.each(CHART_IDS.filter(id=>id!=='tern'))(
  '%s has rotationally equivalent sectors, a reachable center and the specified straits',
  (chartId) => {
    const n = CAPTAINS.length;
    const g = match({ chartId }),
      center = n * 3,
      rotate = (id: number) => (id === center ? center : (id + 3) % center);
    expect(g.sites).toHaveLength(center + 1);
    expect(new Set(g.edges.map(([a, b]) => [a, b].sort().join(','))).size).toBe(g.edges.length);
    for (const [a, b] of g.edges) expect(adjacent(g.edges, rotate(a))).toContain(rotate(b));
    expect(adjacent(g.edges, center)).toHaveLength(n * (chartId === 'wide' ? 2 : 1));
    expect(g.edges.filter(([a, b]) => isStrait(g.sites, a, b))).toHaveLength(
      n * (chartId === 'lanes' ? 2 : 1),
    );
    for (const site of g.sites.filter((s) => s.kind === 'yard' || s.kind === 'station'))
      expect(adjacent(g.edges, site.id).length).toBeGreaterThanOrEqual(3);
    for (const s of g.ships) {
      const dist = new Map([[s.site, 0]]),
        queue = [s.site];
      for (let i = 0; i < queue.length; i++)
        for (const next of adjacent(g.edges, queue[i]))
          if (!dist.has(next)) {
            dist.set(next, dist.get(queue[i])! + 1);
            queue.push(next);
          }
      expect(dist.get(center)).toBe(2);
      expect(Math.max(...dist.values())).toBeLessThanOrEqual(4);
    }
  },
);

it('orders Boost, Lift and Fire independently, rejects broken rooms, and previews per-room timing', () => {
  const g = match({ hulls: ['cutter'] });
  g.ships[0].energy = 3;
  const o: Order = { ...g.idle(0), path: [2, 12], lift: true, fire: { target: 1, room: 'winch' } };
  expect(g.preview(0, o)).toMatchObject({ legal: true, cost: 3, beat: 2, gunBeat: 2, winchBeat: 2 });
  g.ships[0].deck[2] = 'bunks';
  expect(g.preview(0, o)).toMatchObject({ gunBeat: 1, winchBeat: 1 });
  for (const r of ROOMS) {
    g.ships[0].broken = [r];
    expect(g.preview(0, o).legal).toBe(false);
  }
  g.ships[0].broken = [];
  g.ships[0].energy = 2;
  expect(g.preview(0, o).legal).toBe(false);
  expect(g.preview(0, { ...g.idle(0), path: [2, 3] }).legal).toBe(false);
});

it('lets a neighboring Cutter contest the home-sector Station on the opening beat', () => {
  const g = match({ hulls: ['gunboat', 'cutter'] });
  const challenger = { ...g.idle(1), path: [4, 2], lift: true };
  expect(g.preview(1, challenger)).toMatchObject({ legal: true, cost: 2, completion: 2 });
  const report = play(g, [{ path: [2], lift: true }, challenger]);
  expect(g.sites[2].owner).toBe(null);
  expect(report.events.some((e) => e.kind === 'tie' && e.site === 2 && e.beat === 2)).toBe(true);
});

it('fires before same-beat lifts, returns once and uses a prepaid later shot without charging again', () => {
  const g = atCard('beacon');
  g.ships[0].site = 2;
  g.ships[1].site = 12;
  const r = play(g, [
    { path: [12], lift: true, fire: { target: 2, room: 'engine' } },
    { lift: true, fire: { target: 0, room: 'winch' } },
  ]);
  expect(r.scored).toEqual([1]);
  expect(r.events.filter((e) => e.kind === 'return')).toHaveLength(1);
  expect(r.events.some((e) => e.kind === 'return' && e.actor === 0 && e.beat === 1)).toBe(true);
  expect(r.events.some((e) => e.kind === 'fire' && e.actor === 0)).toBe(false);
  expect(g.ships[0].energy).toBe(4);
  expect(g.ships[0].titanium).toBe(7);
  expect(g.ships[1].titanium).toBe(7);
});

it('lands simultaneous shots together, answers all attackers once, and blocks one hit per plate', () => {
  const g = atCard('broadside');
  for (const s of g.ships) s.site = 12;
  g.ships[0].deck[2] = 'armor';
  const r = play(g, [
    {},
    { fire: { target: 0, room: 'winch' } },
    { fire: { target: 0, room: 'winch' } },
    { fire: { target: 0, room: 'engine' } },
  ]);
  expect(r.events.filter((e) => e.kind === 'return').map((e) => e.actor)).toEqual([0, 0, 0]);
  expect(g.ships[0].energy).toBe(5);
  expect(r.events.filter((e) => e.text.includes('armor stopped'))).toHaveLength(1);
  expect(r.scored).toEqual([2, 3]);
  const h = atCard('broadside');
  h.ships[0].site = h.ships[1].site = 12;
  const both = play(h, [{ fire: { target: 1, room: 'guns' } }, { fire: { target: 0, room: 'guns' } }]);
  expect(both.scored).toEqual([0, 1]);
  expect(both.events.some((e) => e.kind === 'return')).toBe(false);
});

it('allows a return volley with an empty Hold, and charges exactly once for a prepaid reply at zero', () => {
  for (const prepay of [false, true]) {
    const g = atCard('broadside');
    g.ships[0].site = 2;
    g.ships[1].site = 12;
    g.ships[0].energy = Number(prepay);
    const report = play(g, [
      { path: [12], fire: prepay ? { target: 1, room: 'engine' } : null },
      { fire: { target: 0, room: 'winch' } },
    ]);
    expect(report.events.filter((e) => e.actor === 0 && e.kind === 'return')).toHaveLength(1);
    expect(report.events.filter((e) => e.actor === 0 && e.kind === 'fire')).toHaveLength(0);
    expect(g.ships[0].energy).toBe(1); // Empty Hold receives one when the next round starts.
  }
});

it('fires a Rangefinder from Home and protects the harbor from aimed shots and return fire', () => {
  const g = atCard('broadside');
  g.ships[0].site = 0;
  g.ships[1].site = 1;
  g.ships[2].site = 2;
  for (const ship of g.ships) ship.deck[2] = 'rangefinder';
  const report = play(g, [
    { fire: { target: 1, room: 'engine' } },
    {},
    { fire: { target: 0, room: 'winch' } },
  ]);
  expect(report.scored).toEqual([0]);
  expect(report.events.some((e) => e.kind === 'return')).toBe(false);
  expect(report.events.some((e) => e.kind === 'damage' && e.actor === 0)).toBe(false);
});

it('requires the full four-seat roster before starting', () => {
  for (const size of [0, 2, 3, 5, 6]) {
    const roster = Array.from({ length: size }, (_, slot) => ({ slot, name: 'Captain ' + slot }));
    expect(() => new NavalGame().start(roster, {})).toThrow(/four/);
  }
});

it('splits simultaneous last-hit salvage and keeps indivisible cargo aboard the towed ship', () => {
  const g = atCard('broadside');
  for (const ship of g.ships) ship.site = 12;
  const victim = g.ships[0];
  victim.broken = ['guns'];
  victim.titanium = 7;
  victim.energy = 9;
  const report = play(g, [
    {},
    { fire: { target: 0, room: 'winch' } },
    { fire: { target: 0, room: 'engine' } },
  ]);
  expect(report.scored).toEqual([1, 2]);
  expect(victim).toMatchObject({ site: 0, titanium: 7, energy: 5, broken: [] });
  for (const ship of g.ships.slice(1, 3)) expect(ship).toMatchObject({ titanium: 9, energy: 7 });
});

it('carries unfinished damage, repairs free at Home or beside a workshop, and salvages pre-production cargo on a tow', () => {
  const g = atCard('broadside');
  g.ships[0].site = g.ships[1].site = 12;
  g.ships[0].broken = ['engine', 'winch'];
  g.ships[0].energy = 7;
  g.ships[0].titanium = 5;
  const deck = [...g.ships[0].deck];
  play(g, [{}, { fire: { target: 0, room: 'guns' } }]);
  expect(g.ships[0]).toMatchObject({ site: 0, broken: [], deck, titanium: 5, energy: 4 });
  expect(g.ships[1]).toMatchObject({ energy: 8, titanium: 10 });
  const h = match();
  const s = h.ships[0];
  s.site = 2;
  s.titanium = 0;
  s.broken = ['engine', 'winch'];
  h.sites[1].owner = null;
  s.deck[1] = 'workshop';
  play(h);
  expect(s.broken).toEqual(['engine']);
  s.site = 0;
  play(h);
  expect(s.broken).toEqual([]);
});

it('uses capacitors before ordinary rooms, ties matching capacitors, and pays only qualifying earliest deliveries immediately', () => {
  const g = atCard('lens');
  for (const s of g.ships) s.site = 12;
  g.ships[0].deck[1] = 'capacitor';
  g.ships[2].deck[1] = 'capacitor';
  const r = play(g, [{ lift: true }, { lift: true, fire: { target: 0, room: 'winch' } }, { lift: true }]);
  expect(r.scored).toEqual([0, 2]);
  expect(g.ships[2].titanium).toBe(6); // 6 - 2 on the lift + 2 from the Yard.
  const h = atCard('last');
  h.ships[0].site = h.ships[1].site = 12;
  h.ships[0].energy = 1;
  expect(play(h, [{ lift: true }, { lift: true }]).scored).toEqual([1]);
  expect(h.ships[1].vp).toBe(10);
  expect(h.ships[1].energy).toBe(4);
});

it('rangefinders change both directions independently and a heavy crane reduces defending berths', () => {
  const g = atCard('broadside');
  g.ships[0].site = 2;
  g.ships[1].site = 12;
  g.ships[0].deck[2] = 'rangefinder';
  expect(play(g, [{ fire: { target: 1, room: 'engine' } }]).events.some((e) => e.kind === 'return')).toBe(
    false,
  );
  g.ships[1].deck[2] = 'rangefinder';
  expect(play(g, [{ fire: { target: 1, room: 'engine' } }]).events.some((e) => e.kind === 'return')).toBe(
    true,
  );
  const h = atCard('raid');
  h.ships[0].site = 2;
  h.ships[0].deck[1] = 'crane';
  const bots = h.berths(4).map((b) => b.id);
  expect(h.preview(0, { ...h.idle(0), lift: true, path: [4] }).completion).toBe(3);
  expect(play(h, [{ lift: true, path: [4] }]).scored).toEqual([0]);
  expect(h.fleet(1).map((b) => b.id)).toEqual(expect.arrayContaining(bots));
});

it('scores every cross-sector strait, and Shipyard only after a paid module build, including replacements', () => {
  const g = atCard('strait', { chartId: 'lanes' });
  for (const p of g.sites.filter((s) => s.kind === 'yard')) p.owner = null;
  g.sites[2].owner = g.sites[5].owner = 2;
  expect(play(g).scored).toEqual([2]);
  const h = atCard('shipyard');
  h.ships[0].deck[2] = 'armor';
  h.ships[0].titanium = 1;
  h.ships[2].site = 12;
  const r = play(h, [
    { build: { module: 'rangefinder', slot: 'fore' } },
    { build: 'bot' },
    { build: { module: 'armor', slot: 'mid' } },
  ]);
  expect(r.scored).toEqual([0]);
  expect(h.ships[0].deck[2]).toBe('rangefinder');
  expect(h.ships[0].titanium).toBe(0);
  expect(h.fleet(1)).toHaveLength(5);
  h.ships[1].deck[0] = 'smelter';
  h.ships[1].energy = 4;
  const titanium = h.ships[1].titanium;
  play(h);
  expect(h.ships[1]).toMatchObject({ energy: 2, titanium: titanium + 3 });
});

it('keeps snapshots of modules, crew and damage in dated sightings and preserves all equal chart winners', () => {
  const g = match();
  expect(g.reading(0, 1)).toBeNull();
  play(g, [{ path: [2] }, { path: [4], build: { slot: 'aft', module: 'turbine' } }]);
  const reading = g.reading(0, 1)!;
  expect(reading).toMatchObject({ current: true, deck: ['turbine', null, 'armor'] });
  play(g, [{ path: [0] }, { path: [3], build: { slot: 'aft', module: 'workshop' } }]);
  expect(g.reading(0, 1)).toEqual({ ...reading, current: false });
  const h = match({ campaign: true, course: ['lanes', 'reef'] });
  for (const [index, id] of ['tern', 'lanes', 'reef'].entries()) {
    expect(h.chartId).toBe(id);
    expect(h.ships[0].site).toBe(3 * index);
    expect(h.edges).toEqual(chartEdges(4, h.chartId));
    for (let j = 0; j < 8; j++) play(h);
  }
  expect(h.winners()).toEqual([0, 1, 2, 3]);
  expect(h.totals).toEqual([0, 0, 0, 0]);
  expect(new Set(campaignCourse(123)).size).toBe(2);
});

it('packs all combinations of fitted modules, rooms and captains in four bytes and rejects invalid turns atomically', () => {
  const g = match(),
    adapter = new NavalAdapter(g),
    cfg = {
      seed: 0xf3124567,
      campaign: true,
      bonusSeats: [0, 3],
      course: ['lanes', 'reef'] as MatchOptions['course'],
      hulls: [...HULLS] as MatchOptions['hulls'],
    };
  const bytes = encodeConfig(cfg);
  expect(bytes).toHaveLength(9);
  expect(decodeConfig(bytes)).toMatchObject(cfg);
  adapter.start(g.ships, bytes);
  for (const [target] of g.ships.entries())
    for (const room of ROOMS)
      for (const id of MODULE_IDS)
        for (const slot of SLOTS) {
          const o: Order = {
            turn: 24,
            path: [25, 26],
            lift: true,
            fire: { target, room },
            shore: 3,
            build: { slot, module: id },
          };
          const wire = encodeOrder(o);
          expect(wire).toHaveLength(4);
          expect(decodeOrder(wire)).toEqual(MODULES[id].fits.includes(slot) ? o : null);
        }
  const before = g.hash();
  expect(g.reveal(g.ships.map((s) => ({ ...g.idle(s.slot), turn: 25 })))).toBe(false);
  expect(g.hash()).toBe(before);
  expect(decodeOrder(Uint8Array.of(1, 255, 255, 255))).toBeNull();
  expect(cardOrder(1, 1)).toHaveLength(7);
});

it('draws only the missing campaign charts and starts identical local and wire games', () => {
  for (const seed of [0, 5, 72, 2345]) {
    const course = campaignCourse(seed, ['lanes']);
    expect(course[0]).toBe('lanes');
    expect(['open', 'reef', 'wide']).toContain(course[1]);
    for (const config of [{ seed, chartId:'tern' as const }, { seed, campaign: true, course: ['lanes'] as MatchOptions['course'] }]) {
      expect(match(config).hash()).toBe(match(decodeConfig(encodeConfig(config))).hash());
    }
  }
  expect(() => campaignCourse(4, ['reef', 'reef'])).toThrow();
});
