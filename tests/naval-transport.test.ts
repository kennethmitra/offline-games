import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { GameController } from '../src/games/naval/controller';
import { NavalGame } from '../src/games/naval/game';
import { CAPTAINS } from '../src/games/naval/model';
import { encodeConfig, encodeOrder, NAVAL_GAME_ID, NavalAdapter } from '../src/games/naval/orders';
import { ClientSession, HostSession } from '../src/net/session';
import { decodePacket, SLOT_SYSTEM, T } from '../src/net/packet';
import { SYS_REVEAL } from '../src/net/session-base';
import { openSessionRoom } from '../src/net/session-room';
import { SimAir } from '../src/net/sim';
import { gameCarriers } from '../src/net/acoustic-channels';
import type { OpenRoom, SaveStore } from '../src/play/room';

beforeEach(() => {
  vi.useFakeTimers();
  let seed = 73;
  vi.spyOn(Math,'random').mockImplementation(() => ((seed = (Math.imul(seed,1664525)+1013904223) >>> 0) / 4294967296));
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });
const advance = (ms: number) => vi.advanceTimersByTimeAsync(ms);
function storage(): SaveStore {
  const map = new Map<string,string>();
  return {getItem:k=>map.get(k)??null, setItem:(k,v)=>{map.set(k,v);}, removeItem:k=>{map.delete(k);}};
}
const noRadio: OpenRoom = async () => { throw new Error('Pass-and-play opened a microphone.'); };
const config = { seed:12345, bonusSeats:[1] };

const tableChannels = gameCarriers(18_500).length;
it.each([1, tableChannels].map(channels => ({ channels, n:CAPTAINS.length })))(
  'plays eight rounds with $n phones on $channels channels through loss with no guest-to-guest audio', async ({ n, channels }) => {
  const air = new SimAir({numChannels:channels,lossRate:0.08,overheadMs:140,msPerByte:7,rand:Math.random,
    hears:(from,to) => from.name === 'host' || to.name === 'host'});
  const games = Array.from({length:n},()=>new NavalGame());
  const host = new HostSession(air.createLink('host'),new NavalAdapter(games[0]),{name:CAPTAINS[0],gameId:NAVAL_GAME_ID,maxPlayers:4});
  host.openLobby();
  const crew:ClientSession[] = [];
  for(let i=1;i<n;i++) {
    const client = new ClientSession(air.createLink(CAPTAINS[i]),new NavalAdapter(games[i]),{name:CAPTAINS[i],gameId:NAVAL_GAME_ID});
    const join = client.join(100+i); await advance(70_000); expect(await join).toBe(true); crew.push(client);
  }
  host.startGame(encodeConfig(config)); await advance(120_000);
  const local = new GameController(noRadio); local.local(config);
  for(let round=1; round<=8; round++) {
    const orders = games.map((g,slot)=>g.suggest(slot));
    if (round>1) orders[0].build='bot';
    for(const order of orders) {local.ready(); await local.submit(order);}
    expect(host.submit(encodeOrder(orders[0]))).toBe(0);
    const proposals = crew.map((c,i)=>c.submit(encodeOrder(orders[i+1])));
    await advance(360_000);
    const outcomes = await Promise.all(proposals);
    expect(outcomes).toEqual(crew.map(()=>({ok:true})));
    for(const game of games) expect(game.hash()).toBe(local.game.hash());
    expect(host.log.length).toBe(round+1);
    expect(host.log[round]).toMatchObject({slot:SLOT_SYSTEM,index:round});
    expect(host.log[round].data.length).toBe(2+4*n);
  }
  expect(games.every(g=>g.done)).toBe(true);
  expect(air.lost).toBeGreaterThan(0);
  host.close(); crew.forEach(c=>c.close());
}, 30_000);

