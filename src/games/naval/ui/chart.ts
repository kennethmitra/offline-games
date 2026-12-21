import { CHARTS, chartEdges, chartSites, isStrait, productionPerBot } from '../chart';
import { TYPES, MODULES, ROOM_NAMES } from '../systems';
import type { NavalGame } from '../game';
import type { Order, RoundReport, Site } from '../model';
import { button, courseText, destination, flag, flagColors, iconButton, safe, shipFor, shipName, siteName, stat } from './kit';
import { compassRose, icon, siteMark } from './symbols';

interface Point {x:number;y:number}
export type ChartMode = 'sail'|'inspect';
export function nextStops(game: NavalGame, slot: number, order: Order, boosting: boolean): number[] {
  const prefix = boosting && order.path.length === 1 ? order.path : [];
  const routes = game.routes(slot).filter(path => path.length === prefix.length + 1 && prefix.every((v,i) => path[i] === v));
  return [...new Set(routes.map(path => path.at(-1)!))];
}
export function chartPosition(site:Site, seats:number, homeSector:number, controls=false): Point {
  if (site.position) return site.position;
  if (site.sector === null || site.kind === 'lighthouse') return {x:50,y:controls?53:48.5};
  const space = 360/seats;
  const offset = site.kind==='yard' ? -space*.28 : site.kind==='station' ? space*.28 : 0;
  const theta = (135+((site.sector-homeSector+seats)%seats)*space+offset)*Math.PI/180;
  const r = site.kind==='station' ? 27 : site.kind==='yard' ? 36 : 53;
  return {x:50+Math.cos(theta)*r,y:controls ? 53+Math.sin(theta)*r*.91 : 48.5+Math.sin(theta)*r};
}
function shipMark(slot:number): string {
  return `<span class="ll-mini-ship" style="--flag:${flagColors[slot%flagColors.length]}" aria-label="Flag ${slot+1}">
    <svg viewBox="0 0 25 21" aria-hidden="true"><path d="m2 13 3 5h13l5-6-21 1Z" fill="var(--flag)" stroke="#092d34" stroke-width="2" stroke-linejoin="round"/>
    <path d="M12 2v11H5Z" fill="#ffedbd" stroke="#12333a" stroke-width="1.25"/><path d="m14 5 6 6h-6z" fill="var(--flag)" stroke="#12333a" stroke-width="1.25"/></svg></span>`;
}
function node(game:NavalGame, site:Site, point:Point, slot:number, order:Order, targets:number[], mode:ChartMode): string {
  const owner = site.owner;
  const ships = game.ships.filter(ship => ship.site === site.id);
  const berths = game.berths(site.id);
  const outpost = site.kind === 'yard' || site.kind === 'station';
  const current = shipFor(game,slot).site === site.id;
  const selected = destination(game,slot,order) === site.id && order.path.length > 0;
  const reachable = targets.includes(site.id) && mode==='sail';
  const classes = ['ll-node', 'll-node-'+site.kind, site.region==='frontier'?'ll-frontier':'', site.position && point.x<15?'ll-node-west':site.position && point.x>85?'ll-node-east':'', current?'ll-node-origin':'', selected?'ll-node-selected':'', reachable?'ll-node-reachable':'', order.path.indexOf(site.id)===0 && order.path.length===2?'ll-node-via':''].join(' ');
  const caption = site.shortName ?? site.name;
  const shipText = ships.length ? ', ships here: '+ships.map(s=>shipName(game,s.slot)).join(', ') : '';
  return `<button type="button" data-act="site" data-site="${site.id}" data-value="${site.id}" data-testid="site-${site.id}"
    class="${classes}" style="left:${point.x}%;top:${point.y}%;--owner:${owner===null ? '#cedbc5' : flagColors[owner % flagColors.length]}"
    aria-label="${safe(site.name)}${current ? ', your ship' : ''}${reachable ? ', available route':''}${selected ? ', course destination':''}${owner===null ? '' : ', owned by '+safe(shipName(game,owner))}${outpost?', '+berths.length+' bots at berth':''}${site.region==='frontier'?', double production':''}${safe(shipText)}">
    <span class="ll-token">
      ${siteMark(site.kind)}
      ${site.kind!=='lighthouse' && site.kind!=='passage' && (!site.position || owner!==null) ? `<span class="ll-owner-mark" title="${owner === null ? 'Neutral':safe(shipName(game,owner))}">${owner===null ? '–':owner+1}</span>`:''}
      ${outpost ? `<span class="ll-berth-lights" aria-label="${berths.length} bots at berth">${[0,1,2].map(i=>`<i class="${i<berths.length?'occupied':''}"></i>`).join('')}</span>`:''}
    </span>
    ${caption ? `<span class="ll-node-label">${selected ? `<b class="ll-to-label">${icon('flag',12)}To</b>` : ''}${safe(caption)}${site.region==='frontier'?'<b class="ll-yield">2×</b>':''}</span>`:''}
    ${ships.length ? `<span class="ll-ships-at" aria-hidden="true">${ships.slice(0,2).map(ship=>shipMark(ship.slot)).join('')}${ships.length>2?`<i>+${ships.length-2}</i>`:''}</span>`:''}
    </button>`;
}

