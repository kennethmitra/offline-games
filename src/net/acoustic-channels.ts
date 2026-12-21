/** Channel zero is the saved table carrier. The first two seats get widely spaced
 * uplinks so small tables can use 600 baud. The other seats fill the gaps. */
export function gameCarriers(tableHz: number): number[] {
  const offsets = [2, -2, 4, -4, 1, -1, 3, -3, 5, -5];
  const uplinks = offsets.map(step => tableHz + step * 600)
    .filter(hz => hz >= 16_500 && hz <= 19_900);
  return [tableHz, ...uplinks.slice(0, 5)];
}

/** At 0.5 roll-off two 300-baud signals occupy 450 Hz each. Allow the
 * 900 Hz-wide 600-baud profile only when neighboring carriers leave room. */
export function uplinkBaudLimit(carriers: readonly number[], channel: number, guests: number): number {
  return carriers.slice(0, guests + 1).some((hz, i) =>
    i !== channel && Math.abs(hz - carriers[channel]) < 1200) ? 300 : 600;
}
