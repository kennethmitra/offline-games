import { buildName, ROOM_NAMES } from '../systems';
import { CHARTS, chartSites } from '../chart';
import type { NavalGame } from '../game';
import type { ChartResult, Order, RoundReport, Site } from '../model';
import { button, flag, iconButton, safe, shipName } from './kit';
import { icon } from './symbols';
import { chartPlayback } from './chart';

export function revealGate(report:RoundReport,game:NavalGame): string {
  return `<div class="ll-overland"><div class="ll-curtain ll-reveal-gate">
    <div class="ll-curtain-nav">${iconButton('menu','Voyage menu','menu')}</div>
    <div class="ll-wait-signal">${icon('signals',77)}</div><p class="ll-round-label">Round ${report.round} of 8${game.charts===3?` · Chart ${report.chart}`:''}</p>
    <h1 tabindex="-1">All flags in</h1><p>Every captain has sealed an order. Bring the fleet together for the reveal.</p>
    ${button('reveal','Reveal round',{style:'ll-primary ll-full',end:'arrow',test:'reveal-round'})}
  </div></div>`;
}
function publicOrder(game:NavalGame,sites:Site[],order:Order,origin:number): string {
  const course=order.path.length===2 ? 'Boost via '+sites[order.path[0]].name+' to '+sites[order.path[1]].name :
    order.path.length===1 ? 'Sail to '+sites[order.path[0]].name : 'Stay at '+sites[origin].name;
  const rooms=[order.lift?'Lift':'',order.fire?'Fire at '+shipName(game,order.fire.target)+' · '+ROOM_NAMES[order.fire.room]:''].filter(Boolean);
  return [course,...rooms].join(' · ');
}
function fullLog(game:NavalGame,report:RoundReport,open=false): string {
  const sites=chartSites(report.orders.length,report.chart,report.chartId);
  return `<details class="ll-details"><summary>Revealed orders</summary><ul class="ll-revealed-orders">${report.orders.map((order,i)=>{
    const origin=report.startSites[i];
    const crew=order.shore===null ? 'No crew transfer' : 'Leave '+order.shore+' ashore at '+sites[origin].name;
    const build=order.build==='none'?'No build':buildName(order.build);
    return `<li>${flag(i)}<span><b>${safe(shipName(game,i))}</b><small>${safe(publicOrder(game,sites,order,origin))}</small><small>${safe(crew)} · ${build}</small></span></li>`;
  }).join('')}</ul></details>
    <details class="ll-details" ${open?'open':''}><summary>Full round log</summary><ol class="ll-log-list">${report.events.map(event=>`<li>${event.beat!==null?`<b>Beat ${event.beat}</b> `:''}${safe(event.text)}</li>`).join('')}</ol></details>`;
}
function timeline(step:number): string {
  return `<div class="ll-beat-track" role="group" aria-label="Reveal timeline">${[1,2,3,4].map(n=>
    `<button type="button" data-act="report-step" data-value="${n}" aria-label="Show beat ${n}" aria-pressed="${step===n}"
    class="ll-beat-key ${step>=n?'ll-reached':''}"><span>${n}</span></button>`).join('')}<button type="button" data-act="report-step" data-value="5" class="ll-beat-key ${step===5?'ll-reached':''}" aria-label="Show round result" aria-pressed="${step===5}"><span>${icon('flag',18)}</span></button></div>`;
}
function reportPanel(game:NavalGame,report:RoundReport,step:number): string {
  const played=report.events.filter(e=>e.beat===step);
  const scored=report.scored.map(slot=>shipName(game,slot));
  let title='',body='',mark='';
  if(step===0) {
    title='Ships under way'; body='The fleet reveals its orders and sails.'; mark='ship';
  } else if (step<=4) {
    title='Beat '+step; body=played.length ? '' : 'No action completes on this beat.'; mark=played.length ? 'signals':'clock';
  } else {
    title=report.card ? scored.length ? scored.join(' & ')+' score' + (scored.length===1?'s':'') : 'No objective claimed' : 'Opening round complete';
    body=report.card ? `${report.card.name} · ${scored.length ? report.card.vp+' VP each' : '0 VP awarded'}` : 'The objective race begins in round 2.';
    mark=scored.length ? 'trophy':'flag';
  }
  return `${chartPlayback(game,report,step)}
    <div class="ll-playback-copy" aria-live="polite"><span class="ll-result-glyph">${icon(mark,23)}</span><h2>${safe(title)}</h2>${body?`<p>${safe(body)}</p>`:''}
    ${step>0 && step<=4 && played.length ? `<ul>${played.map(e=>`<li>${safe(e.text)}</li>`).join('')}</ul>` : ''}</div>
    ${timeline(step)}`;
}
function rankedChart(game:NavalGame,result:ChartResult): string {
  const ranked=game.ships.map(s=>s.slot).sort((a,b)=>result.scores[b]-result.scores[a] || result.outposts[b]-result.outposts[a] || a-b);
  return `<ol class="ll-ranking">${ranked.map(slot=>`<li>${flag(slot)}<span><b>${safe(shipName(game,slot))}</b><small>${result.outposts[slot]} outposts</small></span><strong>${result.scores[slot]} <small>VP</small></strong></li>`).join('')}</ol>`;
}
export function publicReport(game:NavalGame,report:RoundReport): string {
  return `<p class="ll-intro">Round ${report.round}${game.charts===3 ? ' · Chart '+report.chart:''} · ${safe(report.card?.name ?? 'Opening waters')}</p>
    ${report.scored.length ? `<p class="ll-report-score">${icon('trophy')}${safe(report.scored.map(slot=>shipName(game,slot)).join(' & '))} earned ${report.card?.vp ?? 0} VP.</p>` : ''}
    ${fullLog(game,report,true)}${report.chartResult ? rankedChart(game,report.chartResult):''}`;
}
export function revealScreen(game:NavalGame,report:RoundReport,step:number): string {
  const next=game.done?'Final standings':report.chartResult?'Start next chart':'Next round';
  return `<div class="ll-overland ll-reveal"><div class="ll-framed-screen">
  <div class="ll-reveal-title"><h1 tabindex="-1">Round ${report.round} reveal</h1>
  <span>${game.charts===3 ? 'Chart '+report.chart+' · ':''}${safe(report.card?.name ?? 'Opening waters')}</span></div>
  <div class="ll-reveal-sheet">${reportPanel(game,report,step)}
  ${step<5 ? button('skip-reveal','Skip to result',{style:'ll-secondary ll-full',end:'boost',test:'skip-reveal'}) :
    `${report.chartResult?`<h3 class="ll-row-head">Chart ${report.chart} standings</h3>${rankedChart(game,report.chartResult)}`:''}
    ${button('dismiss-report',next,{style:'ll-primary ll-full',end:'arrow',test:'next-round'})}
    ${fullLog(game,report)}`}
  </div></div></div>`;
}
export function standings(game:NavalGame): string {
  const ranked=game.ranks();
  return `<div class="ll-ranking-head"><h3>${CHARTS[game.chartId].name} · Chart ${game.chart}</h3><span>Round ${game.round} / 8</span></div>
  <ol class="ll-ranking">${ranked.map(slot=>{ const ship=game.ships.find(s=>s.slot===slot)!; return `<li>${flag(slot)}<span><b>${safe(ship.name)}</b><small>${game.ports(slot)} outposts</small></span><strong>${ship.vp} <small>VP</small></strong></li>`; }).join('')}</ol>
  ${game.charts===3 ? campaignScores(game) : ''}`;
}
function campaignScores(game:NavalGame): string {
  const finished=game.results.length;
  const slots=game.ships.map(s=>s.slot).sort((a,b)=>(game.totals[b]??0)-(game.totals[a]??0)||a-b);
  return `<div class="ll-ranking-head"><h3>Campaign totals</h3><span>${finished} / 3 charts complete</span></div><ol class="ll-ranking">
  ${slots.map(slot=>`<li>${flag(slot)}<b>${safe(shipName(game,slot))}</b><strong>${game.totals[slot] ?? 0} <small>VP</small></strong></li>`).join('')}</ol>`;
}
export function finalScreen(game:NavalGame): string {
  const winners=game.winners(), campaign=game.charts===3;
  const names=winners.map(slot=>shipName(game,slot));
  return `<div class="ll-overland ll-finish"><div class="ll-framed-screen">
  <div class="ll-finish-head"><span class="ll-trophy-mark">${icon('trophy',50)}</span>
  <p class="ll-round-label">${campaign ? 'Three-chart campaign complete':'Eight rounds complete'}</p>
  <h1 tabindex="-1">${safe(names.join(' & '))}<br><em>${winners.length===1 ? 'wins!' : 'share the win!'}</em></h1></div>
  <div class="ll-reveal-sheet">${campaign ? campaignScores(game) : standings(game)}
  ${campaign ? game.results.map(r=>`<details class="ll-details"><summary>Chart ${r.chart} result</summary>${rankedChart(game,r)}</details>`).join(''):''}
  ${button('last-report','Last round log',{glyph:'log',style:'ll-secondary ll-full'})}
  ${button('new-game','New voyage',{style:'ll-primary ll-full',end:'arrow',test:'new-voyage'})}</div>
  </div></div>`;
}
