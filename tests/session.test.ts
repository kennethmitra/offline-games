import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fnv1a } from '../src/net/bits';
import { decodePacket, encodePacket, T } from '../src/net/packet';
import { ClientSession, HostSession, Player, SessionGame } from '../src/net/session';
import { SimAir } from '../src/net/sim';
import { dropEvent, FourGame, GAME_ID_FOUR, rematchEvent } from '../src/games/four/rules';
import { rng } from './channel';

/** Generic test game: an append-only list of (slot, value). Anyone may submit anytime. */
class ListGame implements SessionGame {
  items: number[] = [];
  players: Player[] = [];
  reset() {
    this.items = [];
    this.players = [];
  }
  start(p: Player[]) {
    this.players = p;
  }
  validate(_slot: number, d: Uint8Array) {
    return d.length === 1 ? 0 : 6;
  }
  apply(slot: number, d: Uint8Array) {
    this.items.push(slot * 1000 + d[0]);
  }
  hash() {
    return fnv1a(this.items.flatMap((x) => [x & 255, x >> 8]));
  }
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

async function settle(ms: number) {
  await vi.advanceTimersByTimeAsync(ms);
}

describe('packets', () => {
  it('round-trips every packet type', () => {
    const pk = [
      { type: T.Join, session: 0, src: 15, playerId: 4242, gameId: 1, name: 'Zoë 🐙' },
      { type: T.Welcome, session: 77, src: 0, playerId: 4242, slot: 3, gameId: 1, logLen: 12 },
      { type: T.Propose, session: 77, src: 3, pseq: 9, have: 11, data: Uint8Array.of(1, 2, 3) },
      { type: T.Log, session: 77, src: 0, hash: 0xdeadbeef, entries: [{ index: 5, slot: 2, pseq: 1, data: Uint8Array.of(9) }, { index: 6, slot: 0, pseq: 4, data: new Uint8Array(0) }] },
      { type: T.Ack, session: 77, src: 2, have: 6, profile: 5 },
      { type: T.Sealed, session: 77, src: 0, target: 5, pseq: 6, turn: 4, mask: 33, profile: 2, channel: 5 },
      { type: T.Ack, session: 77, src: 2, have: 12345, profile: 6 },
      { type: T.SyncReq, session: 77, src: 2, have: 0xffff },
      { type: T.Reject, session: 77, src: 0, pseq: 9, code: 2 },
      { type: T.Reject, session: 77, src: 0, pseq: 9, code: 2, target: 3 },
      { type: T.Join, session: 0, src: 15, playerId: 124, gameId: 9, name: 'Sailor', adaptive: true },
      { type: T.Join, session: 0, src: 15, playerId: 124, gameId: 36, name: 'Sailor', adaptive: true, lobbyChoice:3 },
      { type: T.Welcome, session: 77, src: 0, playerId: 124, slot: 1, gameId: 9, logLen: 2, adaptive: true },
    ] as const;
    for (const p of pk) expect(decodePacket(encodePacket(p as never))).toEqual(p);
    const join={type:T.Join as const,session:0,src:15,playerId:124,gameId:36,name:'Sailor'};
    expect(encodePacket({...join,lobbyChoice:2}).length).toBe(encodePacket(join).length);
    expect(decodePacket(Uint8Array.of(0x54, 1, 2, 3))).toBeNull(); // Modem Lab test frame
    expect(encodePacket({ type: T.Ack, session: 1, src: 1, have: 3, profile: 5 }).length).toBe(5);
  });
});

describe('session over simulated air', () => {
  it('plays a full four-in-a-row game host vs client, then a rematch', async () => {
    const air = new SimAir({ lossRate: 0.15, rand: rng(1) });
    const hg = new FourGame();
    const cg = new FourGame();
    const host = new HostSession(air.createLink('host'), hg, { gameId: GAME_ID_FOUR, name: 'Ann', maxPlayers: 2 });
    const cli = new ClientSession(air.createLink('cli'), cg, { gameId: GAME_ID_FOUR, name: 'Bob' });
    host.openLobby();
    const joined = cli.join();
    await settle(20000);
    expect(await joined).toBe(true);
    expect(host.lobbyPlayers.map((p) => p.name)).toEqual(['Ann', 'Bob']);
    host.startGame();
    await settle(15000);
    expect(cg.seats.map((s) => s.name)).toEqual(['Ann', 'Bob']);
    // host (seat 0) plays column 0, client plays column 1; host wins vertically
    for (let m = 0; m < 4; m++) {
      expect(host.submit(dropEvent(0))).toBe(0);
      await settle(15000);
      expect(cg.turn).toBe(hg.turn);
      if (m < 3) {
        const r = cli.submit(dropEvent(1));
        await settle(30000);
        expect((await r).ok).toBe(true);
      }
    }
    await settle(15000);
    expect(hg.winner).toBe(0);
    expect(cg.winner).toBe(0);
    expect(cg.hash()).toBe(hg.hash());
    // client asks for rematch; illegal move is rejected
    const bad = cli.submit(dropEvent(3));
    await settle(30000);
    expect(await bad).toMatchObject({ ok: false, reason: 'rejected' });
    const rm = cli.submit(rematchEvent());
    await settle(30000);
    expect((await rm).ok).toBe(true);
    await settle(15000);
    expect(cg.round).toBe(2);
    expect(cg.turn).toBe(1); // loser... starter alternates
    expect(cg.hash()).toBe(hg.hash());
    console.log(`four: ${air.sent} frames, ${air.lost} lost, ${air.collisions} collisions`);
  });

  it('3 clients submitting concurrently with 25% loss all converge', async () => {
    const air = new SimAir({ lossRate: 0.25, rand: rng(7) });
    const hostGame = new ListGame();
    const host = new HostSession(air.createLink('host'), hostGame, { gameId: 9, name: 'H', maxPlayers: 4 });
    host.openLobby();
    const games = [new ListGame(), new ListGame(), new ListGame()];
    const clients = games.map((g, i) => new ClientSession(air.createLink(`c${i}`), g, { gameId: 9, name: `C${i}` }));
    const joins = clients.map((c, i) => settleLater(i * 3000).then(() => c.join()));
    await settle(90000);
    expect(await Promise.all(joins)).toEqual([true, true, true]);
    host.startGame();
    await settle(20000);
    // everyone fires 4 events as fast as they can, host too
    const subs = clients.map(async (c, i) => {
      const res = [];
      for (let k = 0; k < 4; k++) res.push(await c.submit(Uint8Array.of(i * 10 + k)));
      return res;
    });
    for (let k = 0; k < 4; k++) host.submit(Uint8Array.of(100 + k));
    await settle(400000);
    const results = await Promise.all(subs);
    expect(results.flat().every((r) => r.ok)).toBe(true);
    await settle(60000);
    expect(hostGame.items.length).toBe(16);
    for (const g of games) expect(g.items).toEqual(hostGame.items);
    console.log(`list: ${air.sent} frames, ${air.lost} lost, ${air.collisions} collisions`);
  });

  it('recovers from a desync and from a client reload (rejoin by player ID)', async () => {
    const air = new SimAir({ lossRate: 0, rand: rng(3) });
    const hostGame = new ListGame();
    const host = new HostSession(air.createLink('host'), hostGame, { gameId: 9, name: 'H', maxPlayers: 2 });
    host.openLobby();
    const g1 = new ListGame();
    const link = air.createLink('c');
    const c1 = new ClientSession(link, g1, { gameId: 9, name: 'C' });
    const j = c1.join();
    await settle(10000);
    expect(await j).toBe(true);
    host.startGame();
    for (let k = 0; k < 5; k++) host.submit(Uint8Array.of(k));
    await settle(30000);
    expect(g1.items.length).toBe(5);
    // corrupt the client's state; next broadcast reveals the hash mismatch
    g1.items[2] = 999;
    host.submit(Uint8Array.of(50));
    await settle(60000);
    expect(g1.items).toEqual(hostGame.items);
    const firstInput = c1.submit(Uint8Array.of(71));
    await settle(30000);
    expect((await firstInput).ok).toBe(true);
    c1.close();
    // "reload": brand new session object + empty game, same player ID
    const g2 = new ListGame();
    const c2 = new ClientSession(link, g2, { gameId: 9, name: 'C' });
    const j2 = c2.join(c1.playerId);
    await settle(60000);
    expect(await j2).toBe(true);
    expect(c2.slot).toBe(c1.slot);
    expect(g2.items).toEqual(hostGame.items);
    const nextInput = c2.submit(Uint8Array.of(72));
    await settle(30000);
    expect((await nextInput).ok).toBe(true);
    expect(g2.items.slice(-2)).toEqual([1071, 1072]);
    expect(hostGame.items).toEqual(g2.items);
    c2.close(); host.close();
  });
});

function settleLater(ms: number) {
  return new Promise<void>((r) => setTimeout(r, ms));
}
