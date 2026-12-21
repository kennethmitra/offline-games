import siteAtlas from '../art/sites.webp';

// The chart and controls share the same set of signal marks.
const linework: Record<string, string> = {
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  back: '<path d="m14 5-7 7 7 7"/>',
  down: '<path d="m5 9 7 7 7-7"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  plus: '<path d="M12 5v14m-7-7h14"/>',
  minus: '<path d="M5 12h14"/>',
  check: '<path d="m4.5 12 4.8 4.7L20 6"/>',
  book: '<path d="M12 6v14m0-14C9 3 5 3 2 4v14c4-1 7-1 10 2 3-3 6-3 10-2V4c-4-1-7 0-10 2Z"/>',
  flag: '<path d="M5 21V4c5-4 9 4 15 0l-2 5 2 3c-6 4-10-4-15 0"/>',
  signals: '<path d="M4 21V3l7 3-7 4m9 11V6l7 3-7 4"/>',
  anchor: '<circle cx="12" cy="5" r="2.4"/><path d="M12 7.5V21M8 11h8M3 15c1 5 5 6 9 6 5 0 8-2 9-6M3 19v-4h4m10 0h4v4"/>',
  helm: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="1.5"/><path d="M12 2v8m0 4v8M2 12h8m4 0h8M5 5l5.5 5.5m3 3L19 19m0-14-5.5 5.5m-3 3L5 19"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="m16.5 6.5-2.8 7.2-6.2 3.8 2.8-7.2 6.2-3.8Z"/>',
  ship: '<path d="m2 16 4 4h12l4-5-20 1Z" fill="currentColor"/><path d="M12 14V2l-7 11h7Zm3-10v9h5l-5-9Z"/>',
  phone: '<rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M10 18h4"/>',
  link: '<path d="M3 8c2 2 2 6 0 8m4-11c4 3.5 4 10.5 0 14m14-11c-2 2-2 6 0 8m-4-11c-4 3.5-4 10.5 0 14"/><circle cx="12" cy="12" r="1" fill="currentColor"/>',
  captain: '<path d="m3 7 3 3h12l3-3c-2-5-16-5-18 0Zm3 3v2c3 2 9 2 12 0v-2M7 14c0 3 2 6 5 6s5-3 5-6"/>',
  fleet: '<path d="m2 16 3 4h7l3-4H2Zm4-2V6l5 8H6Zm7-2h8l-2 3m-5-5V3l4 7h-4Z"/>',
  bot: '<path d="M12 5V2m-6 5h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2ZM1 11v4m22-4v4m-14 0h6"/><path d="M8 11h1m6 0h1"/>',
  energy: '<path d="m14 1-11 13h8l-1 9L21 9h-8l1-8Z" fill="currentColor" stroke-linejoin="round"/>',
  titanium: '<path d="m3 10 6-6h9l4 5-7 10H6l-4-6 1-3Z"/><path d="M3 10h12l7-1m-7 1-3 9M9 4l6 6"/>',
  trophy: '<path d="M7 3h10v5c0 5-2 7-5 7s-5-2-5-7V3Zm10 2h4c0 5-1 7-5 7M7 5H3c0 5 2 7 5 7m4 3v4m-5 2h10m-8-2h6"/>',
  route: '<circle cx="5" cy="16" r="2.5"/><circle cx="19" cy="7" r="2.5"/><path d="M7.5 16h3a3 3 0 0 0 3-3v-3a3 3 0 0 1 3-3"/>',
  boost: '<path d="m3 6 6 6-6 6m8-12 6 6-6 6m8-12 3 3"/>',
  lift: '<path d="M8 3h9M12 4v6m-3 0h6m-3 0v4c0 5 7 5 7 0v-1m-5 7c-5 1-9-2-9-6"/>',
  fire: '<circle cx="12" cy="12" r="6"/><path d="M12 2v6m0 8v6M2 12h6m8 0h6"/>',
  crew: '<path d="M4 20v-3c0-2 2-4 5-4s5 2 5 4v3m1-6c3 0 5 2 5 4v2"/><circle cx="9" cy="7" r="3"/><path d="M15 4c5 0 5 6 0 6"/>',
  build: '<path d="m4 20 9-9m-5-5 4-4 4 4-2 2 7 7-3 3-7-7-2 2-4-4 3-3Z"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/>',
  eye: '<path d="M2 12c3-5 6-7 10-7s7 2 10 7c-3 5-6 7-10 7S5 17 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
  log: '<path d="M6 3h12l2 3v15H4V3h2Zm2 5h8m-8 4h8m-8 4h5"/>',
  spark: '<path d="m12 2 2.2 6.8L21 11l-6.8 2.2L12 20l-2.2-6.8L3 11l6.8-2.2L12 2Z" fill="currentColor"/><path d="M19 2v4m-2-2h4"/>',
  beacon: '<path d="m7 21 2-12h6l2 12M6 21h12M8 9h8M9 8V4l3-2 3 2v4M2 5l3 1m14 0 3-1"/>',
  map: '<path d="m2 5 6-2 8 3 6-2v15l-6 2-8-3-6 2V5Zm6-2v15m8-12v15"/>',
  warning: '<path d="m12 3 10 18H2L12 3Z"/><path d="M12 9v5m0 3v.3"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  volume: '<path d="M3 9h4l5-4v14l-5-4H3V9Zm12-1c3 2 3 6 0 8m3-11c6 4 6 10 0 14"/>',
  crown: '<path d="m2 7 5 4 5-7 5 7 5-4-3 12H5L2 7Zm4 9h12"/>',
  pass: '<path d="M3 10h15m-4-4 4 4-4 4m7 2H6m4-4-4 4 4 4"/>',
  list: '<path d="M9 5h12M9 12h12M9 19h12M3 5h1m-1 7h1m-1 7h1"/>',
  reset: '<path d="M4 10a8 8 0 1 1 2 8M4 4v6h6"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9 9c0-3.5 6-3.5 6 0 0 2-3 2.5-3 5m0 3v.2"/>',
  wave: '<path d="M2 9c2 0 3-3 5-3s3 3 5 3 3-3 5-3 3 3 5 3M2 16c2 0 3-3 5-3s3 3 5 3 3-3 5-3 3 3 5 3"/>',
  hand: '<path d="M9 12V5a1.7 1.7 0 0 1 3.4 0v6-2.5a1.6 1.6 0 0 1 3.2 0V11a1.5 1.5 0 0 1 3 0v1a1.4 1.4 0 0 1 3 0v3c0 5-3 7-7 7-3 0-5-1-6-3l-5-6c-1.2-2.2 1.2-3.7 3-2l2.4 2Z"/>',
};

