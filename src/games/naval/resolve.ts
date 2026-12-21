import { addBot, beatFor, isPort } from './chart';
import { crewTransfers } from './crew';
import { captainName, type Bot, type Objective, type Order, type RoundReport, type Ship, type Site } from './model';

interface Board { sites: Site[]; ships: Ship[]; bots: Bot[] }
interface Lift { slot: number; site: number; beat: number; rival: boolean }
const berthBots = (board: Board, site: number) => board.bots.filter(bot => bot.shore === site);

function crewAndSail(board: Board, orders: readonly Order[]) {
  return board.ships.map(ship => {
    const order = orders[ship.slot];
    ship.energy -= Number(order.path.length === 2) + Number(order.action !== 'none');
    if (order.shore !== null) {
      const aboard = board.bots.filter(bot => bot.ship === ship.slot);
      const transfers = crewTransfers(aboard, berthBots(board, ship.site), order.shore);
      for (const bot of transfers.board) { bot.ship = ship.slot; bot.shore = null; }
      for (const bot of transfers.land) { bot.ship = null; bot.shore = ship.site; }
    }
    ship.site = order.path.at(-1) ?? ship.site;
    return beatFor(board.bots.filter(bot => bot.ship === ship.slot).length, order.path.length);
  });
}

export function hasCargo(ship: Ship, card: Objective | null): boolean {
  if (card?.id === 'lens') return ship.titanium >= 2;
  if (card?.id === 'last') return ship.titanium >= 1 && ship.energy >= 1;
  return true;
}

function runBeats(board: Board, orders: readonly Order[], beats: number[], report: RoundReport) {
  const { sites, ships } = board;
  const jammed = new Set<number>(), completed = new Set<number>();
  const lifts: Lift[] = [], races: Lift[] = [];
  const finish = ships.map(ship => {
    const port = sites[ship.site];
    return beats[ship.slot] + (orders[ship.slot].action === 'lift' && isPort(port) && port.owner !== null && port.owner !== ship.slot ? berthBots(board, port.id).length : 0);
  });
  for (let beat = 1; beat <= 4; beat++) {
    const jammers = ships.filter(s => orders[s.slot].action === 'jam' && beats[s.slot] === beat && !jammed.has(s.slot));
    // Snapshot firing jammers together. Two same-beat jammers both fire.
    for (const ship of jammers) {
      const target = ships[orders[ship.slot].target!];
      const inRange = target.site === ship.site;
      if (inRange && !completed.has(target.slot)) jammed.add(target.slot);
      const effect = !inRange ? 'was at a different site' : completed.has(target.slot) ? 'had already acted' :
        jammers.includes(target) ? 'also fired this beat' : 'lost their action';
      report.events.push({ beat, site:ship.site, actor:ship.slot, kind:'jam', text: `${captainName(board.ships, ship.slot)} jammed ${captainName(ships, target.slot)}. ${captainName(ships, target.slot)} ${effect}.` });
    }
    for (const ship of jammers) completed.add(ship.slot);
    for (const ship of ships) {
      if (orders[ship.slot].action !== 'lift' || finish[ship.slot] !== beat || jammed.has(ship.slot)) continue;
      const site = sites[ship.site];
      if (site.kind === 'lighthouse') {
        const qualifies = !!report.card && ['beacon', 'lens', 'last'].includes(report.card.id) && hasCargo(ship, report.card);
        if (qualifies) races.push({ slot: ship.slot, site: site.id, beat, rival: false });
        report.events.push({ beat, site:ship.site, actor:ship.slot, kind:'lift', text: `${captainName(board.ships, ship.slot)} lifted at the Lighthouse${qualifies ? '.' : ' without a qualifying delivery.'}` });
      } else if (isPort(site) && site.owner !== ship.slot) {
        lifts.push({ slot: ship.slot, site: site.id, beat, rival: site.owner !== null });
      } else report.events.push({ beat, text: `${captainName(board.ships, ship.slot)} found nothing to lift at ${site.name}.` });
      completed.add(ship.slot);
    }
  }
  for (const ship of ships) {
    if (orders[ship.slot].action !== 'none' && !jammed.has(ship.slot) && finish[ship.slot] > 4)
      report.events.push({ beat: null, text: `${captainName(board.ships, ship.slot)} arrived at ${sites[ship.site].name}, but needed beat ${finish[ship.slot]}. The round ended at four.` });
  }
  return { lifts, races };
}

