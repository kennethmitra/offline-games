import type { Player } from '../contract';
import { fnv1a } from '../state-hash';
import { adjacent, beatFor, CARDS, cardOrder, isPort, makeChart } from './chart';
import { stationPlan } from './crew';
import { hasCargo, resolveRound } from './resolve';
import type { Bot, CardId, ChartResult, MatchOptions, Objective, Order, Preview, Reading, RoundReport, Ship, Site } from './model';

export class NavalGame {
  round = 1; chart = 1; charts = 1; seed = 0; done = false;
  sites: Site[] = []; ships: Ship[] = []; bots: Bot[] = []; edges: [number, number][] = [];
  reports: RoundReport[] = []; results: ChartResult[] = [];
  private roster: Player[] = [];
  private options: MatchOptions = {};
  private deck: CardId[] = [];
  private sightings: (Reading | null)[][] = [];

  get turn() { return (this.chart - 1) * 8 + this.round; }
  get totals() { return this.roster.map(p => this.results.reduce((sum, result) => sum + result.scores[p.slot], 0)); }
  reset() {
    this.round = this.chart = this.charts = 1; this.seed = 0; this.done = false;
    this.sites = []; this.ships = []; this.bots = []; this.edges = [];
    this.reports = []; this.results = []; this.roster = []; this.deck = []; this.sightings = []; this.options = {};
  }
  start(players: Player[], options: MatchOptions) {
    if (players.length < 3 || players.length > 6 || players.some((p, i) => p.slot !== i)) throw new Error('A table needs three to six captains.');
    this.reset();
    this.roster = players.map(({ slot, name }) => ({ slot, name }));
    this.seed = (options.seed ?? 0) >>> 0;
    this.charts = options.campaign ? 3 : 1;
    this.options = { bonusSeats: players.filter(p => options.bonusSeats?.includes(p.slot)).map(p => p.slot) };
    this.startChart();
  }
  renamePlayer(slot: number, name: string) {
    this.roster[slot].name = name;
    this.ships[slot].name = name;
  }
  private startChart() {
    this.round = 1;
    Object.assign(this, makeChart(this.roster, this.chart, this.options));
    this.deck = cardOrder(this.seed, this.chart);
    this.sightings = this.ships.map(() => this.ships.map(() => null));
    this.observe();
  }
  objective(offset = 0): Objective | null {
    const card = this.deck[this.round + offset - 2];
    return card ? CARDS[card] : null;
  }
  fleet(slot: number) { return this.bots.filter(b => b.ship === slot); }
  berths(site: number) { return this.bots.filter(b => b.shore === site); }
  crewPlan(slot: number, order: Order) { return stationPlan(this.fleet(slot), this.berths(this.ships[slot].site), order); }
  ports(slot: number) { return this.sites.filter(site => isPort(site) && site.owner === slot).length; }
  private connections(slot: number, site: number) {
    const base = adjacent(this.edges, site);
    const center = this.sites.length - 1;
    for (const yard of this.sites.filter(s => s.gate && s.owner === slot)) {
      if (site === yard.id) base.push(center);
      if (site === center) base.push(yard.id);
    }
    return base;
  }
  neighbors(slot: number, site: number) {
    return this.connections(slot, site).filter(i => this.sites[i].kind !== 'home' || this.sites[i].owner === slot);
  }
  routes(slot: number): number[][] {
    const routes: number[][] = [[]];
    for (const a of this.neighbors(slot, this.ships[slot].site)) {
      routes.push([a]);
      for (const b of this.neighbors(slot, a)) routes.push([a,b]);
    }
    return routes;
  }
  idle(_slot: number): Order { return { turn: this.turn, path: [], action: 'none', target: null, shore: null, build: 'none' }; }

  preview(slot: number, order: Order): Preview {
    const ship = this.ships[slot], warnings: string[] = [];
    const cost = Number(order.path.length === 2) + Number(order.action !== 'none');
    if (!ship) return { legal: false, cost, aboard: 0, beat: 0, completion: null, warnings: ['Unknown captain.'] };
    const site = this.sites[ship.site], before = this.fleet(slot).length, berths = this.berths(site.id).length;
    const aboard = order.shore === null ? before : before + berths - order.shore;
    const beat = beatFor(aboard, order.path.length);
    const destination = this.sites[order.path.at(-1) ?? ship.site];
    let legal = true;
    const invalid = (message: string) => { legal = false; warnings.push(message); };
    if (this.done || order.turn !== this.turn) invalid('This round is closed.');
    if (order.path.length > 2 || order.path.some((id, i) => !this.neighbors(slot, i ? order.path[i-1] : ship.site).includes(id)))
      invalid('Choose up to two connected routes. Other captains’ Homes are closed.');
    if (order.shore !== null && (!isPort(site) || site.owner !== slot || !Number.isInteger(order.shore) || order.shore < 0 || order.shore > 3 || aboard < 1))
      invalid('Transfer crew at your starting outpost. Keep one bot aboard and at most three ashore.');
    if (!['none','lift','jam'].includes(order.action) || !['none','gate','bot'].includes(order.build)) invalid('Choose a listed action and build.');
    if (order.action === 'jam' ? order.target === null || order.target === slot || !this.ships[order.target] : order.target !== null)
      invalid('Choose a rival for your Jam.');
    if (cost > ship.energy) invalid('You need more energy to give those orders.');
    let completion: number | null = order.action === 'none' ? null : beat;
    if (order.action === 'lift' && destination) {
      if (isPort(destination) && destination.owner !== slot) {
        if (destination.owner !== null) completion = beat + this.berths(destination.id).length;
      } else if (destination.kind === 'lighthouse') {
        const card = this.objective();
        if (!card || !['last','beacon','lens'].includes(card.id)) warnings.push('A Lighthouse Lift cannot score this objective.');
        else if (!hasCargo({ ...ship, energy: ship.energy - cost }, card)) warnings.push('The Lighthouse delivery needs more cargo after paying for your orders.');
      } else warnings.push('There is nothing to capture or score with a Lift here.');
    }
    if (completion !== null && completion > 4) warnings.push(`Too slow. This action needs beat ${completion}, after the round ends.`);
    if (order.build !== 'none' && destination && (destination.kind === 'lighthouse' || order.build === 'gate' && (destination.kind !== 'yard' || destination.gate)))
      warnings.push('This build cannot finish at the chosen site.');
    return { legal, cost, aboard, beat, completion, warnings };
  }