// Bring a course out alongside the island silhouettes so even a short leg has a visible wake.
function sailingWake(from:Point, to:Point): string {
  const dx=to.x-from.x, dy=to.y-from.y, distance=Math.hypot(dx,dy);
  if(!distance) return '';
  const bend=Math.max(10,Math.min(15,distance*.43+4));
  const control={
    x:Math.max(4,Math.min(96,(from.x+to.x)/2-dy/distance*bend)),
    y:Math.max(5,Math.min(94,(from.y+to.y)/2+dx/distance*bend)),
  };
  const at=(t:number):Point=>({
    x:(1-t)**2*from.x+2*(1-t)*t*control.x+t*t*to.x,
    y:(1-t)**2*from.y+2*(1-t)*t*control.y+t*t*to.y,
  });
  const first=Math.min(.26,2/Math.max(1,Math.hypot(control.x-from.x,control.y-from.y)));
  const last=1-Math.min(.28,2.8/Math.max(1,Math.hypot(to.x-control.x,to.y-control.y)));
  const start=at(first), end=at(last);
  const cx=start.x+(last-first)*((1-first)*(control.x-from.x)+first*(to.x-control.x));
  const cy=start.y+(last-first)*((1-first)*(control.y-from.y)+first*(to.y-control.y));
  const path=`M${start.x} ${start.y} Q${cx} ${cy} ${end.x} ${end.y}`;
  return `<path class="ll-course-under" d="${path}" vector-effect="non-scaling-stroke"/>
    <path class="ll-course" d="${path}" vector-effect="non-scaling-stroke" marker-end="url(#ll-course-tip)"/>`;
}