function captureAndProduce(board: Board, lifts: Lift[], report: RoundReport) {
  const captured: Lift[] = [];
  for (const port of board.sites.filter(isPort)) {
    const attempts = lifts.filter(lift => lift.site === port.id);
    const earliest = Math.min(...attempts.map(l => l.beat));
    const first = attempts.filter(l => l.beat === earliest);
    if (first.length > 1) {
      report.events.push({ beat:earliest, site:port.id, kind:'tie', text: `Tied lifts at ${port.name}. Its flag stays.` });
    } else if (first.length === 1) {
      const winner = first[0];
      if (port.owner !== null) {
        for (const bot of berthBots(board, port.id)) { bot.ship = port.owner; bot.shore = null; }
      }
      port.owner = winner.slot;
      captured.push(winner);
      report.events.push({ beat:earliest, site:port.id, actor:winner.slot, kind:'capture', text: `${captainName(board.ships, winner.slot)} captured ${port.name}.` });
    }
  }
  for (const ship of board.ships) {
    let titanium = 0, energy = 0;
    for (const port of board.sites.filter(site => site.owner === ship.slot && isPort(site))) {
      const units = berthBots(board, port.id).length;
      if (port.kind === 'yard') titanium += units; else energy += units;
    }
    ship.titanium += titanium; ship.energy += energy;
    if (titanium || energy) report.events.push({ beat: null, text: `${captainName(board.ships, ship.slot)} produced ${titanium} titanium and ${energy} energy.` });
  }
  return captured;
}

function score(board: Board, races: Lift[], captured: Lift[], report: RoundReport) {
  const card = report.card;
  if (!card) return;
  const { ships, sites } = board;
  let winners: number[];
  if (card.kind === 'Race') {
    const attempts = card.id === 'raid' ? captured.filter(l => l.rival) : races;
    const first = Math.min(...attempts.map(l => l.beat));
    winners = attempts.filter(l => l.beat === first).map(l => l.slot);
  } else if (card.id === 'strait') {
    winners = ships.filter(s => ships.some((_, i) => sites[3*i+2].owner === s.slot && sites[3*((i+1)%ships.length)+1].owner === s.slot)).map(s => s.slot);
  } else {
    const values = ships.map(s => card.id === 'harbor' ? sites.filter(p => isPort(p) && p.owner === s.slot).length : s.titanium + s.energy);
    const best = Math.max(...values);
    winners = card.id === 'harbor' && best < 3 ? [] : ships.filter(s => values[s.slot] === best).map(s => s.slot);
  }
  report.scored = winners;
  for (const slot of winners) {
    const ship = ships[slot];
    if (card.id === 'lens') ship.titanium -= 2;
    if (card.id === 'last') { ship.titanium--; ship.energy--; }
    ship.vp += card.vp;
  }
  const names = winners.map(slot => captainName(ships, slot)).join(' and ');
  report.events.push({ beat: null, text: winners.length ? `${names} scored ${card.vp} VP${winners.length > 1 ? ' each' : ''} for ${card.name}.` : `No captain scored ${card.name}.` });
}

export function resolveRound(board: Board, orders: readonly Order[], report: RoundReport) {
  const beats = crewAndSail(board, orders);
  const { lifts, races } = runBeats(board, orders, beats, report);
  const captured = captureAndProduce(board, lifts, report);
  score(board, races, captured, report);
  for (const ship of board.ships) {
    const build = orders[ship.slot].build;
    if (build === 'none') continue;
    const site = board.sites[ship.site];
    const cost = build === 'bot' ? 3 : 4;
    if (site.owner !== ship.slot || ship.titanium < cost || (build === 'gate' && (site.kind !== 'yard' || site.gate))) {
      report.events.push({ beat: null, text: `${captainName(board.ships, ship.slot)} could not finish the ${build === 'bot' ? 'new bot' : 'tide gate'} build.` }); continue;
    }
    ship.titanium -= cost;
    if (build === 'gate') site.gate = true;
    else addBot(board.bots, ship.slot, null);
    report.events.push({ beat:null, site:ship.site, actor:ship.slot, kind:'build', text: build === 'gate' ? `${captainName(board.ships, ship.slot)} opened a tide gate at ${site.name}.` : `${captainName(board.ships, ship.slot)} welcomed ${board.bots.at(-1)!.name} aboard.` });
  }
  // Keep a beat-by-beat timeline even though flags transfer at settlement.
  report.events.sort((a,b) => (a.beat ?? 5) - (b.beat ?? 5));
}
