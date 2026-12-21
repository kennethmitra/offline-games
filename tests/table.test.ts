import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SimAir } from '../src/net/sim';
import { encodeTableFrame, Signal, Table } from '../src/net/table';
import { rng } from './channel';
import { TABLE_HEADER_BYTES } from '../src/net/table-frame';

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(Math, 'random').mockImplementation(rng(14));
});
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

it('keeps two equally named phones distinct and refreshes a name on the same radio ID', async () => {
  const air = new SimAir({ numChannels: 1 });
  const host = new Table(air.createLink(), 'host', 0xb0001234, 'Host', () => {});
  const firstLink = air.createLink(), firstId = 0xc0001234, secondId = 0xd0001234;
  let first = new Table(firstLink, 'crew', firstId, 'Alex', () => {});
  const second = new Table(air.createLink(), 'crew', secondId, 'Alex', () => {});
  for (const crew of [first, second]) {
    void crew.checkLink();
    await vi.advanceTimersByTimeAsync(35_000);
  }
  expect([...host.peers]).toEqual([[firstId, 'Alex'], [secondId, 'Alex']]);
  first.close();
  first = new Table(firstLink, 'crew', firstId, 'Ren', () => {});
  void first.checkLink();
  await vi.advanceTimersByTimeAsync(35_000);
  expect([...host.peers]).toEqual([[firstId, 'Ren'], [secondId, 'Alex']]);
  first.close(); second.close(); host.close();
});

it('starts a paired text promptly on quiet air and measures the waveform separately', async () => {
  const air = new SimAir({ numChannels: 1 });
  const host = new Table(air.createLink(), 'host', 10, 'Host', () => {});
  host.peers.set(20, 'Crew');
  const sent = host.sendText('ping');
  expect(host.messageTiming?.stage).toBe('queued');
  await vi.advanceTimersByTimeAsync(79);
  expect(air.sent).toBe(0);
  await vi.advanceTimersByTimeAsync(221);
  const tx = host.messageTiming!;
  expect(tx.stage).toBe('playing');
  expect(tx.startedAt! - tx.requestedAt).toBeLessThanOrEqual(300);
  expect(tx.airtimeMs).toBe(air.airtime(TABLE_HEADER_BYTES + 4));
  expect(tx.waits.backoff).toBeGreaterThanOrEqual(80);
  await vi.advanceTimersByTimeAsync(1000);
  expect(await sent).toBe(true);
  expect(tx.stage).toBe('sent');
  host.close();
});

it('gives the sender time to reopen its microphone before an immediate text reply', async () => {
  const air = new SimAir({ numChannels: 1 });
  const link = air.createLink();
  const host = new Table(link, 'host', 10, 'Host', () => {});
  host.peers.set(20, 'Crew');
  link.onFrame?.(encodeTableFrame({ type: Signal.Text, from: 20, to: 10, token: 5, body: 'ping' }), 0);
  const reply = host.sendText('pong');
  await vi.advanceTimersByTimeAsync(699);
  expect(host.messageTiming?.stage).toBe('turnaround');
  expect(air.sent).toBe(0);
  await vi.advanceTimersByTimeAsync(350);
  expect(host.messageTiming?.stage).toBe('playing');
  expect(host.messageTiming!.waits.turnaround).toBeGreaterThanOrEqual(700);
  expect(host.messageTiming!.waits.backoff).toBeGreaterThan(0);
  await vi.advanceTimersByTimeAsync(1000);
  expect(await reply).toBe(true);
  host.close();
});

it('lets a welcome pass a waiting text and gives the crew time to return its receipt', async () => {
  const air = new SimAir({ numChannels: 1 });
  const link = air.createLink();
  const host = new Table(link, 'host', 10, 'Host', () => {});
  host.peers.set(21, 'Other crew');
  const playback = vi.spyOn(link, 'send');
  const text = host.sendText('ping');
  await vi.advanceTimersByTimeAsync(30);
  link.onFrame?.(encodeTableFrame({ type: Signal.Join, from: 20, to: 10, token: 5, body: 'Crew' }), 0);
  await vi.advanceTimersByTimeAsync(1800);
  expect(playback.mock.calls.map(call => call[0][1])).toEqual([Signal.Welcome]);
  link.onFrame?.(encodeTableFrame({ type: Signal.Receipt, from: 20, to: 10, token: 5, body: '' }), 0);
  await vi.advanceTimersByTimeAsync(2500);
  expect(await text).toBe(true);
  expect(host.peers.get(20)).toBe('Crew');
  expect(playback.mock.calls.map(call => call[0][1])).toEqual([Signal.Welcome, Signal.Text]);
  expect(host.messageTiming!.waits.queued).toBeGreaterThan(500);
  expect(host.messageTiming!.waits.turnaround).toBeGreaterThan(300);
  host.close();
});

