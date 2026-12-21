import type { Player } from '../contract';
import { fnv1a } from '../state-hash';
import { adjacent, campaignCourse, CARDS, cardOrder, isPort, makeChart } from './chart';
import { stationPlan } from './crew';
import { resolveRound } from './resolve';
import { finishBeat, gunAndWinchBeats, hasCargo, inGunRange, lightCard } from './combat';
import { activationCost, MODULES } from './systems';
import { suggestOrder } from './suggest';
import { CAPTAINS, DEFAULT_CHART, ROOMS, SLOTS } from './model';
import type {
  Bot,
  CardId,
  ChartId,
  ChartResult,
  MatchOptions,
  Objective,
  Order,
  Preview,
  Reading,
  RoundReport,
  Ship,
  Site,
} from './model';

export class NavalGame {
  round = 1;
  chart = 1;
  charts = 1;
  seed = 0;
  done = false;
  sites: Site[] = [];
  ships: Ship[] = [];
  bots: Bot[] = [];
  edges: [number, number][] = [];
  reports: RoundReport[] = [];
  results: ChartResult[] = [];
  private roster: Player[] = [];
  private options: MatchOptions = {};
  private deck: CardId[] = [];
  chartId: ChartId = DEFAULT_CHART;
  private connections: number[][] = [];
  private sightings: (Reading | null)[][] = [];

  get turn() {
    return (this.chart - 1) * 8 + this.round;
  }
  get totals() {
    return this.roster.map((p) => this.results.reduce((sum, result) => sum + result.scores[p.slot], 0));
  }
  reset() {
    this.round = this.chart = this.charts = 1;
    this.seed = 0;
    this.done = false;
    this.chartId = DEFAULT_CHART;
    this.connections = [];
    this.sites = [];
    this.ships = [];
    this.bots = [];
    this.edges = [];
    this.reports = [];
    this.results = [];
    this.roster = [];
    this.deck = [];
    this.sightings = [];
    this.options = {};
  }
  start(players: Player[], options: MatchOptions) {
    if (players.length !== CAPTAINS.length || players.some((p, i) => p.slot !== i))
      throw new Error('A table needs exactly four captains.');
    this.reset();
    this.roster = players.map(({ slot, name }) => ({ slot, name }));
    this.seed = (options.seed ?? 0) >>> 0;
    this.charts = options.campaign ? 3 : 1;
    this.options = {
      hulls: players.map((p) => options.hulls?.[p.slot] ?? 'gunboat'),
      chartId: options.campaign ? DEFAULT_CHART : (options.chartId ?? DEFAULT_CHART),
      course: options.campaign ? campaignCourse(this.seed, options.course) : undefined,
      bonusSeats: players.filter((p) => options.bonusSeats?.includes(p.slot)).map((p) => p.slot),
    };
    this.startChart();
  }
  renamePlayer(slot: number, name: string) {
    this.roster[slot].name = name;
    this.ships[slot].name = name;
  }
  private startChart() {
    this.round = 1;
    this.chartId =
      this.charts === 3
        ? this.chart === 1
          ? DEFAULT_CHART
          : this.options.course![this.chart - 2]
        : (this.options.chartId ?? DEFAULT_CHART);
    Object.assign(this, makeChart(this.roster, this.chart, this.options, this.chartId));
    this.connections = this.sites.map((s) => adjacent(this.edges, s.id));
    this.deck = cardOrder(this.seed, this.chart);
    this.sightings = this.ships.map(() => this.ships.map(() => null));
    this.observe();
  }
  objective(offset = 0): Objective | null {
    const card = this.deck[this.round + offset - 2];
    return card ? { ...CARDS[card], vp: card === 'last' ? 10 : this.round + offset } : null;
  }
  fleet(slot: number) {
    return this.bots.filter((b) => b.ship === slot);
  }
  berths(site: number) {
    return this.bots.filter((b) => b.shore === site);
  }
  crewPlan(slot: number, order: Order) {
    return stationPlan(this.fleet(slot), this.berths(this.ships[slot].site), order);
  }
  ports(slot: number) {
    return this.sites.filter((site) => isPort(site) && site.owner === slot).length;
  }
  neighbors(slot: number, site: number) {
    return (this.connections[site] ?? []).filter(
      (i) => this.sites[i].kind !== 'home' || this.sites[i].owner === slot,
    );
  }
  distancesTo(slot: number, destination: number): number[] {
    const distances = this.sites.map(() => Infinity);
    const goal = this.sites[destination];
    if (!goal || (goal.kind === 'home' && goal.owner !== slot)) return distances;
    const queue = [destination];
    distances[destination] = 0;
    for (let i = 0; i < queue.length; i++) {
      const here = queue[i];
      for (const next of this.neighbors(slot, here)) {
        if (distances[next] !== Infinity) continue;
        distances[next] = distances[here] + 1;
        queue.push(next);
      }
    }
    return distances;
  }
  routes(slot: number): number[][] {
    const routes: number[][] = [[]];
    for (const a of this.neighbors(slot, this.ships[slot].site)) {
      routes.push([a]);
      for (const b of this.neighbors(slot, a)) routes.push([a, b]);
    }
    return routes;
  }
  idle(_slot: number): Order {
    return { turn: this.turn, path: [], lift: false, fire: null, shore: null, build: 'none' };
  }

