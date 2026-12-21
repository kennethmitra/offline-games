import { transferWithFeedback } from './rate-control';
import type { DataMode, WireMode } from '../modem/params';

export interface TextDelivery {
  peer: number;
  token: number;
  mode: WireMode;
  attempt: number;
  stage: 'sending' | 'waiting' | 'confirmed' | 'unconfirmed' | 'failed';
}

/** One designated phone answers a group text. Echoes and retries reuse its token. */
export class TextReceipts {
  last: TextDelivery | null = null;
  private active: TextDelivery | null = null;
  private wake: (() => void) | null = null;
  private sentModes = new Set<WireMode>();
  private seen = new Map<number, number[]>();
  private closed = false;

  constructor(private changed: () => void, private timeoutMs: number) {}

  firstReception(from: number, token: number): boolean {
    const recent = this.seen.get(from) ?? [];
    if (recent.includes(token)) return false;
    recent.push(token);
    if (recent.length > 32) recent.shift();
    this.seen.set(from, recent);
    return true;
  }

  acknowledge(from: number, token: number, mode: DataMode): boolean {
    const delivery = this.active;
    if (!delivery || delivery.stage === 'confirmed' || delivery.peer !== from || delivery.token !== token || !this.sentModes.has(mode)) return false;
    delivery.stage = 'confirmed';
    delivery.mode = mode;
    this.wake?.();
    this.changed();
    return true;
  }

  close() {
    this.closed = true;
    this.wake?.();
    this.seen.clear();
  }

  async transmit(peer: number, token: number, choose: () => WireMode,
    send: (mode: WireMode, attempt: number) => Promise<boolean>, observe: (mode: WireMode, delivered: number) => void): Promise<boolean> {
    if (this.active || this.closed) return false;
    const result: TextDelivery = { peer, token, attempt: 0, mode: choose(), stage: 'sending' };
    this.active = this.last = result;
    this.sentModes.clear();
    try {
      const confirmed = await transferWithFeedback({
        mode: choose, attempts: 3, active: () => !this.closed, observe,
        send: async (mode, attempt) => {
          result.mode = mode;
          result.attempt = attempt;
          result.stage = 'sending';
          this.sentModes.add(mode);
          this.changed();
          const ok = await send(mode, attempt);
          if (!ok) result.stage = 'failed';
          return ok;
        },
        receipt: async () => {
          if (!this.confirmed(result)) {
            result.stage = 'waiting';
            this.changed();
            await new Promise<void>(resolve => {
              const finish = () => { clearTimeout(timer); this.wake = null; resolve(); };
              const timer = setTimeout(finish, this.timeoutMs);
              this.wake = finish;
            });
          }
          return this.confirmed(result) ? { value: true, mode: result.mode } : null;
        },
      });
      if (confirmed) return true;
      if (result.stage !== 'failed') result.stage = 'unconfirmed';
      return false;
    } finally {
      this.active = null;
      if (!this.closed) this.changed();
    }
  }

  // A receiver callback may complete the exchange while an audio or timer promise is pending.
  private confirmed(result: TextDelivery) { return result.stage === 'confirmed'; }
}