it('reports occupied air and never transmits through a busy timeout', async () => {
  const air = new SimAir({ numChannels: 1 });
  const link = air.createLink();
  vi.spyOn(link, 'isBusy').mockReturnValue(true);
  const host = new Table(link, 'host', 10, 'Host', () => {});
  host.peers.set(20, 'Crew');
  const sent = host.sendText('ping');
  await vi.advanceTimersByTimeAsync(1000);
  expect(host.messageTiming?.stage).toBe('busy');
  await vi.advanceTimersByTimeAsync(22000);
  expect(await sent).toBe(false);
  expect(host.messageTiming?.startedAt).toBeNull();
  expect(host.messageTiming?.waits.busy).toBeGreaterThanOrEqual(22000);
  expect(air.sent).toBe(0);
  host.close();
});

it.each([14, 232, 239])('five crew join together, exchange UTF-8 text and recheck (seed %i)', async seed => {
  vi.mocked(Math.random).mockImplementation(rng(seed));
  const air = new SimAir({ numChannels: 1, rand: rng(73), lossRate: 0.04 });
  const hostNotes: string[] = [];
  const crewNotes: string[] = [];
  const host = new Table(air.createLink(), 'host', 10, 'Skipper', (_, text) => text && hostNotes.push(text));
  const crew = Array.from({ length: 5 }, (_, i) => new Table(air.createLink(), 'crew', 20 + i, `Mate ${i}`, (_, text) => text && crewNotes.push(text)));
  const calls = crew.map(c => c.checkLink());
  await vi.advanceTimersByTimeAsync(120_000);
  await Promise.all(calls);
  expect([...host.peers.values()].sort()).toEqual(crew.map(c => c.name));
  expect(crew.every(c => c.hostId === 10 && c.check === 'confirmed')).toBe(true);
  air.lossRate = 0;
  const tx = host.sendText('Crew aboard 🚢');
  await vi.advanceTimersByTimeAsync(20_000);
  expect(await tx).toBe(true);
  expect(crewNotes.filter(s => s.includes('Crew aboard 🚢'))).toHaveLength(5);
  const back = crew[2].sendText('Loud and clear');
  await vi.advanceTimersByTimeAsync(20_000);
  expect(await back).toBe(true);
  expect(hostNotes).toContain('Mate 2 · Loud and clear');
  const poll = host.checkLink();
  expect(host.check).toBe('waiting');
  await vi.advanceTimersByTimeAsync(100_000);
  expect(await poll).toBe(true);
  expect(host.check).toBe('confirmed');
  expect(host.peers.size).toBe(5);
  for (const t of [host, ...crew]) t.close();
});

it('a one-way call, a stale receipt, or this station’s own echo cannot confirm a peer', async () => {
  const air = new SimAir({ numChannels: 1 });
  const link = air.createLink();
  const host = new Table(link, 'host', 10, 'Host', () => {});
  const inject = (type: Signal, from: number, to: number, token: number, body = '') => link.onFrame?.(encodeTableFrame({ type, from, to, token, body }), 0);
  inject(Signal.Join, 20, 0, 123, 'Crew');
  inject(Signal.Receipt, 20, 10, 124);
  inject(Signal.Receipt, 10, 10, 123);
  inject(Signal.Receipt, 20, 99, 123);
  await vi.advanceTimersByTimeAsync(6000);
  expect(host.peers.size).toBe(0);
  host.close();
  const count = air.sent;
  await vi.advanceTimersByTimeAsync(60000);
  expect(air.sent).toBe(count);
});

it('an unanswered call times out and text cannot be sent until a peer has replied', async () => {
  const air = new SimAir({ numChannels: 1 });
  const crew = new Table(air.createLink(), 'crew', 20, 'Mate', () => {});
  const call = crew.checkLink();
  expect(await crew.sendText('hello')).toBe(false);
  await vi.advanceTimersByTimeAsync(90_000);
  expect(await call).toBe(true);
  expect(crew.check).toBe('timeout');
  expect(crew.peers.size).toBe(0);
  crew.close();
});
