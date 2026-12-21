import { expect, it } from 'vitest';
import { beatFor, cardOrder } from '../src/games/naval/chart';
import { NavalGame } from '../src/games/naval/game';
import { CAPTAINS, type CardId, type Order } from '../src/games/naval/model';
import { decodeConfig, decodeOrder, encodeConfig, encodeOrder, NavalAdapter } from '../src/games/naval/orders';

function match(n = 4, seed = 72, campaign = false) {
  const game = new NavalGame();
  game.start(CAPTAINS.slice(0,n).map((name,slot) => ({slot,name})), { seed, campaign });
  return game;
}
function play(game: NavalGame, changes: Partial<Order>[] = []) {
  const inputs = game.ships.map(s => ({ ...game.idle(s.slot), ...changes[s.slot] }));
  expect(game.reveal(inputs)).toBe(true);
  return game.reports.at(-1)!;
}
function atCard(card: CardId) {
  const game = match(3);
  const index = cardOrder(game.seed, 1).indexOf(card);
  for (let r = 1; r < index + 2; r++) play(game);
  for (const s of game.ships) { s.vp = 0; s.titanium = s.energy = 5; }
  expect(game.objective()?.id).toBe(card);
  return game;
}

it('opens exactly like the rulebook and produces directly into ships even after sailing away', () => {
  const g = match();
  expect(g.objective()).toBeNull();
  expect(g.objective(1)?.vp).toBe(5);
  expect(g.ships.map(s => [s.site,s.energy,s.titanium,g.fleet(s.slot).length,g.ports(s.slot)])).toEqual(
    [[0,2,2,4,1],[3,2,2,4,1],[6,2,2,4,1],[9,2,2,4,1]]);
  const ids = g.berths(2).map(b => b.id);
  const report = play(g,[{path:[2],action:'lift'}, {path:[5,12]}]);
  expect(report.events.some(e => e.beat === 2 && e.text.includes('captured Station 1'))).toBe(true);
  expect(g.ships[0]).toMatchObject({site:2,energy:3,titanium:4,vp:0});
  expect(g.ships[1]).toMatchObject({site:12,energy:1,titanium:4});
  expect(g.berths(2).map(b => b.id)).toEqual(ids);
  expect(g.ships.reduce((sum,s) => sum+s.vp,0)).toBe(0);
});

it('implements every beat, three berths, paid failures and only transfers at departure', () => {
  for (const [i,row] of [[4,5,6],[3,4,5],[2,3,4],[1,2,3],[1,2,3]].entries())
    expect([0,1,2].map(legs => beatFor(i+1,legs))).toEqual(row);
  const g = match(3); g.ships[0].site = 1;
  expect(g.preview(0,{...g.idle(0),shore:4}).legal).toBe(false);
  expect(g.preview(1,{...g.idle(1),shore:0}).legal).toBe(false);
  const option = {...g.idle(0),path:[2,9],shore:3,action:'lift' as const};
  expect(g.preview(0,option)).toMatchObject({legal:true,aboard:3,beat:4,cost:2});
  play(g,[option]);
  expect(g.fleet(0)).toHaveLength(3);
  expect(g.berths(1)).toHaveLength(3);
  // A Home cannot be routed through by a visiting captain, including the first leg of a Boost.
  expect(g.neighbors(1,1)).not.toContain(0);
  expect(g.preview(1,{...g.idle(1),path:[0,1]}).legal).toBe(false);
  expect(g.preview(0,{...g.idle(0),path:[2,1],action:'lift'}).legal).toBe(false);
});

it('shows the same named bot transfers in the cutaway and the resolved ship', () => {
  const g = match(3);
  g.ships[0].site = 1;
  const order: Order = { ...g.idle(0), shore: 3, path: [2], action: 'jam', target: 1 };
  const plan = g.crewPlan(0, order);
  expect(plan.stations.find(s => s.name === 'Signal Room')?.bot).toBeTruthy();
  expect(plan.stations.find(s => s.name === 'Engine')?.bot).toBeTruthy();
  expect(plan.stations.filter(s => !s.bot)).toHaveLength(1);
  const expected = plan.stations.flatMap(s => s.bot ? [s.bot.id] : []).sort((a,b) => a-b);
  play(g, [order]);
  expect(g.fleet(0).map(b => b.id)).toEqual(expected);
});

it('fires simultaneous jams before lifts, permits mutual jams, and preserves earlier completions', () => {
  const g = atCard('beacon'), center = 9;
  g.ships[0].site = g.ships[1].site = center; g.ships[2].site = 8;
  const result = play(g,[{action:'lift'},{action:'jam',target:0},{path:[center],action:'lift'}]);
  expect(result.scored).toEqual([2]);
  const h = atCard('beacon');
  h.ships[0].site = h.ships[1].site = center; h.ships[2].site = 8;
  expect(play(h,[{action:'lift'},{action:'lift'},{path:[center],action:'jam',target:0}]).scored).toEqual([0,1]);
  const j = match(3);
  j.ships[0].site = j.ships[1].site = 9;
  expect(play(j,[{action:'jam',target:1},{action:'jam',target:0}]).events.filter(e => e.beat === 1 && e.text.includes('also fired'))).toHaveLength(2);
});

