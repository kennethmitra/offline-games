import type { NavalGame } from './game';
import type { Build, Order, Room } from './model';
import { isPort, isStrait, productionPerBot } from './chart';
import { finishBeat, gunAndWinchBeats, hasCargo, inGunRange, lightCard } from './combat';
import { SLOTS } from './model';
import { ternPriority } from './tern';
import { buildCost } from './systems';

/** Evaluate public positions and this captain’s last readings. */
export function suggestOrder(g: NavalGame, slot: number): Order {
  const ship = g.ships[slot],
    idle = g.idle(slot),
    n = g.ships.length,
    center = g.sites.length - 1;
  const home = g.sites.find((s) => s.kind === 'home' && s.owner === slot)!.id;
  const regional = g.chartId === 'tern';
  // Spread equally accessible openings around the table. The voyage seed rotates
  // these recommendations between flags; all captains can still order any course.
  const rotation = Math.imul(g.seed, 0x9e3779b1) >>> 30;
  const style = (rotation + (g.seed % 2 ? slot : n - slot)) % n;
  if (g.round === 1) {
    const next = g.objective(1);
    if (regional && (style === 0 || style === 1)) {
      const rush = lightCard(next);
      if (rush || next?.id === 'strait' || (style === 0 && next?.id === 'raid')) {
        const kind = style === 0 ? 'station' : 'yard';
        const path = g
          .routes(slot)
          .find(
            (route) =>
              route.length === 2 &&
              g.sites[route[1]].region === 'frontier' &&
              g.sites[route[1]].kind === kind,
          );
        if (path) return { ...idle, path, lift: !rush };
      }
    }
    const expansion = regional && style === 2 && next?.id === 'shipyard';
    return { ...idle, path: [expansion ? 12 + g.sites[home].sector! : home + 2], lift: true };
  }
  const distances = regional ? g.distancesTo(slot, center) : [];
  const sector = g.sites[home].sector!;
  const relative = (id: number) => {
    if (id === center) return center;
    if (regional) return (ternPriority(id, sector) + (g.seed % center) + style * 5) % center;
    return (id - home + center) % center;
  };
  const routes = g
    .routes(slot)
    .sort(
      (a, b) =>
        a.length - b.length ||
        relative(a.at(-1) ?? ship.site) - relative(b.at(-1) ?? ship.site) ||
        relative(a[0] ?? ship.site) - relative(b[0] ?? ship.site),
    );
  const seen = new Set<number>(),
    card = g.objective(),
    next = g.objective(1),
    current = g.sites[ship.site],
    crew = g.fleet(slot).length;
  let shore: number | null = null,
    aboard = crew;
  if (regional && isPort(current) && current.owner === slot) {
    const berths = g.berths(current.id).length;
    // Retain a working crew. Bring one reserve from a sheltered Station for the frontier.
    if (current.region === 'frontier' && berths < 2 && crew > 3)
      shore = Math.min(2, berths + Math.max(1, crew - 4));
    else if (current.region === 'sheltered' && current.kind === 'station' && berths > 1 && crew < 5)
      shore = berths - 1;
    if (shore !== null) aboard = crew + berths - shore;
  }
  const energyIncome = regional
    ? g.sites.reduce((sum, site) => {
        if (site.kind !== 'station' || site.owner !== slot) return sum;
        return (
          sum +
          productionPerBot(site) *
            (site.id === current.id && shore !== null ? shore : g.berths(site.id).length)
        );
      }, 0)
    : 0;
  const rivalPriority = (target: number) =>
    regional ? ternPriority(3 * ((target + g.chart - 1) % n), sector) : (target - slot + n) % n;
  const rivals = g.ships
    .filter((s) => s.slot !== slot)
    .sort((a, b) => b.vp - a.vp || rivalPriority(a.slot) - rivalPriority(b.slot));
  let best = idle,
    top = -Infinity;
  for (const path of routes) {
    const id = path.at(-1) ?? ship.site;
    if (seen.has(id)) continue;
    seen.add(id);
    if (path.length === 2 && (ship.energy < 1 || ship.broken.includes('engine'))) continue;
    const site = g.sites[id],
      move = Number(path.length === 2),
      time = gunAndWinchBeats(ship, aboard, path.length);
    const order: Order = { ...idle, path, shore };
    let value = -path.length * 0.6,
      energy = ship.energy - move;
    const canLift = energy > 0 && !ship.broken.includes('winch');
    const capture =
      canLift && isPort(site) && site.owner !== slot && finishBeat(g, ship, site, time.winchBeat) <= 4;
    const delivery =
      id === center &&
      lightCard(card) &&
      time.winchBeat <= 4 &&
      canLift &&
      hasCargo({ ...ship, energy: energy - 1 }, card);
    if (delivery || capture) {
      order.lift = true;
      energy--;
      if (delivery) value += 60 - time.winchBeat * 3;
      else {
        value +=
          10 -
          finishBeat(g, ship, site, time.winchBeat) +
          (site.kind === 'station' && (regional ? energyIncome < 2 : ship.energy < 3) ? 4 : 0);
        if (site.region === 'frontier') {
          value += g.round < 7 ? 4 : 1;
          if (site.kind === 'station' && energyIncome < 3 && g.round < 7) value += 4;
          if (card?.id === 'strait' || next?.id === 'strait') value += 3;
        }
        if (card?.id === 'raid' && site.owner !== null) value += 35;
        if (
          card?.id === 'strait' &&
          g.edges.some(
            ([a, b]) =>
              isStrait(g.sites, a, b) &&
              ((a === id && g.sites[b].owner === slot) || (b === id && g.sites[a].owner === slot)),
          )
        )
          value += 32;
      }
    }
    const target = rivals.find((r) => inGunRange(g, ship, id, r.site));
    if (
      target &&
      energy > 0 &&
      !ship.broken.includes('guns') &&
      time.gunBeat <= 4 &&
      !(delivery && card?.id === 'last' && energy < 2)
    ) {
      const reading = g.reading(slot, target.slot);
      let room: Room = lightCard(card) || isPort(site) ? 'winch' : 'guns';
      if (card?.id === 'broadside') room = reading?.deck[2] === 'armor' ? 'engine' : 'guns';
      if (reading?.current && reading.broken.includes(room))
        room = (['guns', 'winch', 'engine'] as const).find((r) => !reading.broken.includes(r)) ?? room;
      order.fire = { target: target.slot, room };
      value += card?.id === 'broadside' ? 38 - time.gunBeat * 2 : 3;
    }
    if (lightCard(next) && id === center) value += 12;
    if (regional) {
      const gain = distances[ship.site] - distances[id];
      if (lightCard(card)) value += gain * 8;
      else if (lightCard(next)) value += gain * (next?.id === 'last' ? 11 : 7);
      else if (g.round >= 3 && distances[id] < distances[home]) value += gain * 3;
    }
    if (regional && lightCard(next) && distances[id] <= 2) {
      const nextEnergy = energy - Number(order.fire !== null) + energyIncome;
      const needed = 1 + Number(next?.id === 'last') + Number(distances[id] === 2);
      if (nextEnergy >= needed) value += 5;
    }
    if (site.owner === slot || capture) {
      const plan: Build[] = [
        { slot: 'fore', module: 'bunks' },
        { slot: 'mid', module: 'capacitor' },
        { slot: 'aft', module: 'turbine' },
      ];
      const build = plan.find((b) => typeof b === 'object' && ship.deck[SLOTS.indexOf(b.slot)] !== b.module);
      if (regional && aboard < 4 && card?.id !== 'shipyard' && ship.titanium >= buildCost('bot')) {
        order.build = 'bot';
        value += 5;
      } else if (build && ship.titanium >= buildCost(build)) {
        order.build = build;
        value += card?.id === 'shipyard' ? 42 : 5;
      } else if (card?.id === 'shipyard' && ship.titanium >= 2) {
        order.build = { slot: 'fore', module: 'armor' };
        value += 42;
      }
    }
    if (id === home && ship.broken.length) value += ship.broken.length * 4;
    if (value > top) {
      best = order;
      top = value;
    }
  }
  return best;
}
