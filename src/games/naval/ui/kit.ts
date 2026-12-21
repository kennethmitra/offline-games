import type { NavalGame } from '../game';
import type { Order, Ship } from '../model';
import { captainName } from '../model';
import { icon } from './symbols';

export const flagColors = ['#65b4ee', '#f4bc55', '#fa8467', '#67c8a6', '#bb98df', '#73d8de'];
export const safe = (value: string | number): string => String(value).replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

interface ButtonOptions {
  glyph?: string; style?: string; value?: string | number; selected?: boolean;
  disabled?: boolean; title?: string; test?: string; end?: string;
}
export function button(action: string, label: string, opts: ButtonOptions = {}): string {
  const { glyph, style = '', value, selected, disabled, title, test, end } = opts;
  return `<button type="button" class="ll-button ${style}" data-act="${action}"
    ${value !== undefined ? `data-value="${safe(value)}"` : ''}
    ${test ? `data-testid="${test}"` : ''}
    ${selected !== undefined ? `aria-pressed="${selected}"` : ''}
    ${disabled ? 'disabled' : ''} ${title ? `aria-label="${safe(title)}" title="${safe(title)}"` : ''}>
    ${glyph ? icon(glyph) : ''}<span>${safe(label)}</span>${end ? icon(end) : ''}</button>`;
}
export function audioCheck(style: string, end = false): string {
  return `<a class="ll-button ${style}" href="?radio=1">${icon('link', 18)}<span>Audio check</span>${end ? icon('arrow') : ''}</a>`;
}
export function iconButton(action: string, label: string, glyph: string, value?: number): string {
  return `<button type="button" class="ll-icon-button" data-act="${action}" ${value !== undefined ? `data-value="${value}"` : ''}
    title="${safe(label)}" aria-label="${safe(label)}">${icon(glyph)}</button>`;
}
export function flag(slot: number, big = false): string {
  const swatch = flagColors[slot % flagColors.length];
  return `<span class="ll-flag${big ? ' ll-flag-big' : ''}" style="--flag:${swatch}" aria-hidden="true">
    <svg viewBox="0 0 39 37" focusable="false"><path class="ll-flag-back" d="M5 2h29v23L20 34 5 25Z"/>
    <path class="ll-flag-face" d="M7 3h25v20L20 31 7 23Z"/><path class="ll-flag-fold" d="M28 4h3v18l-11 7 8-8Z"/>
    <text x="19.5" y="21.5" text-anchor="middle">${slot + 1}</text></svg></span>`;
}
export function shipName(game: NavalGame, slot: number): string {
  return captainName(game.ships, slot);
}
export function shipFor(game: NavalGame, slot: number): Ship {
  return game.ships.find(ship => ship.slot === slot)!;
}
export function siteName(game: NavalGame, id: number): string {
  return game.sites[id]?.name ?? 'Unknown site';
}
export function destination(game: NavalGame, seat: number, order: Order): number {
  return order.path.at(-1) ?? shipFor(game, seat).site;
}
export function courseText(game: NavalGame, seat: number, order: Order): string {
  return [shipFor(game, seat).site, ...order.path].map(id => siteName(game, id)).join(' → ');
}
export function statusLine(status: string): string {
  return status ? `<p class="ll-status" role="status">${icon('link', 16)}<span>${safe(status)}</span></p>` : '';
}
export function stat(glyph: string, amount: number, name: string): string {
  return `<span class="ll-stat ll-stat-${glyph}" title="${safe(name)}" aria-label="${amount} ${safe(name)}">${icon(glyph, 16)}<b>${amount}</b></span>`;
}
export function sectionTitle(title: string, backAction: string): string {
  return `<header class="ll-screen-head">${iconButton(backAction, 'Back', 'back')}<h1 tabindex="-1">${safe(title)}</h1></header>`;
}
export function sheet(title: string, content: string, wide = false): string {
  return `<dialog class="ll-sheet${wide ? ' ll-sheet-wide' : ''}" aria-labelledby="ll-sheet-title">
    <div class="ll-sheet-grip" aria-hidden="true"></div><header class="ll-sheet-head"><h2 id="ll-sheet-title">${safe(title)}</h2>
    ${iconButton('close-sheet', 'Close', 'close')}</header><div class="ll-sheet-content">${content}</div></dialog>`;
}