// The tinted shallows enclose the working ports. Each bay opens at its named passage.
const bayContours = [
  'M3 72 Q4 59 13 57 Q23 56 28 68 Q31 77 25 88 Q20 99 9 98 Q1 96 3 85Z',
  'M4 6 Q13 1 26 3 Q40 4 42 13 Q41 24 32 28 Q23 35 13 29 Q3 25 4 6Z',
  'M72 11 Q78 1 90 3 Q99 6 98 24 Q98 39 89 42 Q79 41 75 32 Q67 25 72 11Z',
  'M58 84 Q62 74 73 72 Q82 69 92 77 Q99 84 97 92 Q91 98 76 98 Q62 98 58 89Z',
];
function bayWaters(game:NavalGame): string {
  return bayContours.map((d,i)=>`<path class="ll-bay-waters" d="${d}" fill="${flagColors[game.sites[3*i].owner!]}" vector-effect="non-scaling-stroke"/>`).join('');
}
export function chart(game:NavalGame, slot:number, order:Order, boosting:boolean, mode:ChartMode, zoomed:boolean): string {
  const seats=game.ships.length;
  const ownHome=game.sites.find(s=>s.kind==='home' && s.owner===slot);
  const points=game.sites.map(site=>chartPosition(site,seats,ownHome?.sector ?? slot,true));
  const targets=nextStops(game,slot,order,boosting);
  const origin=shipFor(game,slot).site;
  const route=[origin,...order.path];
  const edge = (a:number,b:number,classes:string) => {
    const p=points[a],q=points[b];
    return `<line class="${classes}" x1="${p.x}" y1="${p.y}" x2="${q.x}" y2="${q.y}" vector-effect="non-scaling-stroke"/>`;
  };
  const start=boosting && order.path.length===1 ? order.path[0] : origin;
  const regional=game.chartId==='tern';
  return `<section class="ll-chart ${regional?'ll-regional':''}" aria-label="Sea chart">
  <div class="ll-chart-tools"><div class="ll-chart-switch" aria-label="Chart controls">
    ${button('chart-mode','Sail',{style:'ll-chart-toggle',glyph:'route',value:'sail',selected:mode==='sail'})}
    ${button('chart-mode','Inspect',{style:'ll-chart-toggle',glyph:'eye',value:'inspect',selected:mode==='inspect'})}
  </div><div class="ll-chart-actions">${regional?button('chart-zoom',zoomed?'Zoom out':'Zoom in',{style:'ll-chart-toggle',selected:zoomed,test:'chart-zoom'}):''}${iconButton('chart-key','Chart key','help')}</div></div>
  <div class="ll-chart-viewport ${regional&&zoomed?'ll-zoomed':''}" tabindex="0" aria-label="${CHARTS[game.chartId].name} sea chart">
  <div class="ll-chart-field" data-chart-field>
  ${regional?'<div class="ll-chart-plane">':compassRose()}
  <svg class="ll-sea-routes" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
  ${regional ? bayWaters(game) : ''}
  <g class="ll-routes">${game.edges.map(([a,b])=>edge(a,b,isStrait(game.sites,a,b)?'ll-strait':'ll-connection')).join('')}</g>
  <g>${mode==='sail' ? targets.map(id=>edge(start,id,'ll-available')).join(''):''}</g>
  </svg>
  ${game.sites.map(site=>node(game,site,points[site.id],slot,order,targets,mode)).join('')}
  ${order.path.length ? `<svg class="ll-sea-routes ll-plotted-wake" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
    <defs><marker id="ll-course-tip" viewBox="0 0 11 11" refX="9" refY="5.5" markerWidth="3.5" markerHeight="3.5" markerUnits="userSpaceOnUse" orient="auto">
    <path d="m.8 1 9 4.5-9 4.5 2.4-4.5Z" fill="#fff1b6" stroke="#193b36" stroke-width="1.15" stroke-linejoin="round"/></marker></defs>
    ${route.slice(1).map((id,i)=>sailingWake(points[route[i]],points[id])).join('')}</svg>` : ''}
  ${regional?'</div>':''}</div></div>
  <div class="ll-chart-note"><span>${icon(mode==='inspect'?'eye':'hand',16)}
    ${mode==='inspect'?'Tap a site for intel':boosting&&order.path.length===1?'Choose the second leg':boosting&&order.path.length===0?'Choose the first leg':order.path.length?'Course plotted':'Tap a lit site to sail'}</span>
    ${regional?'<small class="ll-region-key"><b>2×</b> Frontier</small>':''}${iconButton('routes','Available routes','list')}</div>
  </section>`;
}

