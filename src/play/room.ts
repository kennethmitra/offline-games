import type { Player, SessionGame } from '../games/contract';

export interface GameRoom {
  readonly players: Player[];
  readonly seat: number | null;
  readonly started: boolean;
  readonly status: string;
  readonly locked: number[];
  start(config: Uint8Array): void;
  submit(slot: number, data: Uint8Array): Promise<boolean>;
  standIn?(slot: number, data: Uint8Array): boolean;
  requestUpdate?(): Promise<void>;
  discard?(): void;
  close(): Promise<void>;
}
export type OpenRoom = (role: 'host' | 'crew', name: string, game: SessionGame,
  options: { gameId: number; maxPlayers: number; lobbyChoice?:number; resume?: boolean; store?: SaveStore }, changed: () => void) => Promise<GameRoom>;
export interface SaveStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}