it('admits three hidden guests, receives three overlapping orders and recovers two blocked uplinks on the table carrier', async () => {
  const blocked = new Set<string>();
  const air = new SimAir({ numChannels: tableChannels, overheadMs: 180, msPerByte: 8, hears: (from, to, ch) =>
    from.name === 'host' || (to.name === 'host' && (ch === 0 || !blocked.has(from.name))) });
  const games = Array.from({ length: 4 }, () => new NavalGame());
  const host = new HostSession(air.createLink('host'), new NavalAdapter(games[0]), { name:'Host', gameId:NAVAL_GAME_ID, maxPlayers:4 });
  host.openLobby();
  const crew = games.slice(1).map((g, i) => new ClientSession(air.createLink(String(i)), new NavalAdapter(g),
    { name:CAPTAINS[i + 1], gameId:NAVAL_GAME_ID }));
  const joins = crew.map((c, i) => c.join(1000 + i));
  await advance(100_000);
  expect(await Promise.all(joins)).toEqual(Array(3).fill(true));
  expect(new Set(crew.map(c => c.myChannel))).toEqual(new Set([1, 2, 3]));
  const extra = new ClientSession(air.createLink('extra'),new NavalAdapter(new NavalGame()),{name:'Extra',gameId:NAVAL_GAME_ID});
  const fifth = extra.join(2000);
  await advance(60_000);
  expect(await fifth).toBe(false);
  expect(host.lobbyPlayers).toHaveLength(4);
  extra.close();
  host.startGame(encodeConfig(config));
  await advance(20_000);

  const bursts: { seat: number; ch: number; start: number; end: number }[] = [];
  const sent = air.transmit.bind(air);
  vi.spyOn(air, 'transmit').mockImplementation((from, frame, ch, mode) => {
    const packet = decodePacket(frame);
    if (packet?.type === T.Propose) bursts.push({ seat:packet.src, ch, start:Date.now(), end:Date.now() + air.airtime(frame.length, mode) });
    return sent(from, frame, ch, mode);
  });
  for (const round of [1, 2]) {
    bursts.length = 0;
    if (round === 2) { blocked.add('1'); blocked.add('2'); }
    const seals = crew.map((c, i) => c.submit(encodeOrder(games[i + 1].suggest(c.slot))));
    expect(host.submit(encodeOrder(games[0].suggest(0)))).toBe(0);
    await advance(180_000);
    expect(await Promise.all(seals)).toEqual(Array(3).fill({ ok:true }));
    expect(host.log.length).toBe(round + 1);
    for (const g of games) expect(g.hash()).toBe(games[0].hash());
    if (round === 1) {
      expect(bursts).toHaveLength(3);
      expect(new Set(bursts.map(b => b.ch)).size).toBe(3);
      expect(Math.max(...bursts.map(b => b.start))).toBeLessThan(Math.min(...bursts.map(b => b.end)));
    } else {
      for (const i of [1, 2]) {
        expect(bursts.filter(b => b.seat === crew[i].slot).map(b => b.ch)).toEqual([crew[i].myChannel, crew[i].myChannel, 0]);
      }
    }
  }
  host.close();
  crew.forEach(c => c.close());
});

it('reveals only when every seat is sealed, recovers a lost receipt and recent reveal, and accepts agreed standby', async () => {
  const air = new SimAir({numChannels:1,overheadMs:100,msPerByte:4});
  const ha=air.createLink('host'),ca=air.createLink('active'),cb=air.createLink('away');
  const games = Array.from({length:4},()=>new NavalGame());
  const host = new HostSession(ha,new NavalAdapter(games[0]),{name:'A',gameId:NAVAL_GAME_ID,maxPlayers:4});
  const a = new ClientSession(ca,new NavalAdapter(games[1]),{name:'B',gameId:NAVAL_GAME_ID});
  const b = new ClientSession(cb,new NavalAdapter(games[2]),{name:'C',gameId:NAVAL_GAME_ID});
  host.openLobby();
  const fourth=new ClientSession(air.createLink('fourth'),new NavalAdapter(games[3]),{name:'D',gameId:NAVAL_GAME_ID});
  for (const [i,c] of [a,b,fourth].entries()) { const join=c.join(i+90); await advance(30_000); expect(await join).toBe(true); }
  host.startGame(encodeConfig(config)); await advance(60_000);
  const oldHash = games[0].hash();
  const received = ca.onFrame!;
  let dropped=false, lostReveal=false;
  ca.onFrame=(frame,channel,mode)=>{
    const p=decodePacket(frame);
    if(!dropped && p?.type===T.Sealed && p.target===1) {dropped=true;return;}
    if(!lostReveal && p?.type===T.Log && p.entries.some(e=>e.data[0]===SYS_REVEAL)) {lostReveal=true;return;}
    received(frame,channel,mode);
    if(p?.type===T.Log) received(frame,channel,mode);
  };
  const order=a.submit(encodeOrder(games[1].suggest(1))); await advance(120_000);
  expect(await order).toEqual({ok:true}); expect(dropped).toBe(true);
  host.submit(encodeOrder(games[0].suggest(0))); await advance(60_000);
  expect(host.locked).toEqual([0,1]); expect(host.log).toHaveLength(1);
  expect(games.every(g=>g.hash()===oldHash)).toBe(true);
  expect(host.standIn(1,encodeOrder(games[0].idle(1)))).toBe(false);
  const last=fourth.submit(encodeOrder(games[3].suggest(3)));await advance(100_000);await last;
  expect(host.standIn(2,encodeOrder(games[0].idle(2)))).toBe(true);
  await advance(180_000);
  expect(lostReveal).toBe(true); expect(games.every(g=>g.reports.length===1 && g.hash()===games[0].hash())).toBe(true);
  host.close(); a.close(); b.close(); fourth.close();
});