export function routeList(game:NavalGame, seat:number, order:Order, boosting:boolean): string {
  const targets=nextStops(game,seat,order,boosting);
  return `<p class="ll-intro">${boosting && order.path.length===1 ? 'Choose the second leg of your Boost.' : 'Choose a site connected to your flagship.'}</p>
    <div class="ll-choices">${targets.map(id=>button('route-choice',siteName(game,id),{value:id,glyph:'route',end:'arrow',style:'ll-choice'})).join('')}
    ${button('stay','Stay at '+siteName(game,shipFor(game,seat).site),{glyph:'anchor',style:'ll-choice'})}</div>`;
}
export function chartKey(game:NavalGame): string {
  const marks=[['home','Home','Only its captain may enter. Guns here can fire out with a Rangefinder.'],['yard','Yard','Bots in its berths produce titanium.'],
    ['station','Tidal Station','Bots in its berths produce energy.'],['lighthouse','Lighthouse','Lift here for beacon races.']];
  if (game.chartId==='tern') marks.push(['passage','Sea passage','Sail through or wait here. No berths, flag or income.']);
  return `<p class="ll-intro"><b>${CHARTS[game.chartId].name}</b> · ${CHARTS[game.chartId].twist} Gold routes mark straits.${game.chartId==='tern'?' Shaded bays shelter your starting economy. Ports marked 2× sit between two bays and start empty.':''}</p><div class="ll-key-list">${marks.map(([kind,title,text])=>`<div>${siteMark(kind)}<p><b>${title}</b><span>${text}</span></p></div>`).join('')}</div>
  <p class="ll-quiet">Each numbered flag shows ownership. Berth lights count bots ashore. Small ships show the fleet’s public positions. Lit routes can be sailed now. A gold dashed wake marks your planned course.</p>`;
}
function readingLine(game:NavalGame,viewer:number,target:number): string {
  const reading=game.reading(viewer,target);
  if(!reading) return '<span class="ll-reading-label">No reading yet</span>';
  return `<div class="ll-intel-reading"><span class="ll-reading-label">${reading.current ? 'In range' : 'Last seen · Round '+reading.round}</span>
  <span>${stat('bot',reading.aboard,'bots aboard')}${stat('energy',reading.energy,'energy')}${stat('titanium',reading.titanium,'titanium')}</span>
  <span>${TYPES[reading.hull].name} · ${reading.broken.length?'Broken '+reading.broken.map(r=>ROOM_NAMES[r]).join(', '):'Rooms ready'}</span>
  <span>Earliest if staying · ${reading.broken.includes('winch')?'Winch offline':'Winch on beat '+reading.bestBeat} · ${reading.broken.includes('guns')?'Guns offline':'Guns on beat '+reading.bestGunBeat}</span>
  <details class="ll-intel-deck"><summary>Deck modules</summary>${reading.deck.map((m,i)=>`<p><b>${['Aft','Mid','Fore'][i]} · ${m?MODULES[m].name:'Empty'}</b>${m?' — '+MODULES[m].text:''}</p>`).join('')}</details></div>`;
}
export function fleetIntel(game:NavalGame,viewer:number): string {
  return `<p class="ll-intro">Within one route, your lookouts can read a ship’s cargo, crew, modules and damage. Farther away, they keep its last sighting.</p><div class="ll-intel-list">
  ${game.ships.filter(ship=>ship.slot!==viewer).map(ship=>`<section><div class="ll-intel-name">${flag(ship.slot)}<div><h3>${safe(ship.name)}</h3><p>${safe(siteName(game,ship.site))}</p></div>
  ${stat('trophy',ship.vp,'VP')}</div>${readingLine(game,viewer,ship.slot)}</section>`).join('')}</div>`;
}
export function siteIntel(game:NavalGame,viewer:number,id:number): string {
  const site=game.sites[id]; const ships=game.ships.filter(s=>s.site===id);
  const outpost=site.kind==='station'||site.kind==='yard';
  const resource=site.kind==='yard'?'titanium':'energy';
  const rate=productionPerBot(site), bots=game.berths(id).length;
  const title=site.kind==='passage'?'Sea passage':site.kind==='lighthouse'?'Shared objective':site.owner===null?'Neutral outpost':safe(shipName(game,site.owner))+'’s flag';
  const description=site.kind==='lighthouse'?'Lift here to deliver Lighthouse objectives.':
    site.kind==='home'?'Only its captain can enter. A ship here is safe from incoming fire.':
    site.kind==='passage'?'Open water. You can sail through or wait here.':
    (site.region==='frontier'?'Exposed frontier':site.region==='sheltered'?'Sheltered bay':'Outpost')+' · '+rate+' '+resource+' per bot each round.';
  return `<div class="ll-site-summary">${siteMark(site.kind)}<div><h3>${title}</h3>
  <p>${description}</p></div></div>
  ${outpost?`<p><b>Income this round</b> · ${site.owner===null?0:bots*rate} ${resource}.${site.owner===null&&bots?' Capture it to put the waiting bots to work.':site.region==='frontier'&&!bots?' Start a round here and land bots to begin production.':''}</p>`:''}
  ${outpost ? `<h3 class="ll-row-head">Berths <span>${game.berths(id).length} / 3</span></h3>
    <p class="ll-quiet">${game.berths(id).map(bot=>safe(bot.name)).join(' · ') || 'Empty berths'}.</p>` : ''}
  <h3 class="ll-row-head">Ships here <span>${ships.length}</span></h3>
  ${ships.length ? `<div class="ll-intel-list">${ships.map(ship=>`<section><div class="ll-intel-name">${flag(ship.slot)}<h3>${safe(ship.name)}${ship.slot===viewer?' · You':''}</h3></div>
    ${ship.slot!==viewer ? readingLine(game,viewer,ship.slot) : `<div class="ll-cargo-line">${stat('bot',game.fleet(viewer).length,'bots aboard')}${stat('energy',ship.energy,'energy')}${stat('titanium',ship.titanium,'titanium')}</div>`}</section>`).join('')}</div>` : '<p class="ll-quiet">No flagships at this site.</p>'}`;
}

export function courseSummary(game:NavalGame,seat:number,order:Order): string {
  return order.path.length ? courseText(game,seat,order) : 'Stay at '+siteName(game,shipFor(game,seat).site);
}

