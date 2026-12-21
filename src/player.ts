export const MAX_NAME_BYTES = 16;
const encoder = new TextEncoder();

/** The full ID is exchanged when joining. Game turns only need the assigned seat. */
export function newPlayerId(): number {
  let id = 0;
  while (!id) id = crypto.getRandomValues(new Uint32Array(1))[0];
  return id;
}

export function defaultPlayerName(id: number): string {
  const colors = ['Amber', 'Blue', 'Coral', 'Golden', 'Jade', 'Silver', 'Teal', 'Violet'];
  const birds = ['Gull', 'Heron', 'Ibis', 'Loon', 'Osprey', 'Petrel', 'Puffin', 'Tern'];
  return colors[id & 7] + ' ' + birds[(id >>> 3) & 7];
}

export function playerNameError(value: string): string {
  return encoder.encode(value.trim()).length <= MAX_NAME_BYTES ? ''
    : `Use up to ${MAX_NAME_BYTES} UTF-8 bytes for your name. Some characters use more than one.`;
}
