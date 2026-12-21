import { AudioSettings, DEFAULT_AUDIO } from './audio/audio-io';
import { newPlayerId, playerNameError } from './player';
import { CARRIER_OPTIONS, DEFAULT_PARAMS, ModemParams } from './modem/params';

export interface RadioSettings {
  modem: ModemParams;
  audio: AudioSettings;
  eqHalfTaps: number;
  threshold: number;
}

const KEY = 'radio.settings.v2';

export function loadString(key: string, fallback = ''): string {
  try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; }
}

export function saveString(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* The radio also works without storage. */ }
}

let temporaryId: number | undefined;
export function loadPlayerId(): number {
  const saved = Number(loadString('player.id'));
  if (Number.isInteger(saved) && saved > 0 && saved <= 0xffffffff) return saved;
  const id = temporaryId ??= newPlayerId();
  saveString('player.id', String(id));
  return id;
}

export function loadPlayerName(): string {
  const name = loadString('player.displayName', loadString('sonar.callSign', loadString('player.name'))).trim();
  return playerNameError(name) ? '' : name;
}

export function savePlayerName(value: string) {
  if (!playerNameError(value)) saveString('player.displayName', value.trim());
}

export function loadRadioSettings(): RadioSettings {
  const settings = { modem: { ...DEFAULT_PARAMS }, audio: { ...DEFAULT_AUDIO }, eqHalfTaps: 6, threshold: 0.3 };
  try {
    // Old versions saved a 0.9–2.2 kHz carrier, full volume and user-defined
    // shaping. Start those installs on the new quiet profile too.
    const current = loadString(KEY);
    const saved = JSON.parse(current || loadString('radio.settings.v1') || loadString('modemLab.settings.v1', '{}'));
    if (current && CARRIER_OPTIONS.some(hz => hz === saved.modem?.carrierHz)) settings.modem.carrierHz = saved.modem.carrierHz;
    const volume = saved.audio?.volume;
    if (Number.isFinite(volume) && volume >= 0 && volume <= 1)
      settings.audio.volume = current ? volume : Math.min(volume, DEFAULT_AUDIO.volume);
  } catch { /* Invalid settings use the defaults. */ }
  return settings;
}

export function saveRadioSettings(settings: RadioSettings) {
  saveString(KEY, JSON.stringify({ modem: { carrierHz: settings.modem.carrierHz }, audio: settings.audio }));
}
