# Sea charts

**Tern Sound** is the default eight-round voyage and opens the campaign. The four compact charts are available from the first game. The chart explorer uses the same sites, routes and starting crews as the game and works offline. [Explore Tern Sound and Open Sea](https://cyclicalventures.github.io/offline-games/docs/map-study.html)

## Tern Sound

Four sheltered bays surround a chain of rich outposts. Home is protected. The rest of a bay is defensible because of its approaches. An invader has to sail through the mouth and past the expansion Yard to reach the inner Station and starting Yard. After a tow, you can get back to either neighboring frontier with a single Boost.

| Destination from any Home | Shortest route | What is at stake |
| --- | ---: | --- |
| Own starting Yard | 1 leg | Starts under your flag with two titanium workers. |
| Own bay’s neutral Station | 1 leg | Capture two workers producing energy immediately. |
| Own bay’s expansion Yard | 1 leg | Capture one titanium worker. It also connects to your Station and the mouth of the bay. |
| Closest frontier Yard or Station | 2 legs | A neighboring Home is equally close. Both start empty. Each bot you land after capture earns two units per round. |
| Lighthouse | 4 legs | Two inner passages lead to the scoring site. The frontier Yards reach one passage each. The frontier Stations reach both. |
| Neighbor’s sheltered expansion / Station / starting Yard | 4 / 5 / 6 legs | A raid into the bay takes a commitment. These ports can all change hands. |
| Opposite bay’s expansion / Station / starting Yard | 5 / 6 / 7 legs | A cross-chart expedition leaves your own borders unattended. |

The chart has **27 sites and 48 routes**. There are 4 Homes, 12 sheltered outposts, 4 frontier outposts, 6 sea passages and 1 Lighthouse. Each frontier Yard has five approaches and each frontier Station has six. The four gold straits join adjacent frontier ports. Holding both ends of one scores **Strait watch** when that card is active. Income buys ship capability. The public cards award VP.

### Three openings

- **Build a region.** Blue sails from Lantern Bay to Eelgrass Station and Lifts. Its two workers start producing. Blue then sails directly to Shell Yard and Lifts for a third working outpost. With a Gunboat and no purchases, Blue ends round two with **7 titanium and 5 energy** and an income of **3 titanium and 2 energy per round**. Taking Shell first gives more early titanium and less energy.
- **Work the frontier.** Boost through Bay Mouth and Lift at Cutwater Yard. Gold can reach it through North Sound on the same round. Equal winning beats leave the flag neutral. If Blue wins, the berths are still empty. Starting the next round there, Blue can land two bots before sailing. Those two earn **4 titanium** and add two beats to an ordinary rival capture. A four-bot flagship would sail away with two bots and two empty ship stations.
- **Run for the light.** All hulls start Tern Sound with **3 energy**. When the visible round-two card calls for a delivery, Boost to a frontier port without lifting. You have exactly enough energy to Boost again and Lift at the Lighthouse in round two. A rival who stayed in the bay can already have a working Station and a second Yard.

Tern Sound stays north-up on every phone. Shaded shallows show the local economies. Gold **2×** labels mark the frontier. Tap **Inspect** for current income, workers and ships, or zoom from the whole chart to a view centered on your flagship.

### Regional playtest audit

The simulator plays one seed for each of the **720** possible orders of the six shuffled cards. Four Gunboats accepting the suggested orders staffed at least one frontier port in **497 of 720** games and landed a hit or absorbed one with armor in **712 of 720**. **376** games ended in a shared victory. Each opening suggestion reads the visible card. The seed varies rival captains’ choices between equivalent starts.

In another **2,880** games, one Gunboat in each flag position took its suggested opening, headed for the Lighthouse, then stayed and Lifted on delivery cards. It won **307 outright (10.7%)**, shared none, and scored all three deliveries in 66 games.

A mixed-hull sweep played all 24 assignments of the four hulls across all 720 decks, for **17,280 games**. Splitting a shared victory equally gave Blue **24.0%**, Gold **24.2%**, Coral **26.0%** and Jade **25.8%** of the win credit. The hulls were less even. The Gunboat earned **17.9%**, Cutter **40.1%**, Tug **22.3%** and Trader **19.8%**. The Cutter’s turbine removes the timing penalty on a second leg. A useful table test is whether early gunfire or a staffed frontier can force a Cutter off its planned route. These figures measure scripted play. Human match length and hull balance still need a table playtest.

Run `node --import tsx scripts/audit-naval.ts --chart=tern` for the opening and camping counts. Add `--hulls` for the mixed-hull sweep.

## Compact charts

Each 13-site chart has four sectors with a protected Home, one owned Yard, and a neutral Station. Both ports start with two bots and each working berth produces one unit per round. Home connects to both local outposts and those outposts connect to each other. Every Home is two routes from the Lighthouse. Compact charts start with two energy.

| Chart | Scoring straits | Lighthouse approaches |
| --- | --- | --- |
| **Open Sea** | Each Station to the next Yard clockwise | Every Station |
| **Reef** | Each Station to the next Yard clockwise | Every Yard |
| **Wide Approaches** | Each Station to the next Yard clockwise | Every Yard and every Station |
| **Sea Lanes** | Each Station to the next Yard and the next Station clockwise | Every Station |

In a campaign, choose two different compact charts to play after Tern Sound or let the seed draw them. Each chart starts a fresh economy. Homes rotate and VP carries into the campaign total.

## Earlier compact-chart simulations

Each chart was played in 60 simulated games by four identical computer captains. They used the combat rules in [the rulebook](naval-game-rules.md), but without modules, and with an older card set. Identical captains tie far more than people do, so compare the charts with each other rather than treating the numbers as predictions.

| Chart | Lighthouse cards shared | Round 4 leader wins | Shared wins | Raids per game | Hits per game | Most-damaged captain's average place |
| --- | --- | --- | --- | --- | --- | --- |
| Open Sea | 64% | 92% | 72% | 2.3 | 10.7 | 2.1 of 4 |
| Reef | 56% | 78% | 57% | 2.9 | 10.7 | 1.9 of 4 |
| Wide Approaches | 58% | 83% | 53% | 2.9 | 10.8 | 2.0 of 4 |
| Sea Lanes | 43% | 67% | 40% | 2.1 | 10.7 | 2.3 of 4 |

- **Sea Lanes did the most for comebacks.** The lane lets neighbors reach each other's Stations and the Lighthouse from more directions. Fewer captains could wait at the Lighthouse unchallenged, and a round 4 leader was much less safe.
- **Every chart kept fights frequent and survivable.** On all four, the captain who took the most damage still finished second on average.
- **Charts didn't change how newer captains do.** At a table of two experienced captains and two who followed the phone's suggested moves, each newer captain won 14% to 19% of games on every chart, where an even share is 25%. The rulebook's handicap for mixed tables, not the chart, is what closes that gap.
- **Two ideas failed.** *Wrecks* put a neutral Yard in each strait. Captains ended games with about 25 unspent titanium, twice the usual, and the gap between newer and experienced captains widened. *Shoals* put a neutral Station between each strait and the Lighthouse. That moved the Lighthouse three routes from Home, out of reach of one Boost, and energy piled up unspent.

## Compact-chart balance with the v4 rules

The shipping game was also tested with its actual modules, seven current cards and **Use suggested move** orders. One Gunboat takes its home-sector Station, sails to the Lighthouse as soon as possible and stays there. It orders Lift only on Lighthouse cards and never orders Fire or a build. Its Guns still return fire automatically. The other captains use the phone’s suggestions. Every captain takes a turn as the camper on every one of the 720 shuffled card orders. The results count outright victories, shared victories and games where the camper scored all three Lighthouse cards.

| Chart | Outright wins / 2,880 | Shared wins | All three Lighthouse cards scored |
| --- | ---: | ---: | ---: |
| Open Sea | 224 (7.8%) | 12 | 300 |
| Reef | 60 (2.1%) | 0 | 224 |
| Wide Approaches | 32 (1.1%) | 0 | 116 |
| Sea Lanes | 0 (0.0%) | 0 | 112 |

On four-player Open Sea, camping previously won **966 of 2,880** games outright (33.5%). Under v4 it won **224** (7.8%) and shared 12. It scored all three Lighthouse cards in **300** games, down from all 2,880. Those three cards can still be worth 15–23 of the 37 points printed on the deck, depending on the shuffle. Every outpost is within two routes of the Lighthouse, so control of the center still matters.

Rotating the camper produced identical results for every seat on each chart. Four identical Gunboats accepting every suggestion shared the overall victory on every card order and chart. Giving human captains different ships and orders breaks that symmetry. An early example is a Cutter boosting through its Yard on round 1 and tying a neighbor’s beat-2 Station capture. The flag then stays neutral. How often people take that risk, and how often they fight for later cards, still needs a table playtest.

The four compact charts contributed 11,520 camping trials and 2,880 all-suggestion controls to this sweep.

A second sweep seated one of each starting ship, played every card order with suggested moves, and tried all 24 assignments of hulls to flags. Each chart had 17,280 matches. The percentages below split a shared win equally among its winners. Each flag earned exactly 25% of the win credit on each chart.

| Chart | Gunboat | Cutter | Tug | Trader |
| --- | ---: | ---: | ---: | ---: |
| Open Sea | 21.2% | 26.6% | 28.3% | 23.9% |
| Reef | 17.1% | 27.0% | 24.7% | 31.3% |
| Wide Approaches | 24.1% | 22.7% | 27.1% | 26.1% |
| Sea Lanes | 22.7% | 14.7% | 44.4% | 18.2% |

Sea Lanes deserves a human playtest with a Tug and a Cutter at the same table. Its extra cross-sector routes give a Heavy crane more places to threaten a capture. The figures also reflect what the suggestion routine chooses to do with each hull. Run `node --import tsx scripts/audit-naval.ts --hulls` to reproduce this sweep.
