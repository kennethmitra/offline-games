import type { SessionGame } from '../games/contract';

export function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((value, i) => value === b[i]);
}

/** A private host-side inbox. No individual order is written to the public log. */
export class TurnInbox {
  private inputs = new Map<number, Uint8Array>();
  get mask() { return [...this.inputs.keys()].reduce((mask, slot) => mask | (1 << slot), 0); }
  snapshot(): [number, number[]][] { return [...this.inputs].map(([slot, data]) => [slot, [...data]]); }
  stage(game: SessionGame, count: number, slot: number, data: Uint8Array): boolean {
    if (!game.simultaneous?.turn || slot < 0 || slot >= count || data.length !== game.simultaneous.inputBytes) return false;
    const existing = this.inputs.get(slot);
    if (existing) return sameBytes(existing, data);
    if (game.validate(slot, data)) return false;
    this.inputs.set(slot, data.slice());
    return true;
  }
  take(game: SessionGame, count: number): Uint8Array | null {
    if (this.inputs.size !== count || !game.simultaneous) return null;
    const { turn, inputBytes } = game.simultaneous;
    const batch = new Uint8Array(1 + count * inputBytes);
    batch[0] = turn;
    for (let slot = 0; slot < count; slot++) batch.set(this.inputs.get(slot)!, 1 + slot * inputBytes);
    this.inputs.clear();
    return batch;
  }
}

export function readBatch(batch: Uint8Array, count: number, inputBytes: number): Uint8Array[] {
  if (!count || batch.length !== 1 + count * inputBytes) throw new Error('Incomplete round reveal.');
  return Array.from({ length: count }, (_, i) => batch.slice(1 + i * inputBytes, 1 + (i + 1) * inputBytes));
}

export function applyBatch(game: SessionGame, batch: Uint8Array, seats: number) {
  const turns = game.simultaneous;
  if (!turns || !turns.turn || turns.turn !== batch[0]) throw new Error('Unexpected round reveal.');
  const inputs = readBatch(batch, seats, turns.inputBytes);
  if (inputs.some((input, slot) => game.validate(slot, input))) throw new Error('Round reveal contains an invalid order.');
  turns.reveal(inputs);
}
