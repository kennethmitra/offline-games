import { adjacent, beatFor, isPort } from './chart';
import {
  ROOMS,
  SLOTS,
  captainName,
  type Bot,
  type Objective,
  type Order,
  type Room,
  type RoundReport,
  type Ship,
  type Site,
} from './model';
import { beside, fitted, ROOM_NAMES, roomBeat } from './systems';

export interface Board {
  sites: Site[];
  ships: Ship[];
  bots: Bot[];
  edges: [number, number][];
}
export interface Completion {
  slot: number;
  site: number;
  time: number;
  beat: number;
}
interface Shot {
  shooter: number;
  target: number;
  room: Room;
}
export function hasCargo(ship: Ship, card: Objective | null) {
  if (card?.id === 'lens') return ship.titanium >= 2;
  if (card?.id === 'last') return ship.titanium >= 1 && ship.energy >= 1;
  return true;
}
export function lightCard(card: Objective | null) {
  return card?.id === 'beacon' || card?.id === 'lens' || card?.id === 'last';
}
export function inGunRange(board: Board, ship: Ship, from: number, to: number) {
  if (board.sites[to].kind === 'home') return false;
  return from === to || (fitted(ship, 'guns', 'rangefinder') > 0 && adjacent(board.edges, from).includes(to));
}
export function gunAndWinchBeats(ship: Ship, aboard: number, distance: number) {
  const legs = distance === 2 && fitted(ship, 'engine', 'turbine') ? 1 : distance;
  const beat = beatFor(aboard, legs);
  return { beat, gunBeat: roomBeat(ship, 'guns', beat), winchBeat: roomBeat(ship, 'winch', beat) };
}
export function finishBeat(board: Board, ship: Ship, dest: Site, beat: number) {
  if (!isPort(dest) || dest.owner === null || dest.owner === ship.slot) return beat;
  const guards = board.bots.filter((b) => b.shore === dest.id).length;
  return beat + Math.max(0, guards - fitted(ship, 'winch', 'crane'));
}

