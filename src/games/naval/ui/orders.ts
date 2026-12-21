import type { NavalGame } from '../game';
import type { GameController } from '../controller';
import type { Order } from '../model';
import { chart, courseSummary, type ChartMode } from './chart';
import { button, destination, flag, iconButton, safe, shipFor, shipName, siteName, stat, statusLine } from './kit';
import { icon } from './symbols';
import { crewDoor, flagshipStations } from './flagship';

function objectives(game:NavalGame): string {
  const now=game.objective(), next=game.objective(1);
  return `<button type="button" data-act="objectives" data-testid="objective-cards" class="ll-objective" aria-label="View objective cards. ${safe(now?.name ?? 'Opening waters')}${next ? '. Next, '+safe(next.name):''}">
  <span class="ll-objective-icon">${icon(now?.id==='last' || now?.id==='beacon' || now?.id==='lens' ? 'beacon' : 'flag', 29)}</span>
  <span class="ll-objective-main"><span class="ll-objective-title"><strong>${safe(now?.name ?? 'Opening waters')}</strong>
  ${now ? `<span class="ll-vp">${now.vp} VP</span>` : ''}</span>
  <span class="ll-card-brief">${safe(now?.text ?? 'Capture an outpost and put its bots to work.')}</span>
  ${next ? `<span class="ll-next-card"><b>Next</b> ${safe(next.name)} <span>· ${next.vp} VP</span> ${icon('arrow',13)}</span>` : ''}
  </span></button>`;
}
export function objectiveCards(game:NavalGame): string {
  return `<div class="ll-card-stack">${[0,1].map(offset=>{
    const card=game.objective(offset);
    if(!card && offset) return '';
    return `<section><div class="ll-card-round">Round ${game.round+offset} · ${offset?'Up next':'In play'}</div>
    <h3>${safe(card?.name ?? 'Opening waters')}</h3>
    ${card ? `<p class="ll-card-kind">${card.kind} · ${card.vp} VP</p><p>${safe(card.text)}</p>` :
      '<p>Round 1 has no objective. Sail to your Tidal Station and Lift to capture it.</p>'}</section>`;
  }).join('')}</div>`;
}
function actionChoices(order:Order): string {
  return `<div class="ll-action-choices" role="group" aria-label="Choose your action">
    ${button('action','None',{value:'none',selected:order.action==='none',style:'ll-action-key',glyph:'anchor',test:'action-none'})}
    ${button('action','Lift',{value:'lift',selected:order.action==='lift',style:'ll-action-key',glyph:'lift',test:'action-lift'})}
    ${button('action','Jam',{value:'jam',selected:order.action==='jam',style:'ll-action-key',glyph:'jam',test:'action-jam'})}
  </div>`;
}

export function plan(controller:GameController,seat:number,order:Order,boosting:boolean,chartMode:ChartMode,suggested:boolean): string {
  const {game,state}=controller;
  const ship=shipFor(game,seat), stats=game.preview(seat,order);
  return `<div class="ll-bridge"><header class="ll-bridge-bar"><div class="ll-captain-id">${flag(seat)}
    <div><h1 tabindex="-1">${safe(ship.name)}</h1><p>Round <b>${game.round}</b> / 8${game.charts===3?` · Chart ${game.chart} / 3`:''}</p></div></div>
    <div class="ll-bridge-right"><div class="ll-hud">${stat('energy',ship.energy,'energy')}${stat('titanium',ship.titanium,'titanium')}${stat('trophy',ship.vp,'VP')}</div>
    ${iconButton('menu','Voyage menu','menu')}</div></header>
    <div class="ll-bridge-layout"><div class="ll-chart-column">${objectives(game)}${chart(game,seat,order,boosting,chartMode)}
    <div class="ll-chart-subnav">${button('intel','Ship intel',{glyph:'eye',style:'ll-chart-link',test:'ship-intel'})}
    ${button('standings','Fleet standings',{glyph:'trophy',style:'ll-chart-link'})}
    ${game.reports.length ? button('last-report','Round log',{glyph:'log',style:'ll-chart-link'}) : ''}</div></div>
    <section class="ll-order-column" aria-label="Private orders">
      <div class="ll-orders-heading"><h2>Your orders</h2>${button('suggest','Use suggested move',{style:'ll-suggest',glyph:suggested?'check':'spark',test:'suggest-order'})}</div>
      ${suggested ? '<p class="ll-visually-hidden" role="status">Suggested move plotted. You can still change it.</p>' : ''}
      <div class="ll-course-heading"><span class="ll-order-symbol">${icon('route',20)}</span><div><h3>Course</h3><p>${safe(courseSummary(game,seat,order))}</p></div>
      <div class="ll-course-toggles">${button('stay','Stay',{style:'ll-small-key',selected:!order.path.length&&!boosting,test:'stay'})}
      ${button('boost','Boost',{style:'ll-small-key',glyph:'boost',selected:boosting||order.path.length===2,test:'boost'})}</div></div>
      <div class="ll-action-heading"><h3>Action</h3><span>Lift or Jam costs 1 energy</span></div>
      ${actionChoices(order)}
      ${order.action==='jam' ? button('jam-target',order.target===null ? 'Choose a rival' : 'Target · '+shipName(game,order.target),{style:'ll-target',glyph:'jam',end:'down'}) : ''}
      ${crewDoor(stats.aboard)}
      ${order.shore!==null || order.build!=='none' ? `<p class="ll-order-extra">${[
        order.shore!==null?order.shore+' bots ashore':'', order.build==='bot'?'New bot · 3 titanium':order.build==='gate'?'Tide gate · 4 titanium':''].filter(Boolean).join(' · ')}</p>`:''}
      ${stats.warnings.length ? `<div class="ll-warnings" role="status">${icon('warning',19)}<ul>${stats.warnings.map(msg=>`<li>${safe(msg)}</li>`).join('')}</ul></div>`:''}
      ${state.status ? statusLine(state.status) : ''}
      <div class="ll-order-rail"><div class="ll-order-preview" aria-live="polite"><span class="ll-preview-disc">${icon('clock',21)}</span>
      <div><strong>${stats.beat<=4 ? 'Beat '+stats.beat : 'Too slow'}</strong><span>${stats.cost} energy${stats.completion!==null && stats.completion!==stats.beat ? ` · Completes ${stats.completion}`:''}</span></div></div>
      ${button('seal','Seal orders',{style:'ll-primary ll-seal',glyph:'lock',disabled:state.busy||!stats.legal,test:'seal-orders'})}</div>
    </section></div></div>`;
}

