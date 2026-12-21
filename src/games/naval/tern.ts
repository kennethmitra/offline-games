import type { Site, SiteKind } from './model';

type Landmark = readonly [name: string, shortName: string, x: number, y: number];
interface Bay {
  home: Landmark;
  yard: Landmark;
  station: Landmark;
  expansion: Landmark;
  mouth: Landmark;
}

// Listed clockwise from Lantern Bay. The coastline is authored; opening access is equal.
const bays: Bay[] = [
  {
    home: ['Lantern Bay', 'Lantern', 19, 82],
    yard: ['Timber Yard', 'Timber', 11, 93],
    station: ['Eelgrass Station', 'Eelgrass', 7, 76],
    expansion: ['Shell Yard', 'Shell', 13, 63],
    mouth: ['Bay Mouth', 'Bay Mouth', 31, 69],
  },
  {
    home: ['Quarry Haven', 'Quarry', 18, 21],
    yard: ['Slate Yard', 'Slate', 8, 12],
    station: ['Salt Station', 'Salt', 24, 7],
    expansion: ['Flint Yard', 'Flint', 36, 14],
    mouth: ['North Sound', 'N. Sound', 31, 32],
  },
  {
    home: ['Plover Cove', 'Plover', 80, 17],
    yard: ['Dune Yard', 'Dune', 87, 7],
    station: ['Windward Station', 'Windward', 94, 23],
    expansion: ['Drift Yard', 'Drift', 88, 36],
    mouth: ['East Narrows', 'Narrows', 68, 29],
  },
  {
    home: ['South Hook', 'S. Hook', 80, 81],
    yard: ['Keel Yard', 'Keel', 93, 87],
    station: ['Cattail Station', 'Cattail', 76, 93],
    expansion: ['Reed Yard', 'Reed', 63, 86],
    mouth: ['Silt Channel', 'Silt Ch.', 72, 68],
  },
];
const frontier: Landmark[] = [
  ['Cutwater Yard', 'Cutwater', 17, 48],
  ['Kelp Station', 'Kelp', 49, 19],
  ['Cinder Yard', 'Cinder', 83, 52],
  ['Tern Station', 'Tern', 48, 82],
];

function site(id: number, kind: SiteKind, [name, shortName, x, y]: Landmark, sector: number | null): Site {
  return { id, kind, name, shortName, position: { x, y }, sector, owner: null };
}

export function ternSites(chart: number): Site[] {
  const sites: Site[] = [];
  for (const [sector, bay] of bays.entries()) {
    const home = sector * 3;
    const owner = (sector - chart + 5) % 4;
    sites[home] = { ...site(home, 'home', bay.home, sector), owner };
    sites[home + 1] = { ...site(home + 1, 'yard', bay.yard, sector), region: 'sheltered', owner };
    sites[home + 2] = { ...site(home + 2, 'station', bay.station, sector), region: 'sheltered' };
    sites[12 + sector] = {
      ...site(12 + sector, 'yard', bay.expansion, sector),
      region: 'sheltered',
      startingBots: 1,
    };
    sites[16 + sector] = {
      ...site(16 + sector, sector % 2 ? 'station' : 'yard', frontier[sector], null),
      region: 'frontier',
      startingBots: 0,
    };
    sites[20 + sector] = site(20 + sector, 'passage', bay.mouth, sector);
  }
  sites.push(
    site(24, 'passage', ['Needle Pass', 'Needle', 39, 42], null),
    site(25, 'passage', ['Lee Passage', 'Lee', 62, 59], null),
    site(26, 'lighthouse', ['Lighthouse', 'Lighthouse', 50, 50], null),
  );
  return sites;
}

// Rank equivalent choices from each captain's perspective. The first neighbor shares
// a frontier Yard, the other shares a Station, regardless of which way the bay faces.
export function ternPriority(id: number, sector: number): number {
  const yard = sector - (sector % 2),
    station = (sector + (sector % 2 ? 0 : 3)) % 4;
  const yardNeighbor = sector % 2 ? sector - 1 : sector + 1;
  const neighbors = [sector, yardNeighbor, (sector + 2) % 4, (yardNeighbor + 2) % 4];
  if (id < 12) return neighbors.indexOf(Math.floor(id / 3)) * 3 + (id % 3);
  if (id < 16) return 12 + neighbors.indexOf(id - 12);
  if (id < 20) return 16 + [yard, station, (yard + 2) % 4, (station + 2) % 4].indexOf(id - 16);
  if (id < 24) return 20 + neighbors.indexOf(id - 20);
  if (id < 26) return id === 24 + yard / 2 ? 24 : 25;
  return id;
}

export function ternEdges(): [number, number][] {
  const edges: [number, number][] = [];
  for (let i = 0; i < bays.length; i++) {
    const home = i * 3,
      expansion = 12 + i,
      mouth = 20 + i,
      port = 16 + i;
    const previous = 16 + ((i + 3) % 4);
    edges.push(
      [home, home + 1],
      [home, home + 2],
      [home + 1, home + 2],
      [home, expansion],
      [home + 2, expansion],
      [home, mouth],
      [expansion, mouth],
      [mouth, previous],
      [mouth, port],
      [previous, port],
      [port, i < 2 ? 24 : 25],
    );
  }
  // Frontier Stations on the tidal current can enter either inner passage.
  edges.push([17, 25], [19, 24], [24, 26], [25, 26]);
  return edges;
}