const quadrants = {home:'0 0', yard:'320 0', station:'0 320', lighthouse:'320 320'};
export function symbolBank(): string {
  const line = Object.entries(linework).map(([key,shape]) =>
    `<symbol id="ll-i-${key}" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${shape}</g></symbol>`).join('');
  const sites = Object.entries(quadrants).map(([key,corner]) =>
    `<symbol id="ll-site-${key}" viewBox="${corner} 320 320" overflow="hidden"><image href="${siteAtlas}" width="640" height="640"/></symbol>`).join('');
  return `<svg class="ll-symbols" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg"><defs>${line}${sites}<symbol id="ll-site-passage" viewBox="0 0 24 24"><path d="M12 3v5m-3 6 2-7h2l2 7 4 2-2 3H7l-2-3Z" fill="#e4c981" stroke="#203f3d" stroke-width="1.4"/><path d="M3 21q3-2 6 0t6 0 6 0" fill="none" stroke="#abdaca" stroke-width="1.5"/></symbol></defs></svg>`;
}

export function icon(key: string, size = 20): string {
  return `<svg class="ll-icon" width="${size}" height="${size}" aria-hidden="true" focusable="false"><use href="#ll-i-${key}"></use></svg>`;
}

export function siteMark(kind: string): string {
  if(kind==='passage') return '<svg class="ll-site-mark ll-islet-passage" aria-hidden="true"><use href="#ll-site-passage"/></svg>';
  return `<span class="ll-site-mark ll-islet-${kind}" aria-hidden="true"></span>`;
}

export function compassRose(): string {
  return `<svg class="ll-compass-rose" viewBox="0 0 64 64" fill="none" aria-hidden="true"><circle cx="32" cy="32" r="18"/><circle cx="32" cy="32" r="21" stroke-dasharray="1 5"/><path d="m32 5 5 21 20 6-20 5-5 22-6-22-20-5 20-6 6-21Z"/><path class="ll-compass-ink" d="m32 5 0 27 5-6m20 6H32l5 5m-5 22V32l-6 5M6 32h26l-6-6"/><circle cx="32" cy="32" r="3"/></svg>`;
}