export function targetList(game:NavalGame, seat:number, order:Order): string {
  return `<p class="ll-intro">Jam stops your rival’s unfinished action if both ships end at ${safe(siteName(game,destination(game,seat,order)))}.</p><div class="ll-targets">
  ${game.ships.filter(s=>s.slot!==seat).map(s=>`<button class="ll-rival-choice" type="button" data-act="target" data-value="${s.slot}" data-testid="jam-target-${s.slot}" aria-pressed="${order.action==='jam'&&order.target===s.slot}">
    ${flag(s.slot)}<span><b>${safe(s.name)}</b><small>At ${safe(siteName(game,s.site))}</small></span>${icon(order.action==='jam'&&order.target===s.slot?'check':'arrow')}</button>`).join('')}</div>`;
}
export function crewBounds(game:NavalGame,seat:number,order:Order) {
  const ship=shipFor(game,seat),site=game.sites[ship.site],shore=game.berths(site.id).length,aboard=game.fleet(seat).length;
  const eligible=site.owner===seat && (site.kind==='yard'||site.kind==='station');
  return {site,shore,aboard,eligible,count:order.shore ?? shore,max:Math.min(3,shore+aboard-1)};
}
export function crewAndBuild(game:NavalGame,seat:number,order:Order): string {
  const {site,shore,aboard,eligible,count,max}=crewBounds(game,seat,order);
  const fleet=game.fleet(seat), berths=game.berths(site.id);
  return `${flagshipStations(game,seat,order)}<section class="ll-crew-sheet"><h3>Crew at ${safe(site.name)}</h3>
    ${eligible ? `<p>Set the number of bots to leave at berth before sailing.</p>
      <div class="ll-crew-stepper"><div><strong>${count}</strong><span> / 3 ashore</span></div><div>
      ${button('shore','Reduce',{title:'Move one bot aboard',glyph:'minus',value:-1,disabled:count<=0,style:'ll-step',test:'board-bot'})}
      ${button('shore','Add',{title:'Move one bot ashore',glyph:'plus',value:1,disabled:count>=max,style:'ll-step',test:'land-bot'})}</div></div>
      <p class="ll-quiet">${aboard+shore-count} aboard after crew moves.</p>` :
      '<p>Move bots when your flagship starts a round at a Yard or Tidal Station you own.</p>'}
    <details class="ll-details"><summary>Bot roster · ${aboard} aboard</summary><p><b>Flagship</b><br>${fleet.map(bot=>safe(bot.name)).join(' · ')}</p>
    ${berths.length ? `<p><b>Berths here</b><br>${berths.map(bot=>safe(bot.name)).join(' · ')}</p>` : ''}</details></section>
    <section class="ll-build-sheet"><h3>Build after production</h3><p>End at a site you own and pay from your hold.</p>
    <div class="ll-build-options">${[
      ['none','Skip build','Keep your titanium.','anchor'],['bot','New bot','3 titanium · Joins your flagship.','bot'],['gate','Tide gate','4 titanium · Own the Yard you finish at.','gate']
    ].map(([key,label,detail,glyph])=>`<button class="ll-build-option" type="button" data-act="build" data-value="${key}" data-testid="build-${key}" aria-pressed="${order.build===key}">
      ${icon(glyph,24)}<span><b>${label}</b><small>${detail}</small></span>${icon(order.build===key?'check':'plus',17)}</button>`).join('')}</div></section>
    ${button('close-sheet','Back to orders',{style:'ll-primary ll-full',end:'arrow'})}`;
}

export function awayCaptains(controller:GameController): string {
  const {state,game}=controller;
  const pending=game.ships.filter(s=>s.slot!==state.seat && !state.locked.includes(s.slot));
  return `<p class="ll-intro">After the table agrees aloud, record Stay with no action for the captain who stepped away.</p>
    <div class="ll-choices">${pending.length ? pending.map(s=>button('stand-in','Record Stay for '+s.name,{value:s.slot,glyph:'anchor',style:'ll-choice',disabled:state.busy})).join('') : '<p class="ll-quiet">Every other captain has sealed an order.</p>'}</div>`;
}
