/** All 6! objective orders, equal weight, using the production rules and suggestions. */
import assert from 'node:assert/strict';
import { cardOrder, CHARTS } from '../src/games/naval/chart';
import { NavalGame } from '../src/games/naval/game';
import { CAPTAINS, CHART_IDS, HULLS, type ChartId, type Hull } from '../src/games/naval/model';
import { lightCard } from '../src/games/naval/combat';
const decks = new Map<string, number>();
for (let seed = 0; decks.size < 720; seed++) {
  const key = cardOrder(seed, 1).join('/');
  if (!decks.has(key)) decks.set(key, seed);
}
function run(
  seed: number,
  chartId: ChartId,
  camper: number,
  hulls?: Hull[],
  onRound?: (g: NavalGame) => void,
) {
  const g = new NavalGame();
  g.start(
    CAPTAINS.map((name, slot) => ({ slot, name })),
    { seed, chartId, hulls },
  );
  while (!g.done) {
    const orders = g.ships.map((ship) => {
      if (ship.slot !== camper || g.round === 1) return g.suggest(ship.slot);
      const o = g.idle(camper),
        center = g.sites.length - 1;
      if (ship.site !== center) {
        const distances = g.distancesTo(camper, center);
        const paths = g
          .routes(camper)
          .filter(
            (p) =>
              p.length &&
              distances[p.at(-1)!] < distances[ship.site] &&
              g.preview(camper, { ...o, path: p }).legal,
          )
          .sort((a, b) => distances[a.at(-1)!] - distances[b.at(-1)!] || a.length - b.length);
        if (paths[0]) o.path = paths[0];
      }
      if (lightCard(g.objective()) && g.preview(camper, { ...o, lift: true }).legal) o.lift = true;
      return o;
    });
    assert.ok(g.reveal(orders));
    onRound?.(g);
  }
  return g;
}
const n = CAPTAINS.length;
function seatings(available: readonly Hull[]): Hull[][] {
  if (!available.length) return [[]];
  return available.flatMap((hull) =>
    seatings(available.filter((h) => h !== hull)).map((rest) => [hull, ...rest]),
  );
}
const onlyChart = process.argv.find((arg) => arg.startsWith('--chart='))?.slice(8);
if (onlyChart && !CHART_IDS.some((id) => id === onlyChart)) throw new Error('Unknown chart ' + onlyChart);
for (const chart of CHART_IDS.filter((id) => !onlyChart || id === onlyChart)) {
  if (process.argv.includes('--hulls')) {
    // Twelfths are exact even for a three-way draw. Each game awards one total win.
    const hullCredit = Object.fromEntries(HULLS.map((h) => [h, 0])) as Record<Hull, number>;
    const seatCredit = Array<number>(n).fill(0);
    let games = 0;
    for (const hulls of seatings(HULLS))
      for (const seed of decks.values()) {
        const winners = run(seed, chart, -1, hulls).winners();
        for (const slot of winners) {
          hullCredit[hulls[slot]] += 12 / winners.length;
          seatCredit[slot] += 12 / winners.length;
        }
        games++;
      }
    console.log(
      JSON.stringify({
        chart: CHARTS[chart].name,
        games,
        hullWinTwelfths: hullCredit,
        seatWinTwelfths: seatCredit,
      }),
    );
    continue;
  }
  const sole = Array<number>(n).fill(0),
    credit = Array<number>(n).fill(0),
    camperWins = Array<number>(n).fill(0);
  let frontierWorked = 0,
    fought = 0;
  let ties = 0,
    campShared = 0,
    threeLights = 0;
  for (const seed of decks.values()) {
    let worked = false;
    const control = run(
      seed,
      chart,
      -1,
      undefined,
      chart === 'tern'
        ? (g) => {
            if (!worked)
              worked = g.sites.some(
                (s) => s.region === 'frontier' && s.owner !== null && g.berths(s.id).length > 0,
              );
          }
        : undefined,
    );
    if (worked) frontierWorked++;
    if (control.reports.some((r) => r.events.some((e) => e.kind === 'damage'))) fought++;
    const all = control.winners();
    for (const s of all) credit[s]++;
    if (all.length === 1) sole[all[0]]++;
    else ties++;
    for (let slot = 0; slot < n; slot++) {
      const g = run(seed, chart, slot),
        winners = g.winners();
      if (winners.includes(slot)) {
        if (winners.length === 1) camperWins[slot]++;
        else campShared++;
      }
      if (g.reports.filter((r) => lightCard(r.card) && r.scored.includes(slot)).length === 3) threeLights++;
    }
  }
  console.log(
    JSON.stringify({
      chart: CHARTS[chart].name,
      n,
      decks: decks.size,
      sole,
      credit,
      ties,
      ...(chart === 'tern' ? { frontierWorked, fought } : {}),
      camperTrials: n * decks.size,
      camperWins,
      campShared,
      threeLights,
    }),
  );
}
