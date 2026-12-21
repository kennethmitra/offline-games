import { controlFor, profileFromId, profileId, type WireMode } from '../modem/params';
import { transferWithFeedback } from './rate-control';
import { Signal, SPEED_BLOCK_BYTES, SPEED_BLOCKS, type SpeedSignal } from './table-frame';

type Send = (type: SpeedSignal, peer: number, token: number, body: Uint8Array, current?: () => boolean, mode?: WireMode) => Promise<boolean>;
export interface SpeedResult {
  peer: number; token: number; mode: WireMode;
  stage: 'sending' | 'block-ack' | 'report' | 'complete' | 'partial' | 'unconfirmed' | 'failed' | 'cancelled';
  sent: number; attempt: number; confirmed: number | null; startedAt: number; endedAt: number | null;
  transmissions: { block: number; mode: WireMode }[];
}

const ALL_BLOCKS = (1 << SPEED_BLOCKS) - 1;

export class LinkSpeedTest {
  result: SpeedResult | null = null;
  private seen = new Map<number, { token: number; mask: number }>();
  private wake: (() => void) | null = null;
  private closed = false;
  private mask = 0;
  private finalReport = false;
  private block: { index: number; tried: Set<WireMode>; confirmedMode: WireMode | null } | null = null;

  constructor(private send: Send, private changed: () => void, private reportTimeoutMs: number,
    private modeFor: (peer: number) => WireMode, private observe: (peer: number, mode: WireMode, count: number, total: number) => void) {}

  get active(): boolean { return !!this.result && this.result.endedAt === null; }

  close() {
    this.closed = true;
    if (this.active && this.result) {
      this.result.stage = 'cancelled';
      this.result.endedAt = performance.now();
    }
    this.wake?.();
    this.seen.clear();
  }

  receive(type: SpeedSignal, peer: number, token: number, data: Uint8Array, mode: WireMode) {
    if (this.closed) return;
    const previous = this.seen.get(peer);
    const known = previous?.token === token ? previous.mask : 0;
    if (type === Signal.SpeedBlock) {
      const mask = known | (1 << data[0]);
      this.seen.set(peer, { token, mask });
      if (mode !== 'legacy') {
        const tag = (data[0] << 3) | profileId(mode);
        void this.send(Signal.SpeedReport, peer, token, Uint8Array.of(mask, tag), undefined, controlFor(mode));
      }
    } else if (type === Signal.SpeedRequest) {
      void this.send(Signal.SpeedReport, peer, token, Uint8Array.of(known));
    } else {
      const run = this.result;
      if (!this.active || !run || run.peer !== peer || run.token !== token) return;
      if (data.length === 1 && run.stage === 'report') {
        this.finalReport = true;
      } else if (data.length === 2 && this.block) {
        const used = profileFromId(data[1] & 7);
        if ((data[1] >> 3) !== this.block.index || !used || !this.block.tried.has(used)) return;
        this.block.confirmedMode = used;
      } else return;
      this.mask |= data[0];
      this.wake?.();
    }
  }

  private waitForReply(): Promise<void> {
    return new Promise(resolve => {
      const finish = () => { clearTimeout(timer); this.wake = null; resolve(); };
      const timer = setTimeout(finish, this.reportTimeoutMs);
      this.wake = finish;
    });
  }

  async start(peer: number, token: number): Promise<boolean> {
    if (this.closed || this.active) return false;
    const initial = this.modeFor(peer);
    const run: SpeedResult = { peer, token, mode: initial, stage: 'sending', sent: 0, attempt: 0, confirmed: null,
      startedAt: performance.now(), endedAt: null, transmissions: [] };
    this.result = run;
    this.mask = 0;
    this.finalReport = false;
    const active = () => !this.closed && this.result === run && run.endedAt === null;
    let localFailure = false;
    this.changed();
    for (let i = 0; i < SPEED_BLOCKS && active() && !localFailure; i++) {
      const body = Uint8Array.from({ length: SPEED_BLOCK_BYTES + 1 }, (_, j) => (i + 29 * j) & 0xff);
      const block = this.block = { index: i, tried: new Set<WireMode>(), confirmedMode: null as WireMode | null };
      const send = async (mode: WireMode, attempt: number) => {
        run.mode = mode; run.attempt = attempt; run.stage = 'sending';
        block.tried.add(mode); this.changed();
        if (!await this.send(Signal.SpeedBlock, peer, token, body, active, mode)) { localFailure = true; return false; }
        if (attempt === 1) run.sent++;
        run.transmissions.push({ block: i, mode }); this.changed();
        return true;
      };
      if (initial === 'legacy') await send('legacy', 1);
      else await transferWithFeedback({
        mode: () => this.modeFor(peer), send, active, attempts: 3,
        observe: (mode, delivered) => this.observe(peer, mode, delivered, 1),
        receipt: async () => {
          if (!block.confirmedMode) { run.stage = 'block-ack'; this.changed(); await this.waitForReply(); }
          return block.confirmedMode ? { value: true, mode: block.confirmedMode } : null;
        },
      });
      this.block = null;
    }
    // A final cumulative report resolves missing receipts. It also speaks the old batch protocol.
    if (active() && !localFailure && this.mask !== ALL_BLOCKS) {
      run.stage = 'report';
      for (let attempt = 1; attempt <= 2 && active() && !this.finalReport; attempt++) {
        run.attempt = attempt; this.changed();
        if (!await this.send(Signal.SpeedRequest, peer, token, new Uint8Array(0), active)) { localFailure = true; break; }
        if (!this.finalReport && active()) await this.waitForReply();
      }
    }
    if (active()) {
      if (this.mask || this.finalReport) {
        run.confirmed = Array.from({ length: SPEED_BLOCKS }, (_, i) => (this.mask >> i) & 1).reduce((a, b) => a + b, 0);
        run.stage = this.mask === ALL_BLOCKS || this.finalReport ? 'complete' : 'partial';
      } else run.stage = localFailure ? 'failed' : 'unconfirmed';
      run.endedAt = performance.now();
      this.changed();
    }
    return run.confirmed !== null;
  }
}
