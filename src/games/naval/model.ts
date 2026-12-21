import type { Player } from '../contract';

export type SiteKind = 'home' | 'yard' | 'station' | 'lighthouse';
export type Action = 'none' | 'lift' | 'jam';
export type Build = 'none' | 'bot' | 'gate';
export interface Site { id: number; kind: SiteKind; sector: number | null; name: string; owner: number | null; gate: boolean }
export interface Ship extends Player { site: number; vp: number; titanium: number; energy: number }
export interface Bot { id: number; name: string; ship: number | null; shore: number | null }
export interface Order { turn: number; path: number[]; action: Action; target: number | null; shore: number | null; build: Build }
export interface MatchOptions { campaign?: boolean; bonusSeats?: number[]; seed?: number }
export type CardId = 'beacon' | 'lens' | 'raid' | 'strait' | 'harbor' | 'holds' | 'last';
export interface Objective { id: CardId; name: string; kind: 'Race' | 'Hold'; text: string; vp: number }
export interface Reading { round: number; current: boolean; aboard: number; titanium: number; energy: number; bestBeat: number }
export interface Preview { legal: boolean; beat: number; completion: number | null; cost: number; aboard: number; warnings: string[] }
export interface MatchEvent { beat: number | null; text: string; site?: number; actor?: number; kind?: 'jam' | 'lift' | 'capture' | 'tie' | 'build' }
export interface ChartResult { chart: number; scores: number[]; outposts: number[]; winners: number[] }
export interface RoundReport { turn: number; round: number; chart: number; card: Objective | null; events: MatchEvent[]; scored: number[]; startSites: number[]; orders: Order[]; chartResult: ChartResult | null }
export const CAPTAINS = ['Blue', 'Gold', 'Coral', 'Jade', 'Violet', 'Azure'];

/** Flags distinguish captains with the same display name in text-only reports. */
export function captainName(roster: readonly { slot: number; name: string }[], slot: number): string {
  const player = roster[slot];
  if (!player) return 'Captain';
  const shared = roster.some(other => other.slot !== slot && other.name === player.name);
  return shared ? `${player.name} (flag ${slot + 1})` : player.name;
}
