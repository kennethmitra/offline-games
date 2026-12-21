import type { Player, SessionGame } from '../games/contract';
import type { GameRoom, SaveStore } from '../play/room';
import type { Link } from './link';
import { HostSave } from './host-checkpoint';
import { ClientSession, HostSession } from './session';

export function openSessionRoom(link: Link, role: 'host' | 'crew', name: string, game: SessionGame,
  options: { gameId: number; maxPlayers: number; lobbyChoice?:number; resume?: boolean; store?: SaveStore }, changed: () => void, closeLink: () => Promise<void>,
  playerId: number, linkStatus: () => string = () => ''): GameRoom {
  const session = role === 'host' ? new HostSession(link, game, { ...options, name, playerId })
    : new ClientSession(link, game, { ...options, name });
  let failure = '';
  const save = new HostSave(options.store, options.gameId);
  session.onChange = () => {
    if (session instanceof HostSession && session.started) save.write(session.checkpoint());
    changed();
  };
  if (session instanceof HostSession) {
    if (options.resume) {
      try { session.restore(save.read()); }
      catch (error) { session.close(); game.reset(); throw error; }
    } else session.openLobby();
  } else void session.join(playerId).catch((error: Error) => { failure = error.message; changed(); });

  return {
    get players(): Player[] {
      if (session instanceof HostSession) return session.lobbyPlayers;
      return session.started ? session.players : session.slot < 0 ? [] : [{ slot: session.slot, name, lobbyChoice:options.lobbyChoice }];
    },
    get seat() { return session.slot < 0 ? null : session.slot; },
    get started() { return session.started; },
    get status() { return linkStatus() || failure || session.status; },
    get locked() { return session.locked; },
    start(config) {
      if (session instanceof HostSession && !session.started) session.startGame(config);
    },
    async submit(slot, data) {
      if (slot !== session.slot || !session.started) return false;
      return session instanceof HostSession ? session.submit(data) === 0 : (await session.submit(data)).ok;
    },
    standIn: session instanceof HostSession ? (slot, data) => session.standIn(slot, data) : undefined,
    requestUpdate: session instanceof ClientSession ? () => session.requestSync() : undefined,
    discard: session instanceof HostSession ? () => save.discard() : undefined,
    async close() { session.close(); await closeLink(); },
  };
}
