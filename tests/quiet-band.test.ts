import { afterEach, expect, it, vi } from 'vitest';
import { Demodulator } from '../src/modem/demodulator';
import { modulate } from '../src/modem/modulator';
import { CARRIER_OPTIONS, RATE_LADDER, DEFAULT_PARAMS } from '../src/modem/params';
import { lowpassTap } from '../src/modem/pulse';
import { gameCarriers, uplinkBaudLimit } from '../src/net/acoustic-channels';
import { AcousticLink } from '../src/net/acoustic-link';
import { Radio } from '../src/net/radio';
import { loadPlayerId, loadPlayerName, loadRadioSettings, savePlayerName, saveRadioSettings } from '../src/settings';

afterEach(() => vi.unstubAllGlobals());

it('keeps the installation ID across name edits and preserves an existing player name', () => {
  const data = new Map([['sonar.callSign', 'Wren']]);
  vi.stubGlobal('localStorage', { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => data.set(k, v) });
  const id = loadPlayerId();
  expect(id).toBeGreaterThan(0);
  expect(Number(data.get('player.id'))).toBe(id);
  expect(loadPlayerName()).toBe('Wren');
  savePlayerName('  Zoë 🐙  ');
  expect(loadPlayerName()).toBe('Zoë 🐙');
  savePlayerName('🐙'.repeat(5));
  expect(loadPlayerName()).toBe('Zoë 🐙');
  savePlayerName('');
  expect(loadPlayerName()).toBe('');
  expect(loadPlayerId()).toBe(id);
});

it.each([44100, 48000])('frames have quiet edges and very little low-frequency energy at %i Hz', rate => {
  // Measure the complete, unwindowed burst, including its transition to/from silence.
  // A Blackman low-pass isolates audible splatter, including short start/stop clicks.
  const half = 96;
  const fir = Array.from({ length: half * 2 + 1 }, (_, i) => lowpassTap(i - half, 14000 / rate, half));
  for (const carrierHz of CARRIER_OPTIONS) for (const mode of ['legacy', ...RATE_LADDER] as const) {
    const wave = modulate(Uint8Array.of(0, 255, 0x5a, 13, 97, 188), rate, { ...DEFAULT_PARAMS, carrierHz }, mode);
    expect(Math.abs(wave[0]) + Math.abs(wave[wave.length - 1])).toBe(0);
    const padded = new Float32Array(wave.length + 2 * fir.length);
    padded.set(wave, fir.length);
    let total = 0, low = 0, lowPeak = 0;
    for (let i = fir.length; i < padded.length; i++) {
      let y = 0;
      for (let j = 0; j < fir.length; j++) y += padded[i - j] * fir[j];
      total += padded[i] ** 2;
      low += y * y;
      lowPeak = Math.max(lowPeak, Math.abs(y));
    }
    expect(10 * Math.log10(low / total), `low-band energy at ${carrierHz} Hz`).toBeLessThan(-85);
    expect(lowPeak, 'peak low-band transient').toBeLessThan(0.0001);
  }
});

it('keeps every session carrier above the audible starter band and rejects aliasing routes', () => {
  for (const table of CARRIER_OPTIONS) {
    const freqs = gameCarriers(table);
    expect(freqs[0]).toBe(table);
    expect(new Set(freqs).size).toBe(6);
    expect(Math.min(...freqs)).toBeGreaterThanOrEqual(16500);
    expect(Math.max(...freqs)).toBeLessThanOrEqual(19900);
    for (const guests of [2, 3, 4, 5]) {
      const active = freqs.slice(0, guests + 1);
      for (const [i, hz] of active.entries()) {
        const baud = uplinkBaudLimit(freqs, i, guests);
        if (guests === 2) expect(baud).toBe(600);
        for (let j = i + 1; j < active.length; j++) {
          const halfWidths = (baud + uplinkBaudLimit(freqs, j, guests)) * (1 + DEFAULT_PARAMS.rolloff) / 2;
          expect(Math.abs(active[j] - hz) - halfWidths).toBeGreaterThanOrEqual(150);
        }
      }
    }
  }
  expect(() => modulate(Uint8Array.of(1), 32000, DEFAULT_PARAMS)).toThrow(/audio route/);
  expect(() => new Demodulator(32000, DEFAULT_PARAMS)).toThrow(/audio route/);
});

it('upgrades an audible legacy profile and remembers newly selected high-band settings', () => {
  const data = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => data.set(k, v) });
  const legacy = JSON.stringify({ modem: { carrierHz: 1500, fadeInMs: 0, peak: 1 }, audio: { volume: 1 } });
  data.set('radio.settings.v1', legacy);
  data.set('modemLab.settings.v1', legacy);
  const s = loadRadioSettings();
  expect(s.modem).toEqual(DEFAULT_PARAMS);
  expect(s.audio.volume).toBeLessThan(1);
  data.set('radio.settings.v1', JSON.stringify({ audio: { volume: 0.25 } }));
  expect(loadRadioSettings().audio.volume).toBe(0.25);
  s.modem.carrierHz = 17500;
  s.audio.volume = 0.4;
  saveRadioSettings(s);
  expect(loadRadioSettings()).toEqual(s);
  data.set('radio.settings.v2', legacy);
  expect(loadRadioSettings().modem.carrierHz).toBe(18500);
});

it('keeps stable seat frequencies when a phone can only open some of the uplinks', () => {
  const radio = new Radio();
  const carriers = gameCarriers(18500);
  vi.spyOn(radio, 'validateCarrier').mockImplementation(hz => { if (hz > 19500) throw new RangeError('Audio route'); });
  const listen = vi.spyOn(radio, 'setCarriers');
  const link = new AcousticLink(radio, carriers);
  expect(link.numChannels).toBe(6);
  expect(link.supportsChannel(1)).toBe(false);
  expect(link.supportsChannel(2)).toBe(true);
  link.listen([0, 1, 2, 3, 4, 5]);
  expect(listen).toHaveBeenCalledWith(carriers.filter(hz => hz <= 19500));
  link.close();
  expect(() => new AcousticLink(radio, [19700])).toThrow(RangeError);
});
