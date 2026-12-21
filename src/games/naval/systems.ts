import {
  SLOTS,
  type Build,
  type Deck,
  type DeckSlot,
  type Hull,
  type ModuleId,
  type Order,
  type Room,
  type Ship,
} from './model';
export const ROOM_NAMES = { engine: 'Engine', hold: 'Hold', winch: 'Winch', guns: 'Guns' } as const;
export const SLOT_ROOMS = {
  aft: ['engine', 'hold'],
  mid: ['hold', 'winch'],
  fore: ['winch', 'guns'],
} as const;
interface Module {
  name: string;
  cost: number;
  fits: readonly DeckSlot[];
  text: string;
}
export const MODULES: Record<ModuleId, Module> = {
  armor: {
    name: 'Armor plating',
    cost: 2,
    fits: SLOTS,
    text: 'Blocks the first hit on either neighboring room each round.',
  },
  bunks: {
    name: 'Bunks',
    cost: 3,
    fits: SLOTS,
    text: 'Neighboring Winch or Guns act one beat sooner, down to beat 1.',
  },
  capacitor: {
    name: 'Capacitor bank',
    cost: 3,
    fits: SLOTS,
    text: 'Neighboring Winch or Guns go first within their beat.',
  },
  workshop: {
    name: 'Workshop',
    cost: 3,
    fits: SLOTS,
    text: 'Repairs neighboring rooms for free each round.',
  },
  turbine: { name: 'Turbine', cost: 3, fits: ['aft'], text: 'The second leg of a Boost adds no beat.' },
  smelter: {
    name: 'Smelter',
    cost: 3,
    fits: ['aft', 'mid'],
    text: 'With at least 4 energy after production, convert 2 energy into 1 titanium.',
  },
  crane: {
    name: 'Heavy crane',
    cost: 3,
    fits: ['mid', 'fore'],
    text: 'The Winch ignores one defending bot during a capture.',
  },
  rangefinder: {
    name: 'Rangefinder',
    cost: 3,
    fits: ['fore'],
    text: 'Guns can shoot one route away, including from Home. Ships at Home are protected.',
  },
};
export const TYPES: Record<Hull, { name: string; slot: DeckSlot; module: ModuleId }> = {
  gunboat: { name: 'Gunboat', slot: 'fore', module: 'armor' },
  cutter: { name: 'Cutter', slot: 'aft', module: 'turbine' },
  tug: { name: 'Tug', slot: 'mid', module: 'crane' },
  trader: { name: 'Trader', slot: 'aft', module: 'smelter' },
};
export function startingDeck(hull: Hull): Deck {
  const deck: Deck = [null, null, null],
    type = TYPES[hull];
  deck[SLOTS.indexOf(type.slot)] = type.module;
  return deck;
}
export function beside(slot: DeckSlot, room: Room | 'hold') {
  return (SLOT_ROOMS[slot] as readonly string[]).includes(room);
}
export function fitted(ship: Ship, room: Room | 'hold', module: ModuleId) {
  return SLOTS.reduce((n, slot, i) => n + Number(ship.deck[i] === module && beside(slot, room)), 0);
}
export function roomBeat(ship: Ship, room: 'winch' | 'guns', base: number) {
  return Math.max(1, base - fitted(ship, room, 'bunks'));
}
export function buildCost(build: Build) {
  return build === 'none' ? 0 : build === 'bot' ? 3 : MODULES[build.module].cost;
}
export function activationCost(order: Order) {
  return Number(order.path.length === 2) + Number(order.lift) + Number(order.fire !== null);
}
export function buildName(build: Build) {
  return build === 'none'
    ? 'Skip build'
    : build === 'bot'
      ? 'New bot'
      : MODULES[build.module].name + ' · ' + build.slot;
}