export function chartPlayback(game:NavalGame,report:RoundReport,step:number): string {
  const n=report.orders.length;
  const sites=chartSites(n,report.chart,report.chartId);
  const points=sites.map(site=>{
    const point=chartPosition(site,n,(report.chart-1)%n);
    return {x:point.x*5.1,y:point.y*2.7};
  });
  const currentEvents=report.events.filter(event => (step===5 ? event.beat===null : event.beat===step) && event.site!==undefined);
  const targets=new Set(currentEvents.map(event=>event.site!));
  const reduce=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const paths=report.orders.map((order,slot)=>[report.startSites[slot],...order.path]);
  const legs=paths.map((path,slot)=>{
    const pts=path.map(id=>points[id]);
    return pts.length>1 ? `<polyline points="${pts.map(p=>p.x+','+p.y).join(' ')}" fill="none" stroke="${flagColors[slot]}" stroke-width="2.5" stroke-dasharray="7 4"/>` : '';
  });
  const arrivalSites=step===5?report.endSites:paths.map(path=>path.at(-1)!);
  function formation(site:number, locations:number[], slot:number): string {
    const group=locations.flatMap((id,i)=>id===site?[i]:[]);
    const index=group.indexOf(slot), columns=Math.min(3,group.length), rows=Math.ceil(group.length/columns);
    const row=Math.floor(index/columns), rowSize=Math.min(columns,group.length-row*columns);
    const halfWidth=(columns-1)*17.5, halfHeight=(rows-1)*17;
    const x=Math.max(20+halfWidth,Math.min(490-halfWidth,points[site].x));
    const y=Math.max(31+halfHeight,Math.min(254-halfHeight,points[site].y-9));
    return (x+(index%columns-(rowSize-1)/2)*35)+','+(y+(row-(rows-1)/2)*34);
  }
  const fleet=paths.map((path,slot)=>{
    const coords=step===5?[formation(report.endSites[slot],arrivalSites,slot)]:path.map((site,i)=>{
      const locations=i===path.length-1 ? arrivalSites : paths.map(other=>other[Math.min(i,other.length-1)]);
      return formation(site,locations,slot);
    });
    const active=currentEvents.some(event=>event.actor===slot);
    return `<g transform="translate(${coords.at(-1)})">
      ${step===0&&!reduce&&path.length>1 ? `<animateTransform attributeName="transform" type="translate" values="${coords.join(';')}" dur="1s" repeatCount="1" fill="freeze"/>` : ''}
      ${active ? '<ellipse cx="0" cy="-8" rx="19" ry="17" fill="#fff0bc" opacity=".9"/>' : ''}
      <path d="m-16 0 5 7h18l9-8-32 1Z" fill="${flagColors[slot]}" stroke="#12323a" stroke-width="2.2" stroke-linejoin="round"/>
      <path d="M-7-19V0h-9z" fill="#fff0c4" stroke="#173d3b" stroke-width="1.6"/>
      <path d="M-6 1v-28m1 1h23l-3.5 10 3.5 9H-5z" fill="${flagColors[slot]}" stroke="#16383a" stroke-width="2.2" stroke-linejoin="round"/>
      <text x="5.8" y="-9" class="ll-reveal-flag-number" text-anchor="middle">${slot+1}</text></g>`;
  });
  return `<div class="ll-playback-chart"><svg viewBox="0 0 510 270" role="img" aria-label="${step===0?'The fleet sails its revealed routes':'Ship positions after sailing'}">
    <g stroke="#8ac1a9" stroke-width="1.6" stroke-dasharray="2 4" opacity=".75">
    ${chartEdges(n,report.chartId).map(([a,b])=>`<line x1="${points[a].x}" y1="${points[a].y}" x2="${points[b].x}" y2="${points[b].y}"/>`).join('')}</g>
    ${legs.join('')}
    ${sites.map(site=>{const {x,y}=points[site.id]; return `<g transform="translate(${x} ${y})">
      ${targets.has(site.id) ? '<circle class="ll-event-ring" r="20" stroke="#ffe09a" stroke-width="2.8" fill="#e99e43" fill-opacity=".25"/>' : ''}
      <use href="#ll-site-${site.kind}" x="-13" y="-11" width="26" height="23"/></g>`;}).join('')}
    ${fleet.join('')}</svg><ul class="ll-fleet-key" aria-label="Captain flags">${game.ships.map(ship=>`<li>
    <b style="--flag:${flagColors[ship.slot]}">${ship.slot+1}</b><span>${safe(ship.name)}</span></li>`).join('')}</ul></div>`;
}
