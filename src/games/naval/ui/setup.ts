import type { GameController } from '../controller';
import { CAPTAINS } from '../model';
import { loadPlayerName, loadRadioSettings, loadString } from '../../../settings';
import { audioCheck, button, flag, iconButton, safe, sectionTitle, shipName, statusLine } from './kit';
import { compassRose, icon } from './symbols';

export interface SetupState {
  page: 'title' | 'setup';
  mode: 'local' | 'acoustic';
  role: 'host' | 'crew';
  count: number;
  campaign: boolean;
  bonus: Set<number>;
  name: string;
  localNames: string[];
}
export const initialSetup = (): SetupState => ({
  page: 'title', mode: 'local', role: 'host', count: 4, campaign: false, bonus: new Set(), name: loadPlayerName(),
  localNames: CAPTAINS.map((_, slot) => loadString('last-light.local-name.' + slot, slot === 0 ? loadPlayerName() : '')),
});

export function titleScreen(): string {
  return `<div class="ll-cover">
    <div class="ll-cover-art" aria-hidden="true"></div><div class="ll-cover-shade" aria-hidden="true"></div>
    <div class="ll-cover-inner">
      <div class="ll-cover-title"><div class="ll-title-flourish" aria-hidden="true"><i></i>${icon('beacon', 25)}<i></i></div>
      <h1 aria-label="Last Light" tabindex="-1"><span>Last</span><span>Light</span></h1>
      <p>Secret orders at sea</p></div>
      <div class="ll-cover-launch"><div class="ll-game-facts"><span>${icon('fleet', 17)}3–6 captains</span><i></i><span>${icon('flag', 16)}8 rounds</span></div>
        ${button('setup', 'Set sail', {style:'ll-primary ll-cover-cta', end:'arrow', test:'set-sail'})}
        <nav class="ll-cover-tools" aria-label="Game tools">
          ${button('guide', 'How to play', {style:'ll-cover-guide', glyph:'book'})}
          ${audioCheck('ll-cover-guide')}
        </nav>
      </div>
    </div></div>`;
}

function modeButtons(state: SetupState): string {
  return `<div class="ll-mode-pair">
    ${button('mode', 'One phone', { value:'local', glyph:'phone', style:'ll-mode', selected:state.mode === 'local', test:'mode-local' })}
    ${button('mode', 'Nearby phones', { value:'acoustic', glyph:'link', style:'ll-mode', selected:state.mode === 'acoustic', test:'mode-acoustic' })}
  </div>`;
}
function radioPreferences(): string {
  const { modem, audio } = loadRadioSettings();
  const volume = audio.volume === 0 ? 'Transmit muted' : `${Math.round(audio.volume * 100)}% transmit`;
  return `<div class="ll-table-radio"><span data-testid="table-radio-settings">${(modem.carrierHz / 1000).toFixed(1)} kHz · ${volume}</span>
    ${audioCheck('ll-radio-link')}</div>`;
}
function duration(state: SetupState): string {
  return `<fieldset class="ll-field"><legend>Voyage</legend><div class="ll-segments">
    ${button('duration','Single chart',{value:'match', selected:!state.campaign, test:'single-chart'})}
    ${button('duration','Three-chart campaign',{value:'campaign', selected:state.campaign, test:'three-chart-campaign'})}
  </div><p>${state.campaign ? 'Three eight-round charts. Rotate Homes and add each captain’s VP.' : 'One eight-round match. Most VP wins.'}</p></fieldset>`;
}
function bonusSwitches(state: SetupState, roster: {slot:number;name:string}[]): string {
  return `<fieldset class="ll-field ll-bonus-field"><legend>New captains</legend>
  <p>Tap a flag to give that captain a fifth bot aboard.</p><div class="ll-bonus-flags" data-count="${roster.length}">${roster.map(({slot,name}) =>
    `<button type="button" data-act="bonus" data-value="${slot}" data-testid="bonus-${slot}" class="ll-bonus"
       aria-label="Extra starting bot for ${safe(name)}" aria-pressed="${state.bonus.has(slot)}">
       ${flag(slot)}<span>${safe(name)}</span><i aria-hidden="true">${icon(state.bonus.has(slot) ? 'check':'plus', 13)}</i></button>`).join('')}</div></fieldset>`;
}

export function localNameFields(state: SetupState): string {
  return `<div class="ll-local-names">${CAPTAINS.slice(0, state.count).map((color, slot) =>
    `<label>${flag(slot)}<span class="ll-visually-hidden">Name for flag ${slot + 1}</span>
      <input data-seat-name="${slot}" autocomplete="off" placeholder="${color}" value="${safe(state.localNames[slot])}"></label>`).join('')}
    ${button('save-names','Done',{style:'ll-primary ll-full'})}</div>`;
}