  suggest(slot: number): Order {
    const ship = this.ships[slot], card = this.objective();
    const order = this.idle(slot);
    const routes = this.routes(slot).sort((a,b) => a.length - b.length);
    const target = (path: number[]) => this.sites[path.at(-1) ?? ship.site];
    const lighthouse = card && ['beacon','lens','last'].includes(card.id);
    let path = lighthouse ? routes.find(p => target(p).kind === 'lighthouse' &&
      this.preview(slot, { ...order, path:p, action:'lift' }).warnings.length === 0) : undefined;
    path ??= routes.find(p => isPort(target(p)) && target(p).owner !== slot &&
      this.preview(slot, { ...order, path:p, action:'lift' }).warnings.length === 0);
    if (path) return { ...order, path, action:'lift' };
    if (isPort(this.sites[ship.site]) && this.sites[ship.site].owner === slot && ship.titanium >= 3) order.build = 'bot';
    return order;
  }

  reading(viewer: number, target: number): Reading | null {
    const last = this.sightings[viewer]?.[target];
    return last ? { ...last } : null;
  }
  private observe() {
    for (const viewer of this.ships) for (const rival of this.ships) {
      const current = rival.site === viewer.site || this.connections(viewer.slot, viewer.site).includes(rival.site);
      const last = this.sightings[viewer.slot][rival.slot];
      if (!current) { if (last) last.current = false; continue; }
      const aboard = this.fleet(rival.slot).length;
      const boardable = this.sites[rival.site].owner === rival.slot ? this.berths(rival.site).length : 0;
      this.sightings[viewer.slot][rival.slot] = { current, round:this.round, aboard, titanium:rival.titanium,
        energy:rival.energy, bestBeat:beatFor(aboard + boardable, 0) };
    }
  }
  ranks() {
    return this.ships.map(s => s.slot).sort((a,b) => this.ships[b].vp - this.ships[a].vp || this.ports(b)-this.ports(a) || a-b);
  }
  winners() {
    if (!this.done) return [];
    if (this.charts === 1) return this.results[0].winners.slice();
    const totals = this.totals, best = Math.max(...totals);
    return this.ships.filter(s => totals[s.slot] === best).map(s => s.slot);
  }
  reveal(orders: readonly Order[]): boolean {
    if (orders.length !== this.ships.length || !orders.length || orders.some((o, slot) => !this.preview(slot, o).legal)) return false;
    const report: RoundReport = { turn:this.turn, chart:this.chart, round:this.round, card:this.objective(),
      startSites:this.ships.map(s => s.site), orders:orders.map(o => ({ turn:o.turn, path:[...o.path], action:o.action, target:o.target, shore:o.shore, build:o.build })),
      events:[], scored:[], chartResult:null };
    resolveRound(this, orders, report);
    this.reports.push(report);
    this.observe();
    if (this.round === 8) {
      const rank = this.ranks(), first = this.ships[rank[0]];
      report.chartResult = { chart:this.chart, scores:this.ships.map(s => s.vp), outposts:this.ships.map(s => this.ports(s.slot)),
        winners:rank.filter(slot => this.ships[slot].vp === first.vp && this.ports(slot) === this.ports(first.slot)) };
      this.results.push(report.chartResult);
      if (this.chart === this.charts) this.done = true;
      else { this.chart++; this.startChart(); }
    } else {
      this.round++;
      const scores = this.ships.map(s => s.vp), low = Math.min(...scores);
      for (const ship of this.ships) {
        if (ship.energy === 0) ship.energy++;
        if (ship.vp === low && Math.max(...scores) > low) ship.energy++;
      }
      this.observe();
    }
    return true;
  }
  hash() {
    const state = [this.turn, this.seed, this.charts, this.options, this.done, this.sites, this.ships, this.bots, this.deck, this.results, this.sightings];
    return fnv1a(new TextEncoder().encode(JSON.stringify(state)));
  }
}
