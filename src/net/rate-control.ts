import { profileBaud, RATE_LADDER, type DataMode, type WireMode } from '../modem/params';

/** Outbound delivery evidence belongs to one receiver on one carrier. */
export class PeerRate {
  stable: DataMode;
  constructor(initial: WireMode = 'qpsk') { this.stable = initial === 'bpsk-150' ? initial : 'qpsk'; }
  private clean = 0;
  private probeAfter = 2;

  get next(): DataMode {
    const index = RATE_LADDER.indexOf(this.stable);
    if (this.clean < this.probeAfter) return this.stable;
    // Try the wide QPSK channel first. If it missed, the slower next probe
    // can use 8-PSK inside the already proven 300-baud band.
    if (this.stable === 'qpsk' && this.probeAfter === 2) return 'qpsk-600';
    return RATE_LADDER[Math.min(RATE_LADDER.length - 1, index + 1)];
  }

  nextWithin(maxBaud: number): DataMode {
    const next = this.next;
    if (profileBaud(next) <= maxBaud) return next;
    return maxBaud >= 300 ? '8psk' : 'bpsk-150';
  }

  observe(mode: WireMode, delivered: number, sent = 1) {
    if (mode === 'legacy' || sent === 0) return;
    const tried = RATE_LADDER.indexOf(mode);
    const stable = RATE_LADDER.indexOf(this.stable);
    if (delivered < sent) {
      this.clean = 0;
      this.probeAfter = 6;
      // A missed probe returns to the proven mode. Other losses step down immediately.
      this.stable = RATE_LADDER[Math.max(0, Math.min(stable, tried - 1))];
    } else if (tried >= stable) {
      if (tried > stable) {
        this.stable = mode;
        this.clean = 0;
        this.probeAfter = 2;
      } else {
        this.clean += delivered;
      }
    }
  }
}

/** All members of a broadcast must be able to interpret the chosen frame. */
export function commonMode(modes: WireMode[]): WireMode {
  if (!modes.length) return 'bpsk-150';
  if (modes.includes('legacy')) return 'legacy';
  return RATE_LADDER.find(mode => modes.includes(mode))!;
}

/** Shared by a game proposal, a text and a speed block. Only matched feedback advances the rate. */
export async function transferWithFeedback<T>(options: {
  mode: (attempt: number) => WireMode;
  send: (mode: WireMode, attempt: number) => Promise<boolean>;
  receipt: (mode: WireMode) => Promise<{ value: T; mode: WireMode | null } | null>;
  observe: (mode: WireMode, delivered: number) => void;
  active: () => boolean;
  attempts: number;
}): Promise<T | null> {
  for (let attempt = 1; attempt <= options.attempts && options.active(); attempt++) {
    const mode = options.mode(attempt);
    if (!await options.send(mode, attempt) || !options.active()) return null;
    const received = await options.receipt(mode);
    if (!options.active()) return null;
    if (!received) options.observe(mode, 0);
    else if (received.mode !== null) options.observe(received.mode, 1);
    if (received) return received.value;
  }
  return null;
}
