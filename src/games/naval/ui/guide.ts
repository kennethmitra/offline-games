import { icon } from './symbols';

export function fieldGuide(): string {
  const rules = [
    ['flag', 'Win the objective', 'From round 2, each objective awards 5 VP. Last light awards 8. The fleet can always see this round’s card and the next one.'],
    ['route', 'Plot a course', 'Stay, sail one route, or spend 1 energy to Boost along two. Only your flagship can enter your Home. Everyone reveals and sails together.'],
    ['lift', 'Lift or Jam', 'Each action costs 1 energy. Lift at the Lighthouse for a race, or at a rival or neutral outpost to capture it. Jam a named rival to stop their unfinished action if they end at your site.'],
    ['clock', 'Read the beats', 'Your beat is 1 plus routes sailed plus empty ship stations. Four bots fill the ship. Lower beats act first. Jams go first within a beat. An action after beat 4 fails.'],
    ['bot', 'Put bots to work', 'Each bot ashore makes 1 titanium at a Yard or 1 energy at a Tidal Station. Each defending bot delays a capture by a beat. Neutral bots offer no defense.'],
    ['trophy', 'Share a tie', 'Everyone tied for an objective earns the full points. A tied capture leaves the flag in place. After round 8, most VP wins. Most outposts breaks a chart tie.'],
  ];
  return `<p class="ll-intro">Secretly give your flagship one set of orders each round. Score the most victory points across eight rounds.</p>
    <div class="ll-guide-list">${rules.map(([glyph, title, desc]) => `<section>${icon(glyph, 26)}<div><h3>${title}</h3><p>${desc}</p></div></section>`).join('')}</div>
    <details class="ll-details"><summary>Building and crew moves</summary><p>Starting at an outpost you own lets you move bots between its three berths and your ship. Keep at least one aboard. Build one new bot for 3 titanium at a site you own, or a tide gate for 4 at a Yard you own. A gate opens a private route to the Lighthouse. Builds happen after production.</p></details>
    <details class="ll-details"><summary>What each captain can see</summary><p>Ship positions, flags, berths, scores and the two cards are public. A ship at your site or one route away shares its crew and cargo reading. Farther away, you see its last reading and round. Orders are secret until reveal.</p></details>
    <details class="ll-details"><summary>Playing three charts</summary><p>Play three eight-round charts. Home sectors rotate and each chart starts with fresh ships, cargo and objective cards. Highest total VP wins, and tied leaders share the campaign.</p></details>`;
}