it('restores a shared phone behind its privacy curtain and preserves the pending seats', async () => {
  const save=storage(), original=new GameController(noRadio,save);
  original.local(config);
  original.ready(); await original.submit(original.game.suggest(0)); await original.close();
  const restored=new GameController(noRadio,save);
  expect(restored.state).toMatchObject({seat:1,handoff:true,locked:[0],restored:true});
  expect(restored.game.ships[0].site).toBe(0);
  await restored.submit(restored.game.suggest(1)); expect(restored.state.locked).toEqual([0]);
  for(const slot of [1,2,3]) {restored.ready(); await restored.submit(restored.game.suggest(slot));}
  expect(restored.game.round).toBe(2); expect(restored.game.ships[0].site).toBe(2);
  await restored.restart(); expect(new GameController(noRadio,save).state.kind).toBe('setup');
});

it('recognizes IDs across duplicate names, a host rename and a guest rejoining with a sealed order', async () => {
  const air=new SimAir({numChannels:1,overheadMs:100,msPerByte:4}), save=storage();
  const phone=(id:number):OpenRoom=>(role,name,game,options,change)=>Promise.resolve(
    openSessionRoom(air.createLink(String(id)),role,name,game,options,change,async()=>{},id));
  const bridge=phone(0xff003333), wren=phone(0xbb003333);
  let host=new GameController(bridge,save), b=new GameController(wren);
  const c=new GameController(phone(0xcc003333)), d=new GameController(phone(0xdd003333));
  await host.host('Bridge','trader'); await b.join('Alex','tug'); await advance(60_000); await c.join('Alex','cutter'); await advance(60_000);
  host.start(config);expect(host.game.ships).toHaveLength(0);
  await d.join('Mako','gunboat');await advance(60_000);
  expect(host.state.players.map(p=>p.name)).toEqual(['Bridge','Alex','Alex','Mako']);
  expect([b.state.seat,c.state.seat]).toEqual([1,2]);
  host.start(config); await advance(60_000);
  for(const captain of [host,b,c,d]) expect(captain.game.ships.map(s=>s.hull)).toEqual(['trader','tug','cutter','gunboat']);
  const input=b.submit(b.game.suggest(1)); await advance(100_000); await input;
  expect(host.state.locked).toEqual([1]);
  await host.close(); await b.close(); host=new GameController(bridge,save); b=new GameController(wren);
  const impostor=new GameController(phone(0xaa003333),save);
  await impostor.resumeHost('Bridge'); expect(impostor.state.kind).toBe('setup');
  expect(host.state.resumeHost).toBe(true); await host.resumeHost('Admiral'); await b.join('Ren'); await advance(160_000);
  expect(b.state.seat).toBe(1);
  for(const captain of [host,b,c,d]) expect(captain.game.ships.map(s=>s.name)).toEqual(['Admiral','Ren','Alex','Mako']);
  for(const captain of [host,b,c,d]) expect(captain.game.ships.map(s=>s.hull)).toEqual(['trader','tug','cutter','gunboat']);
  expect(host.state.locked).toEqual([1]); expect(b.state.locked).toContain(1);
  expect(b.game.seed).toBe(config.seed);
  await host.submit(host.game.suggest(0)); const last=Promise.all([c.submit(c.game.suggest(2)),d.submit(d.game.suggest(3))]); await advance(200_000); await last;
  expect([host.game.round,b.game.round,c.game.round]).toEqual([2,2,2]);
  expect(b.game.hash()).toBe(host.game.hash()); expect(c.game.hash()).toBe(host.game.hash());
  await host.restart(); await b.close(); await c.close(); await d.close();
  expect(new GameController(bridge,save).state.resumeHost).toBe(false);
});
