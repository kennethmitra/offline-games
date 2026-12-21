import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { WireMode } from '../src/modem/params';
import { PeerRate } from '../src/net/rate-control';
import { SimAir } from '../src/net/sim';
import { Signal, Table } from '../src/net/table';
import { TABLE_HEADER_BYTES } from '../src/net/table-frame';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

it('adapts normal text by direction, retries a missing receipt once and delivers a duplicate only once', async () => {
  const air = new SimAir();
  const a = air.createLink('host'), b = air.createLink('crew');
  const seen: string[] = [];
  const host = new Table(a, 'host', 10, 'Bridge', () => {});
  const crew = new Table(b, 'crew', 20, 'Wren', (k, text) => { if (k === 'received' && text) seen.push(text); });
  const join = crew.checkLink();
  await vi.advanceTimersByTimeAsync(20000);
  expect(await join).toBe(true);
  expect(host.modeFor(20)).toBe('qpsk');
  let dropReceipt = false, blockAboveBpsk = false;
  const crewReceive = b.onFrame!, hostReceive = a.onFrame!;
  const modes: WireMode[] = [];
  b.onFrame = (frame, channel, mode = 'legacy') => {
    if (frame[1] === Signal.Text) {
      modes.push(mode);
      if (blockAboveBpsk && mode !== 'bpsk') return;
    }
    crewReceive(frame, channel, mode);
  };
  a.onFrame = (frame, channel, mode) => {
    if (frame[1] === Signal.TextReceipt) {
      expect(mode).toBe('bpsk');
      if (dropReceipt) { dropReceipt = false; return; }
    }
    hostReceive(frame, channel, mode);
  };
  const send = async (text: string) => {
    const job = host.sendText(text);
    await vi.advanceTimersByTimeAsync(28_000);
    expect(await job).toBe(true);
    expect(host.receipts.last?.stage).toBe('confirmed');
  };
  for (const text of ['one', 'two', 'three', 'trial']) await send(text);
  expect(modes).toEqual(['qpsk', 'qpsk', 'qpsk-600', 'qpsk-600']);
  dropReceipt = true;
  await send('once');
  expect(modes.slice(-2)).toEqual(['qpsk-600', '8psk']);
  expect(seen.filter(line => line.endsWith(' · once'))).toHaveLength(1);
  blockAboveBpsk = true;
  await send('robust');
  expect(modes.slice(-2)).toEqual(['qpsk', 'bpsk']);
  expect(host.modeFor(20)).toBe('bpsk');
  expect(crew.modeFor(10)).toBe('qpsk');
  host.close(); crew.close();
});

it('uses the same outbound feedback for speed blocks and ordinary data', async () => {
  const air = new SimAir();
  const host = new Table(air.createLink(), 'host', 10, 'Host', () => {});
  const crew = new Table(air.createLink(), 'crew', 20, 'Crew', () => {});
  void crew.checkLink();
  await vi.advanceTimersByTimeAsync(20000);
  const run = host.testSpeed(20);
  await vi.advanceTimersByTimeAsync(30000);
  expect(await run).toBe(true);
  expect(host.speed.result).toMatchObject({ mode: 'qpsk-600', confirmed: 3 });
  expect(host.modeFor(20)).toBe('qpsk-600');
  const send = host.sendText('uses the measured mode');
  await vi.advanceTimersByTimeAsync(12000);
  expect(await send).toBe(true);
  expect(host.messageTiming?.mode).toBe('qpsk-600');
  host.close(); crew.close();
});

it('requires more clean packets before probing a mode that just failed', () => {
  const rate = new PeerRate();
  rate.observe('qpsk', 3, 3);
  expect(rate.next).toBe('qpsk-600');
  rate.observe('qpsk-600', 0);
  rate.observe('qpsk', 5, 5);
  expect(rate.next).toBe('qpsk');
  rate.observe('qpsk', 1);
  expect(rate.next).toBe('8psk');
  rate.observe('8psk', 1);
  expect(rate.stable).toBe('8psk');
});

it('steps down during the speed test and counts a retried block only once', async () => {
  const air = new SimAir({ numChannels: 1 });
  const hostLink = air.createLink(), crewLink = air.createLink();
  const host = new Table(hostLink, 'host', 10, 'Host', () => {});
  const crew = new Table(crewLink, 'crew', 20, 'Crew', () => {});
  void crew.checkLink();
  await vi.advanceTimersByTimeAsync(20000);
  const hostReceive = hostLink.onFrame!, crewReceive = crewLink.onFrame!;
  const attempted: WireMode[] = [];
  crewLink.onFrame = (frame, channel, mode) => {
    if (frame[1] === Signal.SpeedBlock) {
      attempted.push(mode!);
      if (frame[TABLE_HEADER_BYTES] === 2 && mode === 'qpsk-600') return;
    }
    crewReceive(frame, channel, mode);
  };
  const acknowledgments: WireMode[] = [];
  hostLink.onFrame = (frame, channel, mode) => {
    if (frame[1] === Signal.SpeedReport) acknowledgments.push(mode!);
    hostReceive(frame, channel, mode);
  };
  const test = host.testSpeed(20);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(await test).toBe(true);
  expect(attempted).toEqual(['qpsk', 'qpsk', 'qpsk-600', 'qpsk']);
  expect(acknowledgments).toEqual(['bpsk', 'bpsk', 'bpsk']);
  expect(host.speed.result).toMatchObject({ confirmed: 3, sent: 3, stage: 'complete' });
  expect(host.modeFor(20)).toBe('qpsk');
  expect(host.speed.result!.transmissions.map(tx => tx.block)).toEqual([0, 1, 2, 2]);
  host.close(); crew.close();
});

it('keeps the individually confirmed bytes when all later receipts go missing', async () => {
  const air = new SimAir();
  const a = air.createLink(), b = air.createLink();
  const host = new Table(a, 'host', 10, 'Host', () => {});
  const crew = new Table(b, 'crew', 20, 'Crew', () => {});
  void crew.checkLink();
  await vi.advanceTimersByTimeAsync(18000);
  const receive = a.onFrame!;
  let gotOne = false;
  a.onFrame = (frame, channel, mode) => {
    if (frame[1] === Signal.SpeedReport) {
      if (gotOne) return;
      gotOne = true;
    }
    receive(frame, channel, mode);
  };
  const job = host.testSpeed(20);
  await vi.advanceTimersByTimeAsync(120000);
  expect(await job).toBe(true);
  expect(host.speed.result).toMatchObject({ stage: 'partial', confirmed: 1, sent: 3 });
  host.close(); crew.close();
});
