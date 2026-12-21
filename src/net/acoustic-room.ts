import type { OpenRoom } from '../play/room';
import { defaultPlayerName } from '../player';
import { loadPlayerId } from '../settings';
import { AcousticLink } from './acoustic-link';
import { gameCarriers } from './acoustic-channels';
import { Radio } from './radio';
import { openSessionRoom } from './session-room';

export const openAcousticRoom: OpenRoom = async (role, name, game, options, changed) => {
  const playerId = loadPlayerId();
  const radio = new Radio();
  if (radio.settings.audio.volume === 0) {
    throw new Error('Transmit volume is muted. Raise it in Audio check to play on nearby phones.');
  }
  try {
    await radio.start();
    const link = new AcousticLink(radio, gameCarriers(radio.settings.modem.carrierHz));
    let status = '';
    radio.onInterrupted = () => { status = 'Microphone interrupted. Leave the table and join again.'; changed(); };
    return openSessionRoom(link, role, name || defaultPlayerName(playerId), game, options, changed, async () => {
      radio.onInterrupted = null;
      link.close();
      await radio.stop();
    }, playerId, () => status);
  } catch (error) {
    await radio.stop();
    throw error;
  }
};
