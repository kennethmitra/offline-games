import type { Player } from '../contract';

export const ROOMS = ['engine', 'winch', 'guns'] as const;
export const SLOTS = ['aft', 'mid', 'fore'] as const;
export const MODULE_IDS = [
  'armor',
  'bunks',
  'capacitor',
  'workshop',
  'turbine',
  'smelter',
  'crane',
  'rangefinder',
] as const;
export const HULLS = ['gunboat', 'cutter', 'tug', 'trader'] as const;
export const DEFAULT_CHART = 'tern';
export const CHART_IDS = [DEFAULT_CHART, 'open', 'reef', 'wide', 'lanes'] as const;
export type Room = (typeof ROOMS)[number];
export type DeckSlot = (typeof SLOTS)[number];
export type ModuleId = (typeof MODULE_IDS)[number];
export type Hull = (typeof HULLS)[number];
export type ChartId = (typeof CHART_IDS)[number];
export type Deck = [ModuleId | null, ModuleId | null, ModuleId | null];
export type SiteKind = 'home' | 'yard' | 'station' | 'passage' | 'lighthouse';
export type Build = 'none' | 'bot' | { module: ModuleId; slot: DeckSlot };
export interface Site {
  id: number;
  kind: SiteKind;
  sector: number | null;
  name: string;
  owner: number | null;
  region?: 'sheltered' | 'frontier';
  position?: { x: number; y: number };
  shortName?: string;
  startingBots?: number;
}
export interface Ship extends Player {
  site: number;
  vp: number;
  titanium: number;
  energy: number;
  hull: Hull;
  deck: Deck;
  broken: Room[];
}
export interface Bot {
  id: number;
  name: string;
  ship: number | null;
  shore: number | null;
}
export interface Order {
  turn: number;
  path: number[];
  lift: boolean;
  fire: { target: number; room: Room } | null;
  shore: number | null;
  build: Build;
}
export interface MatchOptions {
  campaign?: boolean;
  bonusSeats?: number[];
  seed?: number;
  hulls?: Hull[];
  chartId?: ChartId;
  course?: ChartId[];
}
export type CardId = 'beacon' | 'lens' | 'broadside' | 'raid' | 'strait' | 'shipyard' | 'last';
export interface Objective {
  id: CardId;
  name: string;
  kind: 'Race' | 'Hold';
  text: string;
  vp: number;
}
export interface Reading {
  round: number;
  current: boolean;
  aboard: number;
  titanium: number;
  energy: number;
  bestBeat: number;
  bestGunBeat: number;
  hull: Hull;
  deck: Deck;
  broken: Room[];
}
export interface Preview {
  legal: boolean;
  beat: number;
  gunBeat: number;
  winchBeat: number;
  completion: number | null;
  cost: number;
  aboard: number;
  warnings: string[];
}
export interface MatchEvent {
  beat: number | null;
  text: string;
  site?: number;
  actor?: number;
  kind?: 'fire' | 'return' | 'damage' | 'tow' | 'repair' | 'lift' | 'capture' | 'tie' | 'build';
}
export interface ChartResult {
  chart: number;
  scores: number[];
  outposts: number[];
  winners: number[];
}
export interface RoundReport {
  turn: number;
  round: number;
  chart: number;
  chartId: ChartId;
  card: Objective | null;
  events: MatchEvent[];
  scored: number[];
  startSites: number[];
  endSites: number[];
  orders: Order[];
  chartResult: ChartResult | null;
}
export const CAPTAINS = ['Blue', 'Gold', 'Coral', 'Jade'];
export function captainName(roster: readonly Player[], slot: number): string {
  const player = roster[slot];
  if (!player) return 'Captain';
  return roster.some((other) => other.slot !== slot && other.name === player.name)
    ? player.name + ' (flag ' + (slot + 1) + ')'
    : player.name;
}
