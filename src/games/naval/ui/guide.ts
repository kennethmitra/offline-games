import { icon } from './symbols';
export function fieldGuide():string {
  const rules=[
    ['flag','Score the card','Rounds 2–7 award their round number in points. Last light is worth 10. Tied captains each score the full card.'],
    ['route','Sail','Stay, sail one route, or Boost along two. Only you may enter your Home. Gold routes mark straits. Hold the two outposts at either end for Strait watch.'],
    ['ship','Use your rooms','Spend 1 energy each to Boost with the Engine, Lift with the Winch, or Fire with the Guns. You can order all three together.'],
    ['clock','Read the beats','Your beat is 1 plus routes sailed plus empty stations. Four bots fully crew a ship. Modules can improve individual rooms. Rooms act through beat 4.'],
    ['lift','Lift','Lift at the Lighthouse on a delivery card, or capture an outpost. Each defending bot delays your capture one beat. Neutral bots do not defend. Tied captures keep the flag in place.'],
    ['fire','Fire','Choose a rival and its Engine, Winch or Guns. Shots land together before lifts. Working Guns that have not fired can immediately answer every attacker on that beat. A prepaid shot covers return fire.'],
    ['build','Repair and tow','Repair each broken room for 1 titanium, free at Home. Three broken rooms send you Home. The last attacker salvages half your cargo, rounded down. You keep your bots, modules and points.'],
    ['bot','Put bots to work','Sheltered berths make 1 titanium at a Yard or 1 energy at a Station per bot. On Tern Sound, frontier berths marked 2× make two. Capture a frontier, then land bots there the following round. Move bots before sailing from your outpost. After repairs, build a bot or fit one deck module at a site you own.'],
  ];
  return `<div class="ll-guide-list">${rules.map(([glyph,title,desc])=>`<section>${icon(glyph,26)}<div><h3>${title}</h3><p>${desc}</p></div></section>`).join('')}</div>
  <details class="ll-details"><summary>Fleet readings</summary><p>Inspect a ship at your site or one route away to see its crew, cargo, modules and damage. Farther away you keep your last dated reading.</p></details>
  <details class="ll-details"><summary>Campaigns and ties</summary><p>Three fresh charts begin with Tern Sound. Homes rotate each game. Most VP wins a chart, with outposts breaking ties. Equal campaign totals share the win.</p></details>`;
}
