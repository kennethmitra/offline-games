/** Browser audio for a half-duplex acoustic modem. The microphone is never monitored on the speaker. */
export interface AudioSettings {
  volume: number;
}

export const DEFAULT_AUDIO: AudioSettings = { volume: 0.65 };

const WORKLET_SRC = `
class Capture extends AudioWorkletProcessor {
  constructor() { super(); this.buffer = new Float32Array(1024); this.used = 0; }
  process(inputs) {
    const input = inputs[0][0];
    if (input) {
      for (const sample of input) {
        this.buffer[this.used++] = sample;
        if (this.used === this.buffer.length) {
          this.port.postMessage(this.buffer, [this.buffer.buffer]);
          this.buffer = new Float32Array(1024);
          this.used = 0;
        }
      }
    }
    return true;
  }
}
registerProcessor('sonar-capture', Capture);
`;

type AudioSession = { type: string };
function audioSession(): AudioSession | undefined {
  return (navigator as Navigator & { audioSession?: AudioSession }).audioSession;
}

export class AudioIO {
  ctx: AudioContext | null = null;
  onSamples: ((samples: Float32Array) => void) | null = null;
  onTxState: ((tx: boolean) => void) | null = null;
  onInterrupted: (() => void) | null = null;
  private stream: MediaStream | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private capture: AudioWorkletNode | ScriptProcessorNode | null = null;
  private sink: GainNode | null = null;
  private wakeLock: WakeLockSentinel | null = null;
  private previousSession?: string;
  private muteUntil = 0;
  private output: { source: AudioBufferSourceNode; gain: GainNode; finish: () => void } | null = null;
  private sending = false;

  constructor(public settings: AudioSettings) {}

  get sampleRate(): number { return this.ctx?.sampleRate ?? 48000; }
  get micRate(): number | undefined { return this.stream?.getAudioTracks()[0]?.getSettings().sampleRate; }
  get transmitting(): boolean { return this.sending; }

  private foreground = () => {
    const ctx = this.ctx;
    if (!ctx || document.visibilityState !== 'visible') return;
    if (ctx.state !== 'running') void ctx.resume().catch(() => {});
    void this.keepAwake(ctx);
  };

  private async keepAwake(ctx: AudioContext) {
    if (!navigator.wakeLock || (this.wakeLock && !this.wakeLock.released)) return;
    try {
      const lock = await navigator.wakeLock.request('screen');
      if (this.ctx === ctx) this.wakeLock = lock;
      else await lock.release();
    } catch { /* A wake lock is optional. */ }
  }

  /** Invoke directly from a tap so both Safari and Chrome can unlock playback. */
  async start(): Promise<void> {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('Open the app over HTTPS to use the microphone.');
    const session = audioSession();
    if (session) {
      try {
        this.previousSession = session.type;
        session.type = 'play-and-record';
      } catch { /* Audio Session is optional. */ }
    }
    const AC = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) throw new Error('Web Audio is unavailable on this browser.');
    const ctx = new AC({ latencyHint: 'interactive' });
    this.ctx = ctx;
    // Unlock in this gesture. Asking for unprocessed audio keeps the high band out
    // of the speech filters. The hardware may still pick a different input rate.
    await Promise.all([ctx.resume(), navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, sampleRate: { ideal: 48000 }, echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      video: false,
    }).then(stream => {
      if (this.ctx !== ctx) {
        stream.getTracks().forEach(t => t.stop());
        throw new Error('Microphone start cancelled.');
      }
      this.stream = stream;
    })]);
    if (this.ctx !== ctx || !this.stream) throw new Error('Microphone start cancelled.');

    this.sink = ctx.createGain();
    this.sink.gain.value = 0;
    this.sink.connect(ctx.destination);
    this.source = ctx.createMediaStreamSource(this.stream);
    if (ctx.audioWorklet) {
      const url = URL.createObjectURL(new Blob([WORKLET_SRC], { type: 'application/javascript' }));
      try {
        await ctx.audioWorklet.addModule(url);
        if (this.ctx !== ctx) throw new Error('Microphone start cancelled.');
        const node = new AudioWorkletNode(ctx, 'sonar-capture', { channelCount: 1 });
        node.port.onmessage = (event: MessageEvent<Float32Array>) => this.samples(event.data);
        this.capture = node;
      } catch {
        // Some standalone browsers expose AudioWorklet but cannot load its module.
      } finally {
        URL.revokeObjectURL(url);
      }
    }
    if (this.ctx !== ctx) throw new Error('Microphone start cancelled.');
    if (!this.capture) {
      const node = ctx.createScriptProcessor(2048, 1, 1);
      node.onaudioprocess = event => this.samples(event.inputBuffer.getChannelData(0));
      this.capture = node;
    }
    this.source.connect(this.capture).connect(this.sink);
    for (const track of this.stream.getAudioTracks()) track.onended = () => this.onInterrupted?.();
    document.addEventListener('visibilitychange', this.foreground);
    void this.keepAwake(ctx);
  }

  private samples(input: Float32Array) {
    if (this.ctx && !this.sending && performance.now() >= this.muteUntil) this.onSamples?.(input);
  }

  async transmit(samples: Float32Array, onStart?: (durationMs: number) => void): Promise<void> {
    const ctx = this.ctx;
    if (!ctx || this.sending) throw new Error('The radio is unavailable.');
    this.sending = true;
    this.onTxState?.(true);
    try {
      if (ctx.state !== 'running') await ctx.resume();
      if (this.ctx !== ctx) throw new Error('Transmission stopped.');
      const buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
      buffer.copyToChannel(samples as Float32Array<ArrayBuffer>, 0);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      const gain = ctx.createGain();
      gain.gain.value = this.settings.volume;
      source.connect(gain).connect(ctx.destination);
      try {
        await new Promise<void>(resolve => {
          this.output = { source, gain, finish: resolve };
          source.onended = () => resolve();
          source.start();
          onStart?.(buffer.duration * 1000);
        });
      } finally {
        source.onended = null;
        source.disconnect();
        gain.disconnect();
        this.output = null;
      }
      if (this.ctx !== ctx) throw new Error('Transmission stopped.');
    } finally {
      this.muteUntil = performance.now() + 200;
      this.sending = false;
      this.onTxState?.(false);
    }
  }

  async stop(): Promise<void> {
    const ctx = this.ctx;
    this.ctx = null;
    document.removeEventListener('visibilitychange', this.foreground);
    for (const track of this.stream?.getTracks() ?? []) {
      track.onended = null;
      track.stop();
    }
    this.stream = null;
    this.source?.disconnect();
    this.capture?.disconnect();
    if (this.capture && 'port' in this.capture) this.capture.port.close();
    this.sink?.disconnect();
    const out = this.output;
    if (ctx && out) {
      // A person may leave in the middle of a symbol. Even this path releases
      // to zero before disconnecting the speaker.
      if (ctx.state === 'running') {
        const now = ctx.currentTime;
        const envelope = Float32Array.from({ length: 33 }, (_, i) => out.gain.gain.value * (1 + Math.cos(Math.PI * i / 32)) / 2);
        out.gain.gain.setValueCurveAtTime(envelope, now, 0.025);
        out.source.stop(now + 0.03);
        await new Promise(resolve => setTimeout(resolve, 50));
      }
      out.finish();
    }
    if (ctx && ctx.state !== 'closed') await ctx.close();
    if (this.wakeLock && !this.wakeLock.released) await this.wakeLock.release().catch(() => {});
    const session = audioSession();
    if (session && this.previousSession !== undefined) {
      try { session.type = this.previousSession; } catch { /* Optional API. */ }
    }
  }
}
