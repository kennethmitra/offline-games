import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SimAir } from '../src/net/sim';
import { encodeTableFrame, Signal, Table } from '../src/net/table';
import { parseTableFrame, SPEED_BLOCK_BYTES, SPEED_BLOCKS, TABLE_HEADER_BYTES } from '../src/net/table-frame';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function pair() {
  const air = new SimAir({ numChannels: 1 });
  const hostLink = air.createLink();
  const crewLink = air.createLink();
  const host = new Table(hostLink, 'host', 10, 'Bridge', () => {});
  const crew = new Table(crewLink, 'crew', 20, 'Wren', () => {});
  host.peers.set(20, 'Wren');
  crew.peers.set(10, 'Bridge');
  return { air, host, crew, hostLink, crewLink };
}

it.each([0, 1, 3])('reports exactly the %i delivered blocks, counting duplicates once', async delivered => {
  const { host, crew, crewLink, air } = pair();
  const receive = crewLink.onFrame!;
  crewLink.onFrame = (bytes, channel) => {
    if (bytes[1] === Signal.SpeedBlock) {
      if (bytes[TABLE_HEADER_BYTES] >= delivered) return;
      receive(bytes, channel);
    }
    receive(bytes, channel);
  };
  const run = host.testSpeed(20);
  await vi.advanceTimersByTimeAsync(25_000);
  expect(await run).toBe(true);
  expect(host.speed.result).toMatchObject({ confirmed: delivered, sent: 3, attempt: 1, stage: 'complete' });
  const result = host.speed.result!;
  expect(result.endedAt! - result.startedAt).toBeGreaterThan(3 * air.airtime(TABLE_HEADER_BYTES + 1 + SPEED_BLOCK_BYTES) + air.airtime(TABLE_HEADER_BYTES) + air.airtime(TABLE_HEADER_BYTES + 1));
  expect(air.sent).toBe(5);
  expect(crew.messageTiming).toBeNull();
  host.close(); crew.close();
});

it('repolls a lost receipt, rejecting wrong and stale reports without resending a data block', async () => {
  const { host, crew, hostLink, air } = pair();
  host.peers.set(30, 'Other');
  const receive = hostLink.onFrame!;
  let reports = 0;
  hostLink.onFrame = (bytes, channel) => {
    if (bytes[1] === Signal.SpeedReport && ++reports === 1) {
      const token = host.speed.result!.token;
      for (const [from, to, t] of [[30, 10, token], [20, 30, token], [20, 10, token % 65535 + 1]]) {
        receive(encodeTableFrame({ type: Signal.SpeedReport, from, to, token: t, body: Uint8Array.of(0) }), channel);
      }
      return;
    }
    receive(bytes, channel);
  };
  const run = host.testSpeed(20);
  expect(await host.testSpeed(30)).toBe(false);
  await vi.advanceTimersByTimeAsync(30_000);
  expect(await run).toBe(true);
  expect(host.speed.result).toMatchObject({ confirmed: SPEED_BLOCKS, attempt: 2, stage: 'complete' });
  expect(air.sent).toBe(7);
  host.close(); crew.close();
});

it('keeps missing receipts unknown and cancels a stopped station', async () => {
  const { host, crew, air } = pair();
  crew.close();
  expect(await host.testSpeed(99)).toBe(false);
  const run = host.testSpeed(20);
  await vi.advanceTimersByTimeAsync(30_000);
  expect(await run).toBe(false);
  expect(host.speed.result).toMatchObject({ confirmed: null, attempt: 2, stage: 'unconfirmed' });
  const again = host.testSpeed(20);
  host.close();
  const count = air.sent;
  await vi.advanceTimersByTimeAsync(30_000);
  expect(await again).toBe(false);
  expect(host.speed.result?.stage).toBe('cancelled');
  expect(air.sent).toBe(count);
});

it('validates block indexes, receipt bits and frame lengths before processing', () => {
  const decode = (type: Signal, body: Uint8Array) => parseTableFrame(encodeTableFrame({ type, from: 10, to: 20, token: 1, body }));
  expect(decode(Signal.SpeedBlock, Uint8Array.of(0))).toBeNull();
  const oversizedIndex = new Uint8Array(1 + SPEED_BLOCK_BYTES);
  oversizedIndex[0] = SPEED_BLOCKS;
  expect(decode(Signal.SpeedBlock, oversizedIndex)).toBeNull();
  expect(decode(Signal.SpeedReport, Uint8Array.of(1 << SPEED_BLOCKS))).toBeNull();
  expect(decode(Signal.SpeedRequest, Uint8Array.of(1))).toBeNull();
});
