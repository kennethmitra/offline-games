import type { Bot, Order } from './model';

export type StationName = 'Hold' | 'Engine' | 'Winch' | 'Signal Room';
const stations: StationName[] = ['Hold', 'Engine', 'Winch', 'Signal Room'];

/** Keep the same bots on a job unless the captain changes the berth count. */
export function crewTransfers(aboard: Bot[], berths: Bot[], shore: number | null) {
  if (shore === null) return { board: [], land: [] };
  const change = shore - berths.length;
  return {
    board: change < 0 ? berths.slice(shore) : [],
    land: change > 0 ? aboard.slice(-change) : [],
  };
}

/** A local rendering of the ordered jobs. Only the number of empty stations affects the beat. */
export function stationPlan(aboard: Bot[], berths: Bot[], order: Order) {
  const { board, land } = crewTransfers(aboard, berths, order.shore);
  const crew = aboard.filter(bot => !land.includes(bot)).concat(board).sort((a, b) => a.id - b.id);
  const priorities = new Set<StationName>();
  if (order.action === 'lift') priorities.add('Winch');
  if (order.action === 'jam') priorities.add('Signal Room');
  if (order.path.length) priorities.add('Engine');
  for (const name of stations) priorities.add(name);
  const assigned = new Map([...priorities].map((name, i) => [name, crew[i] ?? null]));
  return {
    stations: stations.map(name => ({ name, bot: assigned.get(name) ?? null })),
    reserves: crew.slice(stations.length),
  };
}