export function fight(
  board: Board,
  orders: readonly Order[],
  timings: ReturnType<typeof gunAndWinchBeats>[],
  report: RoundReport,
) {
  const { ships, sites } = board,
    gunsSpent = new Set<number>(),
    damaged = new Map<number, Set<number>>();
  const armor = ships.map(() => new Set<number>());
  const captures: Completion[] = [],
    lighthouse: Completion[] = [],
    broadsides: Completion[] = [];
  const lifted = new Set<number>();
  const finish = ships.map((s) => finishBeat(board, s, sites[s.site], timings[s.slot].winchBeat));
  const name = (slot: number) => captainName(ships, slot);
  const event = (
    beat: number,
    actor: number,
    text: string,
    kind: 'fire' | 'return' | 'damage' | 'lift' | 'tie',
  ) => report.events.push({ beat, site: ships[actor].site, actor, text, kind });

  // Resolve a whole volley from a snapshot. All guns already discharged in this
  // group still land their shots, including ships hit by the same volley.
  function volley(shots: Shot[], beat: number, time: number, reaction: boolean) {
    const landed: Shot[] = [];
    for (const shot of shots) {
      const a = ships[shot.shooter],
        b = ships[shot.target];
      const hit = inGunRange(board, a, a.site, b.site);
      event(
        beat,
        a.slot,
        name(a.slot) +
          (reaction ? ' returned fire at ' : ' fired at ') +
          name(b.slot) +
          '’s ' +
          ROOM_NAMES[shot.room] +
          (hit ? '.' : ' and missed.'),
        reaction ? 'return' : 'fire',
      );
      if (hit) landed.push(shot);
    }
    for (const ship of ships) {
      const hits = landed.filter((s) => s.target === ship.slot);
      if (!hits.length) continue;
      // Allocate finite plates stern-to-bow, then in clockwise order relative to
      // the target. A global player or packet order must never decide a hit.
      const clockwise = (slot: number) => (slot - ship.slot + ships.length) % ships.length;
      hits.sort(
        (a, b) =>
          ROOMS.indexOf(a.room) - ROOMS.indexOf(b.room) || clockwise(a.shooter) - clockwise(b.shooter),
      );
      const broken = new Set<Room>(),
        contributors = new Set<number>();
      for (const hit of hits) {
        const plate = SLOTS.findIndex(
          (slot, i) => ship.deck[i] === 'armor' && !armor[ship.slot].has(i) && beside(slot, hit.room),
        );
        if (plate >= 0) {
          armor[ship.slot].add(plate);
          event(
            beat,
            ship.slot,
            name(ship.slot) + '’s armor stopped a hit on its ' + ROOM_NAMES[hit.room] + '.',
            'damage',
          );
        } else if (!ship.broken.includes(hit.room)) {
          broken.add(hit.room);
          contributors.add(hit.shooter);
          broadsides.push({ slot: hit.shooter, site: ship.site, time, beat });
        }
      }
      for (const room of broken) {
        ship.broken.push(room);
        event(beat, ship.slot, name(ship.slot) + ' lost its ' + ROOM_NAMES[room] + '.', 'damage');
      }
      if (broken.size && ship.broken.length === 3) damaged.set(ship.slot, contributors);
    }
    return landed;
  }
  for (let beat = 1; beat <= 4; beat++)
    for (const priority of [true, false]) {
      const time = beat * 8 + (priority ? 0 : 3),
        shots: Shot[] = [];
      for (const ship of ships) {
        const fire = orders[ship.slot].fire;
        if (
          !fire ||
          gunsSpent.has(ship.slot) ||
          ship.broken.includes('guns') ||
          timings[ship.slot].gunBeat !== beat ||
          !!fitted(ship, 'guns', 'capacitor') !== priority
        )
          continue;
        gunsSpent.add(ship.slot);
        shots.push({ shooter: ship.slot, ...fire });
      }
      const hit = volley(shots, beat, time, false),
        replies: Shot[] = [];
      for (const ship of ships) {
        if (gunsSpent.has(ship.slot) || ship.broken.includes('guns')) continue;
        const incoming = hit.filter(
          (s) => s.target === ship.slot && inGunRange(board, ship, ship.site, ships[s.shooter].site),
        );
        if (!incoming.length) continue;
        gunsSpent.add(ship.slot);
        if (!orders[ship.slot].fire && ship.energy > 0) ship.energy--;
        for (const { shooter } of incoming)
          replies.push({ shooter: ship.slot, target: shooter, room: 'guns' });
      }
      volley(replies, beat, time + 1, true);
      for (const ship of ships) {
        if (
          !orders[ship.slot].lift ||
          ship.broken.includes('winch') ||
          finish[ship.slot] !== beat ||
          !!fitted(ship, 'winch', 'capacitor') !== priority
        )
          continue;
        const site = sites[ship.site];
        lifted.add(ship.slot);
        const lift = { slot: ship.slot, site: site.id, beat, time: time + 2 };
        if (site.kind === 'lighthouse') {
          const wins =
            lightCard(report.card) &&
            hasCargo(ship, report.card) &&
            (!lighthouse.length || lighthouse[0].time === lift.time);
          if (wins) {
            lighthouse.push(lift);
            if (report.card!.id === 'lens') ship.titanium -= 2;
            if (report.card!.id === 'last') {
              ship.titanium--;
              ship.energy--;
            }
          }
          const outcome = wins
            ? ' completed the Lighthouse objective.'
            : !lightCard(report.card)
              ? ' lifted at the Lighthouse without an active Lighthouse card.'
              : !hasCargo(ship, report.card)
                ? ' lacked the cargo for the Lighthouse delivery.'
                : ' reached the Lighthouse after the winning Lift.';
          event(beat, ship.slot, name(ship.slot) + outcome, 'lift');
        } else if (isPort(site) && site.owner !== ship.slot) captures.push(lift);
        else event(beat, ship.slot, name(ship.slot) + ' found nothing to lift at ' + site.name + '.', 'lift');
      }
    }
  for (const ship of ships) {
    const o = orders[ship.slot];
    if (o.lift && !lifted.has(ship.slot))
      event(
        4,
        ship.slot,
        name(ship.slot) +
          (ship.broken.includes('winch')
            ? ' lost its Winch before the Lift finished.'
            : ' ran out of beats to finish the Lift.'),
        'lift',
      );
    if (o.fire && !gunsSpent.has(ship.slot))
      event(
        4,
        ship.slot,
        name(ship.slot) +
          (ship.broken.includes('guns') ? ' lost its Guns before firing.' : ' ran out of beats to fire.'),
        'fire',
      );
  }
  return { captures, lighthouse, broadsides, tows: damaged };
}