  preview(slot: number, order: Order): Preview {
    const ship = this.ships[slot],
      warnings: string[] = [];
    const cost = activationCost(order);
    if (!ship)
      return {
        legal: false,
        cost,
        aboard: 0,
        beat: 0,
        gunBeat: 0,
        winchBeat: 0,
        completion: null,
        warnings: ['Unknown captain.'],
      };
    const site = this.sites[ship.site],
      before = this.fleet(slot).length,
      berths = this.berths(site.id).length;
    const aboard = order.shore === null ? before : before + berths - order.shore;
    const timing = gunAndWinchBeats(ship, aboard, order.path.length),
      dest = this.sites[order.path.at(-1) ?? ship.site];
    let legal = true;
    const invalid = (msg: string) => {
      legal = false;
      warnings.push(msg);
    };
    if (this.done || order.turn !== this.turn) invalid('This round is closed.');
    if (
      order.path.length > 2 ||
      order.path.some((id, i) => !this.neighbors(slot, i ? order.path[i - 1] : ship.site).includes(id))
    )
      invalid('Choose up to two connected routes. Other captains’ Homes are closed.');
    if (
      order.shore !== null &&
      (!isPort(site) ||
        site.owner !== slot ||
        !Number.isInteger(order.shore) ||
        order.shore < 0 ||
        order.shore > 3 ||
        aboard < 1)
    )
      invalid('Transfer at an owned outpost. Keep one bot aboard and up to three ashore.');
    if (order.path.length === 2 && ship.broken.includes('engine'))
      invalid('Repair the Engine before boosting.');
    if (order.lift && ship.broken.includes('winch')) invalid('Repair the Winch before lifting.');
    if (order.fire && ship.broken.includes('guns')) invalid('Repair the Guns before firing.');
    if (
      order.fire &&
      (!this.ships[order.fire.target] || order.fire.target === slot || !ROOMS.includes(order.fire.room))
    )
      invalid('Choose a rival and one of its rooms.');
    if (cost > ship.energy) invalid('You need more energy for these rooms.');
    if (
      order.build !== 'none' &&
      order.build !== 'bot' &&
      (!order.build ||
        typeof order.build !== 'object' ||
        !MODULES[order.build.module]?.fits.includes(order.build.slot) ||
        !SLOTS.includes(order.build.slot))
    )
      invalid('That module does not fit this deck slot.');
    const completion = order.lift && dest ? finishBeat(this, ship, dest, timing.winchBeat) : null;
    if (order.lift && dest) {
      if (dest.kind === 'lighthouse') {
        const card = this.objective();
        if (!lightCard(card)) warnings.push('A Lighthouse Lift cannot score this card.');
        else if (!hasCargo({ ...ship, energy: ship.energy - cost }, card))
          warnings.push('Keep enough delivery cargo after activating your rooms.');
      } else if (!isPort(dest) || dest.owner === slot) warnings.push('There is nothing to capture here.');
      if (completion !== null && completion > 4)
        warnings.push('The Lift needs beat ' + completion + '. The round ends at four.');
    }
    if (order.fire && dest && this.ships[order.fire.target]) {
      if (this.sites[this.ships[order.fire.target].site].kind === 'home')
        warnings.push('A ship at Home is protected. Your target must sail out and finish in range.');
      else if (!inGunRange(this, ship, dest.id, this.ships[order.fire.target].site))
        warnings.push('Your target must sail into gun range for this shot to land.');
      if (timing.gunBeat > 4) warnings.push('Your Guns are too slow to fire this round.');
    }
    if (order.build !== 'none' && dest && dest.owner !== slot && !(order.lift && isPort(dest)))
      warnings.push('Finish at a site you own to build.');
    return { legal, cost, aboard, ...timing, completion, warnings };
  }
  suggest(slot: number): Order {
    return suggestOrder(this, slot);
  }

