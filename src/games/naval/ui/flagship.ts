import type { NavalGame } from '../game';
import type { Order } from '../model';
import shipArt from '../art/ship.webp';
import { TYPES, ROOM_NAMES } from '../systems';
import { safe } from './kit';
import { icon } from './symbols';

export function flagshipStations(game:NavalGame, seat:number, order:Order): string {
  const {stations,reserves}=game.crewPlan(seat,order);
  const placements=[20,38.5,57.5,76.5];
  const staffed=stations.filter(station=>station.bot).length;
  return `<figure class="ll-cutaway" aria-labelledby="ll-cutaway-title">
    <figcaption><h3 id="ll-cutaway-title">${TYPES[game.ships[seat].hull].name} stations</h3><span>${staffed} / 4 crewed</span></figcaption>
    <div class="ll-cutaway-image"><img src="${shipArt}" width="960" height="640" alt="Side view of the flagship with four rooms open along its hull.">
    <div class="ll-station-markers" aria-hidden="true">${stations.map((station,i)=>`
      <i class="ll-station-pin${station.bot?'':' ll-pin-empty'}" style="left:${placements[i]}%">${icon(station.bot?'bot':'minus',15)}</i>`).join('')}</div></div>
    <ul class="ll-station-roster" aria-label="Planned station assignments">${stations.map(station=>`<li${station.bot?'':' class="ll-vacant"'}>
      <span>${safe(station.name)}</span><b>${game.ships[seat].broken.some(r=>ROOM_NAMES[r]===station.name)?'Broken · ':''}${station.bot?safe(station.bot.name):'Empty'}</b></li>`).join('')}</ul>
    <p class="ll-reserves"><b>Reserve bots</b><span>${reserves.length ? reserves.map(bot=>safe(bot.name)).join(' · ') : 'None'}</span></p>
    </figure>`;
}

export function crewDoor(aboard:number): string {
  return `<button type="button" class="ll-crew-door" data-act="crew-build" data-testid="crew-build" aria-label="Crew &amp; build">
    <img src="${shipArt}" alt="" width="960" height="640">
    <span>${icon('bot')}<b>Crew &amp; build</b><small>${aboard} aboard</small>${icon('down',16)}</span></button>`;
}