export function setupScreen(state: SetupState, controller: GameController): string {
  const {busy,status} = controller.state;
  const roster = CAPTAINS.slice(0,state.count).map((color,slot) => ({slot,name:state.localNames[slot].trim() || color}));
  const local = state.mode === 'local';
  const host = state.role === 'host';
  return `<div class="ll-overland"><div class="ll-framed-screen">${sectionTitle('Gather your fleet', 'title')}
    <div class="ll-setup-sheet"><fieldset class="ll-field"><legend>Play together</legend>${modeButtons(state)}</fieldset>
    ${local ? `<fieldset class="ll-field"><legend>Captains at the table</legend><div class="ll-counts">
      ${[3,4,5,6].map(n => button('count',String(n),{value:n, selected:n===state.count,test:`captain-count-${n}`})).join('')}
      </div>${button('local-names','Player names',{style:'ll-radio-link',glyph:'crew',end:'arrow'})}</fieldset>${duration(state)}${bonusSwitches(state, roster)}` :
      `<fieldset class="ll-field"><legend>Acoustic table</legend><div class="ll-segments">
      ${button('role','Host a table',{value:'host',selected:host})}${button('role','Join a table',{value:'crew',selected:!host})}</div>
      <p>${host ? 'Put the host within earshot of every captain. Captains can seal their orders at the same time.' : 'Place your phone near the host. Allow microphone access to exchange orders by sound.'}</p>
      ${radioPreferences()}</fieldset>
      <label class="ll-name-label" for="ll-name">Name</label><input id="ll-name" data-name-input maxlength="24" autocomplete="nickname" autocapitalize="words" placeholder="Your name" value="${safe(state.name)}" />
      ${host ? duration(state) : ''}` }
    ${!local && controller.state.resumeHost ? button('resume-host','Resume hosted match',{style:'ll-secondary ll-full',glyph:'reset',disabled:busy,test:'resume-host'}) : ''}
    ${!local && status ? statusLine(status) : ''}
    ${button(local ? 'start-local' : host ? 'host-table' : 'join-table', local ? (state.campaign ? 'Start campaign' : 'Start match') : (host ? 'Open table' : 'Join table'),
      {glyph:local ? 'helm':'link', style:'ll-primary ll-full', end:'arrow', disabled:busy, test:local?'start-local':host?'open-table':'join-table'})}
    </div></div></div>`;
}

export function lobby(state: SetupState, controller: GameController): string {
  const {kind,players,status,busy,seat} = controller.state;
  const host = kind === 'host';
  return `<div class="ll-overland"><div class="ll-framed-screen">${sectionTitle('Acoustic table', 'leave')}
    <div class="ll-setup-sheet"><div class="ll-lobby-head">${icon('link',32)}<div><h2>${host ? 'Gather your captains' : 'Waiting for the host'}</h2>
      <p>${host ? 'Start when 3–6 captains have joined.' : 'Stay close while the host gathers the fleet.'}</p></div></div>
      ${statusLine(status)}<h3 class="ll-row-head">Captains aboard <span>${players.length} / 6</span></h3>
      <ul class="ll-roster">${players.map(player => `<li>${flag(player.slot)}<b>${safe(player.name)}</b>${player.slot === 0 ? '<span>Host</span>' : '' }${player.slot === seat ? '<span>You</span>' : ''}</li>`).join('')}</ul>
      ${host ? `${duration(state)}${bonusSwitches(state,players)}${button('start-host',state.campaign ? 'Start campaign' : 'Start match',{style:'ll-primary ll-full',end:'arrow',disabled:busy || players.length < 3 || players.length > 6,test:'start-host'})}` : button('sync','Request update',{glyph:'link',style:'ll-secondary ll-full', disabled:busy})}
      ${audioCheck('ll-lobby-radio')}
    </div></div></div>`;
}

export function handoff(controller: GameController): string {
  const {game,state} = controller;
  const seat=state.seat!;
  return `<div class="ll-overland ll-handoff"><div class="ll-curtain">
    <div class="ll-curtain-nav">${iconButton('guide','How to play','book')}${iconButton('menu','Voyage menu','menu')}</div>
    <div class="ll-privacy-flag">${compassRose()}${flag(seat,true)}</div>
    <div class="ll-curtain-copy"><p class="ll-round-label">Round ${game.round} of 8${game.charts === 3 ? ` · Chart ${game.chart} of 3` : ''}</p>
    <h1 tabindex="-1">Pass to<br><em>${safe(shipName(game,seat))}</em></h1>
    <p>Hand the phone to the captain flying flag ${seat+1}. Their orders open on the next tap.</p></div>
    ${button('ready','Open my orders',{style:'ll-primary ll-full',glyph:'lock',end:'arrow',test:'open-orders'})}
    </div></div>`;
}

export function sealedWait(controller: GameController): string {
  const {game,state} = controller;
  return `<div class="ll-overland"><div class="ll-curtain"><div class="ll-curtain-nav">${iconButton('menu','Voyage menu','menu')}</div>
    <div class="ll-wait-signal">${icon('signals',63)}</div><h1 tabindex="-1">Orders sealed</h1><p>Round ${game.round} reveals when every captain has sealed an order.</p>
    <ul class="ll-roster ll-seals">${game.ships.map(ship => `<li>${flag(ship.slot)}<b>${safe(ship.name)}</b>
      <span>${state.locked.includes(ship.slot) ? 'Sealed':'Planning'}</span>${icon(state.locked.includes(ship.slot) ? 'check':'clock',16)}</li>`).join('')}</ul>
    ${statusLine(state.status)}
    ${state.kind==='crew' ? button('sync','Request update',{glyph:'link',style:'ll-secondary ll-full',disabled:state.busy}) : ''}
    ${state.kind==="host" ? button('away','An absent captain',{style:'ll-text',glyph:'crew'}):''}
  </div></div>`;
}