  reading(viewer: number, target: number): Reading | null {
    const last = this.sightings[viewer]?.[target];
    return last ? { ...last, deck: [...last.deck], broken: [...last.broken] } : null;
  }
  private observe() {
    for (const viewer of this.ships)
      for (const rival of this.ships) {
        const current = rival.site === viewer.site || this.connections[viewer.site].includes(rival.site);
        const last = this.sightings[viewer.slot][rival.slot];
        if (!current) {
          if (last) last.current = false;
          continue;
        }
        const aboard = this.fleet(rival.slot).length;
        const boardable = this.sites[rival.site].owner === rival.slot ? this.berths(rival.site).length : 0;
        const timing = gunAndWinchBeats(rival, aboard + boardable, 0);
        this.sightings[viewer.slot][rival.slot] = {
          current,
          round: this.round,
          aboard,
          titanium: rival.titanium,
          energy: rival.energy,
          bestBeat: timing.winchBeat,
          bestGunBeat: timing.gunBeat,
          hull: rival.hull,
          deck: [...rival.deck],
          broken: [...rival.broken],
        };
      }
  }
  ranks() {
    return this.ships
      .map((s) => s.slot)
      .sort((a, b) => this.ships[b].vp - this.ships[a].vp || this.ports(b) - this.ports(a) || a - b);
  }
  winners() {
    if (!this.done) return [];
    if (this.charts === 1) return this.results[0].winners.slice();
    const totals = this.totals,
      best = Math.max(...totals);
    return this.ships.filter((s) => totals[s.slot] === best).map((s) => s.slot);
  }
  reveal(orders: readonly Order[]): boolean {
    if (
      orders.length !== this.ships.length ||
      !orders.length ||
      orders.some((o, slot) => !this.preview(slot, o).legal)
    )
      return false;
    const report: RoundReport = {
      turn: this.turn,
      chart: this.chart,
      round: this.round,
      chartId: this.chartId,
      card: this.objective(),
      startSites: this.ships.map((s) => s.site),
      endSites: [],
      orders: orders.map((o) => ({
        ...o,
        path: [...o.path],
        fire: o.fire ? { ...o.fire } : null,
        build: typeof o.build === 'object' ? { ...o.build } : o.build,
      })),
      events: [],
      scored: [],
      chartResult: null,
    };
    resolveRound(this, orders, report);
    report.endSites = this.ships.map((s) => s.site);
    this.reports.push(report);
    this.observe();
    if (this.round === 8) {
      const rank = this.ranks(),
        first = this.ships[rank[0]];
      report.chartResult = {
        chart: this.chart,
        scores: this.ships.map((s) => s.vp),
        outposts: this.ships.map((s) => this.ports(s.slot)),
        winners: rank.filter(
          (slot) => this.ships[slot].vp === first.vp && this.ports(slot) === this.ports(first.slot),
        ),
      };
      this.results.push(report.chartResult);
      if (this.chart === this.charts) this.done = true;
      else {
        this.chart++;
        this.startChart();
      }
    } else {
      this.round++;
      for (const ship of this.ships) if (ship.energy === 0) ship.energy++;
      this.observe();
    }
    return true;
  }
  hash() {
    const state = [
      this.turn,
      this.seed,
      this.charts,
      this.options,
      this.chartId,
      this.done,
      this.sites.map(site => [site.id, site.kind, site.sector, site.owner, site.region ?? null]),
      this.ships,
      this.bots,
      this.deck,
      this.results,
      this.sightings,
    ];
    return fnv1a(new TextEncoder().encode(JSON.stringify(state)));
  }
}