it('applies defense to completion and returns a defeated garrison home to its own ship', () => {
  const g = atCard('raid');
  g.ships[0].site = 9; g.ships[2].site = 8;
  const bots = g.berths(1).map(b => b.id);
  expect(g.preview(2,{...g.idle(2),path:[1],action:'lift'}).completion).toBe(4);
  const result = play(g,[{path:[2,1],action:'jam',target:2},{},{path:[1],action:'lift'}]);
  expect(result.scored).toEqual([]);
  expect(g.sites[1].owner).toBe(0);
  const h = atCard('raid'); h.ships[2].site = 8;
  expect(play(h,[{},{},{path:[1],action:'lift'}]).scored).toEqual([2]);
  expect(h.berths(1)).toHaveLength(0); expect(h.sites[1].owner).toBe(2);
  expect(h.fleet(0).map(b=>b.id)).toEqual(expect.arrayContaining(bots));
  const tied = atCard('raid'); tied.ships[1].site = tied.ships[2].site = 1;
  expect(play(tied,[{},{action:'lift'},{action:'lift'}]).scored).toEqual([]);
  expect(tied.sites[1].owner).toBe(0); expect(tied.berths(1)).toHaveLength(2);
});

it('scores Lighthouse cargo at completion, pays only winning captains and gives each tied winner full VP', () => {
  for (const id of ['lens','last'] as const) {
    const g = atCard(id); const vp = id === 'last' ? 8 : 5;
    for (const ship of g.ships) ship.site = 9;
    g.ships[2].titanium = 0;
    const result = play(g,g.ships.map(() => ({action:'lift'})));
    expect(result.scored).toEqual([0,1]);
    expect(g.ships.map(s=>s.vp)).toEqual([vp,vp,0]);
    expect(g.ships[0].titanium).toBe(id === 'lens' ? 5 : 6);
    expect(g.ships[2].titanium).toBe(2); // Late production cannot qualify the failed lift.
    if (id === 'last') expect(g.ships[0].energy).toBe(3);
  }
});

it('settles straits, threshold harbor ties and cargo totals before optional builds', () => {
  const g = atCard('strait'); g.sites[2].owner = 1;
  expect(play(g).scored).toEqual([1]);
  const small = atCard('harbor'); expect(play(small).scored).toEqual([]);
  const h = atCard('harbor'); h.sites[2].owner = h.sites[5].owner = 0;
  expect(play(h).scored).toEqual([0]);
  const f = atCard('holds'); f.ships[0].titanium++;
  const prev = f.fleet(0).length;
  expect(play(f,[{build:'bot'}]).scored).toEqual([0]);
  expect(f.fleet(0)).toHaveLength(prev+1);
});

it('builds using that round’s production, grants gates only to owners and supplies trailing captains', () => {
  const g = match(3, 0);
  play(g,[{path:[1],build:'gate'}]);
  expect(g.sites[1].gate).toBe(true); expect(g.ships[0].titanium).toBe(0);
  expect(g.neighbors(0,1)).toContain(9); expect(g.neighbors(1,1)).not.toContain(9);
  g.ships[0].vp = 5; g.ships[1].energy = 0; g.ships[2].energy = 2;
  play(g);
  expect(g.ships[1].energy).toBe(2); expect(g.ships[2].energy).toBe(3);
  g.sites[1].owner = 1;
  expect(g.neighbors(1,9)).toContain(1); expect(g.neighbors(0,9)).not.toContain(1);
});

it('keeps a dated last sighting and does not use hidden enemy cargo in a new reading', () => {
  const g = match(3);
  expect(g.reading(0,1)).toBeNull();
  play(g,[{path:[2]},{path:[4]}]);
  const reading = g.reading(0,1)!;
  expect(reading).toMatchObject({current:true,round:2,aboard:4,bestBeat:1});
  play(g,[{path:[0]},{path:[3]}]);
  expect(g.reading(0,1)).toEqual({...reading,current:false});
  expect(g.reading(0,1)?.titanium).not.toBe(g.ships[1].titanium);
});

it('rotates homes and shuffles each of three fresh charts, keeping campaign VP and ties', () => {
  const g = match(4,35,true);
  const decks = new Set<string>();
  for (let i = 0; i < 3; i++) {
    expect(g.ships[0]).toMatchObject({site:i*3,vp:0,titanium:2,energy:2});
    const deck = cardOrder(g.seed,g.chart); decks.add(deck.join('/'));
    expect(new Set(deck).size).toBe(7); expect(deck[6]).toBe('last');
    for (let j = 0; j < 8; j++) play(g);
  }
  expect(g.done).toBe(true); expect(g.results).toHaveLength(3);
  expect(decks.size).toBe(3); expect(g.totals).toEqual([15,15,15,15]);
  expect(g.winners()).toEqual([0,1,2,3]); expect(g.reports).toHaveLength(24);
  const game = atCard('last'); game.ships[0].vp = game.ships[1].vp = 12; game.sites[2].owner = 1;
  play(game); expect(game.winners()).toEqual([1]);
});

it('encodes every captain’s choices in four bytes and rejects invalid or replayed turns atomically', () => {
  const g = match(6), adapter = new NavalAdapter(g);
  const opts = { seed:0xf3124567,campaign:true,bonusSeats:[0,4] };
  expect(decodeConfig(encodeConfig(opts))).toEqual(opts);
  adapter.start(g.ships,encodeConfig(opts)); expect(g.fleet(4)).toHaveLength(5);
  const order:Order = {turn:24,path:[17,18],action:'jam',target:5,shore:3,build:'gate'};
  expect(encodeOrder(order)).toHaveLength(4); expect(decodeOrder(encodeOrder(order))).toEqual(order);
  const hash = g.hash(); expect(g.reveal([...g.ships.map(s=>g.idle(s.slot)).slice(0,-1),order])).toBe(false);
  expect(g.hash()).toBe(hash); expect(decodeOrder(Uint8Array.of(1,0,0,255))).toBeNull();
});
