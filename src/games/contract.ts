/** The deterministic interface shared by local play and replicated sessions. */
export interface Player {
  slot: number;
  name: string;
  /** Optional two-bit choice advertised when joining a lobby. */
  lobbyChoice?: number;
}

/** The same sequence of committed inputs must produce the same state on every device. */
export interface SessionGame {
  /** A fixed roster size, when the game requires one. */
  readonly requiredPlayers?: number;
  /** Clear state back to before entry 0. */
  reset(): void;
  /** First committed entry: roster and game config. */
  start(players: Player[], config: Uint8Array): void;
  /** Update a display name on the existing seat. Orders and ownership stay keyed by slot. */
  renamePlayer?(slot: number, name: string): void;
  /** Host only: 0 if the event is legal for this player right now, else a reject code. */
  validate(slot: number, data: Uint8Array): number;
  /** Apply a committed event. */
  apply?(slot: number, data: Uint8Array): void;
  /** Simultaneous games publish one atomic, seat-ordered event per turn. */
  simultaneous?: { readonly turn: number; readonly inputBytes: number; reveal(inputs: Uint8Array[]): void };
  /** Hash of the current state, for desync detection. */
  hash(): number;
}
