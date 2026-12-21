# Naval game rulebook

**First table playtest · 3–6 captains · 8 rounds · 35–45 minutes**

You have one flagship and one roster of worker bots. A bot left at a titanium yard can keep earning after you sail. The same bot aboard ship could carry the energy cell that gets your winch moving one beat ahead of a rival. You win by scoring the most victory points (VP) by the end of round 8.

This is a playable ruleset for paper or a future phone implementation. The round count, chart, starting inventories, costs, timing and objective schedule are first-playtest choices. The current phone app runs the acoustic link and speed tests. You can play this ruleset with counters and written orders.

## Set the table

Draw one sector per captain in a clockwise ring. Number the sectors from 1 to the player count. Each has a **Home**, a **Yard** and a **Tidal Station**. Draw one shared **Lighthouse** in the middle.

| Draw these two-way routes | What they connect |
| --- | --- |
| Home ↔ Yard and Home ↔ Tidal Station | Your home and the two outposts in its sector. Only its captain may enter a Home. |
| Yard ↔ Tidal Station | Both outposts in the same sector. |
| Tidal Station ↔ next Yard clockwise | The strait between neighboring sectors. The last sector connects back to sector 1. |
| Every Tidal Station ↔ Lighthouse | The approaches to the common objective. A Yard can later build its own shortcut. |

Seat captains clockwise, one per Home. Give each a flagship, **four named bots, two titanium, two energy and zero VP**. Draw the ship's Hold in the middle with a door to each of three rooms, Engine, Winch and Signal Room. Start one bot in each room including the Hold. Number the starting bots consecutively around the table, in Hold, Engine, Winch, Signal Room order on each ship. The Hold starts with both resources. Equipment starts working with empty sockets. Each room-to-room journey passes through the Hold.

Every Yard and Tidal Station starts neutral with **two distinct idle bots**, two production berths and an empty store. Continue numbering the outpost bots clockwise, Yard before Station. IDs stay with their bots across captures. Homes are permanent safe docks. The Lighthouse is a public work site. Put scores, flags, outpost stores, ship pieces and the round number on the chart. Keep ship cargo on its captain's ship board. Choose the starting strait by drawing a sector number in view of everyone. Record it as **A**. Strait A connects Station A to the next Yard clockwise.

## Play one round

| In order | All captains resolve the same step |
| --- | --- |
| **1. Plan together** | Read this round's objective and the next one. Each captain secretly locks one course, one ship action with its target, and any changes to standing bot priorities, shore duties or dock transfers. Keep existing assignments unless you change them. |
| **2. Depart** | Apply declared transfers at the friendly dock where you start. Record who owns each outpost and which named bots occupy its production berths. Move every flagship's first leg simultaneously. Ships can cross paths and share a site. |
| **3. Work four beats** | At each beat, bots claim jobs, walk, carry materials or operate equipment. Resolve completed ship actions in the order below. Mark any captures, ties, damage and objective completions as they happen. |
| **4. Settle ports** | Complete eligible refits. Pay out production into each site's store. Then apply declared arrival transfers for ships at friendly, uncontested docks, including a dock just captured. Newly installed upgrades become available next round. |
| **5. Score and report** | Award the current objective and first-production points. Show what changed, when a race was decided, and why any ordered job stalled. Advance the round once. After round 8, compare total VP. Equal highest scores share the win. |

**Planning window.** Two to three minutes is a good target. Everyone reveals together when ready. On-chart timing always comes from work beats. On paper, use face-down orders and a four-space beat track.

## Give the flagship orders

A course is **Hold** or one printed edge. With **Boost**, name a second consecutive printed edge when planning. A working, staffed tide gate may replace the first leg. If a first leg is illegal, the ship holds and drops its second leg. Routine one-edge movement is available even with a damaged Engine. Boats passing on an edge interact only when they actually share a site.

| One ship action | What completes it |
| --- | --- |
| **Secure an outpost** | Name the Yard or Tidal Station where you intend to finish the first leg. One operator and one energy in a working Winch lower or raise the landing platform. The earliest qualifying beat wins control. A captain who already owns the site can order Secure to defend it. |
| **Hoist an objective** | At the announced public site, operate the powered Winch for one beat. Bring the listed cargo as well as the cell for the Winch. A buoy outside a rival's port is accessible for a public hoist. Its outpost store and bots stay with their owner. |
| **Disrupt a room** | Name a rival and one of their three equipment rooms. Operate the Signal Room with one energy while both ships are at the same site. A burst of cartoon signal interference trips that room. A working repair kit can absorb it. |
| **Boost** | Operate the Engine with one energy. Move the second leg on the beat the Engine fires. A boost spends the ship's action, so a fast arrival can position you for the next round or protect a holding objective. |
| **Refit** | Hold at a friendly dock for the round. A bot in the Hold spends one work beat fitting the chosen upgrade. The dock, cost and payment rules are below. |
| **Stand by** | Follow your course. Bots can still repair, haul and stock the rack. |

A powered action requires a cell already in the room at the start of the beat. A Winch operator can use a stocked rack directly. Spend one cell on a valid operation. A tied lift spends the cell, as does a disruption absorbed by a kit. If the named target is absent, the room is disabled, cargo is missing or the race has already closed, the operation waits and keeps its cell. A ship completes at most one action each round. An unfinished ship order expires at round end.

**Same-beat order.** Take a snapshot of positions and ready work at the start of each beat. Resolve all valid disruptions against those positions simultaneously. Both signals fire in a mutual exchange. An unprotected room hit this beat loses its pending operation. Then resolve surviving boosts, then surviving lifts and other operations. A ship that arrives by boost can first be targeted at its new site on the next beat. Hauls, repairs and installations performed this beat supply later beats. A lift completed on an earlier beat stands.

## Run the bots

A ship bot has a standing priority list of **Haul**, **Operate** and **Repair**. You may reorder or disable jobs for each bot during planning. Initially the Hold bot prefers Haul, Repair, Operate. The other three prefer Operate, Haul, Repair. Each bot keeps its actual room, carried item and identity as the game advances.

| Job | What a bot does in one beat |
| --- | --- |
| **Travel** | Walk through one door toward the next step of its job. The bot can carry one titanium or one cell. |
| **Haul** | At the source, pick up one requested item. At the destination, use a later beat to put it in the room's socket, parts tray or rack. Each of picking up, walking through a door and putting down takes its own beat. |
| **Operate** | If present in a ready room at the start of the beat, use the room once for the captain's order. A Refit requests an operator in the Hold. |
| **Repair** | At a damaged room with one titanium in its tray, spend one beat and the titanium to fix it. A room tripped this round can be repaired starting next round. It works again on the beat after repair. |
| **Watch a kit** | During planning, one bot may be assigned to a specific installed kit. It walks to that room and spends its remaining beats on watch. A bot already in position at the start of a beat can protect the room that beat. |

Rooms post work only when it can help. A powered order requests one cell if its socket and usable rack are empty. Damage requests one repair part, then a repairer. An empty installed rack also requests one spare cell. A ready action requests one operator. Each room holds at most one cell in its ordinary socket and one titanium in its parts tray. The Hold cannot be tripped.

On paper, move watch bots first, then assign unclaimed jobs to free bots in permanent ID order. Each picks its highest enabled job with available supplies, then the nearest next step. Break equal distances in Engine, Winch, Signal Room, Hold order. Supply the current order before stocking a spare rack. Reserve each item and job for one bot. All bots then take **one** step from the same start-of-beat state. A cell deposited on beat 3 can power an operator on beat 4.

**A first move you can play immediately.** Sail from Home to your Yard and order Secure. The Hold bot picks up a cell on beat 1, walks to the Winch on beat 2 and deposits the cell on beat 3. An operator lifts on beat 4. If yours is the only completed lift, take the flag and assign the two newly recruited bots. Leaving both on salvage gives you two titanium at the end of the next full round, provided the Yard stays yours and uncontested.

Bots keep an unfinished job between beats. At a new planning window, reconsider jobs under the new orders. A bot carrying an item finishes an applicable delivery first. If its destination no longer needs the item, it walks it back and deposits it in the Hold. An idle bot waits in place. A room's status should name its next dependency, for example *Winch waiting for energy. Pip is carrying the cell from the Hold.*

## Capture, dock and produce

**The flag belongs to the first ship to complete Secure.** Passing through, arriving first or hearing a packet first grants no control. If two or more ships tie on the earliest successful beat, lock that site as contested until the round ends. Its prior flag stays, its shore bots stay, and it allows no production, arrival transfers or holding score that round. Later lifts cannot break that tie. Clear the contested marker before the next planning window. A unique first lift also closes that site's capture race for the round. If the existing owner wins, its flag and shore assignments continue. Repeat this procedure independently at every site.

**Resolve control before taking bots or supplies.** On a change of flag, the site's store, upgrades and every bot physically ashore pass to the new captain. Those bots become idle until assigned. Bots already aboard a ship stay with that ship. Ownership persists after a flagship leaves, even at an empty outpost. Recapture creates zero new bots.

**Dock orders are part of the original plan.** At departure you may change duties for bots already at any outpost you own. Moving a bot or cargo between land and ship requires the flagship at that dock. Name which bots embark or go ashore and how much loose cargo moves each way. A conditional arrival order can name the neutral bots you intend to take if you win. A captain must keep at least one bot aboard. A bot unloading from a ship puts any carried item in the ship's Hold before stepping ashore. Unmentioned bots and stock stay where they are. By default, the arriving ship loads the site's loose stock after production. Holding at that dock also triggers the arrival window. A captain can order some or all of it left behind. Continuing workers keep their berths. Fill vacancies from new assignments in ascending bot ID order. Excess bots wait idle ashore. Homes can refit ships and give relief, and have no shore workforce or store.

| Site or duty | Round-end effect |
| --- | --- |
| **Titanium yard** | Each qualifying bot on a salvage berth produces one titanium. |
| **Tidal station** | Each qualifying bot on a generator berth produces one energy cell. One cell holds one energy. |
| **Idle shore bot or gate tender** | Holds its place and produces zero. |
| **Home relief** | At the arrival window, a flagship at its own Home with zero energy anywhere aboard receives one cell in its Hold. Independently, a ship with a tripped room and zero titanium anywhere aboard receives one titanium in its Hold. |

For production, the **same named bot** must occupy a production berth from the departure snapshot through settlement, under the same owner, at an uncontested site. A capture produces nothing for its new owner that round. A bot posted on capture can earn its first unit after the next full production round. Site stores and holds have unlimited capacity in this playtest. Material at a distant site is available when a friendly ship comes to load it.

## Spend titanium and energy

Pay refit costs at settlement from the ship's Hold first, then from that dock's existing store. A ship must have held position, have completed its fitting beat and still control an uncontested dock. If any requirement fails, keep the materials and the ship has used its action. A successful installation is usable next round.

| Refit | Cost | Effect |
| --- | --- | --- |
| **Extra production berth** | 3 titanium | At a Yard or Tidal Station, raise capacity from two working bots to three. May be built once at that site. Staffing it still costs a bot. |
| **Winch cell rack** | 4 titanium | At any friendly dock, add one spare-cell rack in the Winch room. A hauler can stock it on a round with a different ship action. The next lift can use that cell immediately. One rack per ship. |
| **Tide gate** | 4 titanium | At a Yard, open a direct route to the Lighthouse. Its owner can use the shortcut in either direction by posting one bot to the Yard's gate controls at departure and spending one cell from the ship's Hold. Check ownership, staffing and payment before the first leg moves. One gate per Yard. A new owner inherits the installation and must staff it. |
| **Room repair kit** | 2 titanium | At any friendly dock, stage a single-use kit in one equipment room. With a bot on watch, it absorbs the first interruption there. Several signals hitting that room on the same beat count as one interruption. An unused kit stays. Each room holds one kit. |

Ship damage affects the chosen system. A tripped Winch can lose a five-point race. A tripped Engine can lose the second leg of a course. Captains keep their ship, bots aboard and accumulated VP after an encounter. Everyone plans again next round.

## Score the public objectives

All public objectives are worth **5 VP**. Run the schedule in order with the whole schedule visible. A hoist race awards the points to the unique earliest valid lift. An earliest-beat tie closes that race with zero VP awarded. Only the winner unloads required objective cargo, which leaves play. A holding objective uses the departure ownership snapshot and settlement flags. Both named sites must stay owned by the same captain and uncontested for the entire round.

| Round | Objective | How to score |
| --- | --- | --- |
| 1 | Make port | Establish your position. No public objective pays this round. |
| 2 | Light the beacon | Hoist at the Lighthouse. |
| 3 | Working coast | Produce both titanium and energy this round. Among qualifying captains, the unique highest combined production wins. A tied high score pays nobody. |
| 4 | Strait watch | Hold both ends of strait A for the whole round. One flagship can leave a flag behind and work at the other end. |
| 5 | Supply run | Hoist two titanium from your Hold to the public buoy at Station A. Bring a cell to operate the Winch. |
| 6 | Replacement lens | The replacement lens arrives at the Lighthouse. Hoist it there during round 6. |
| 7 | Far strait | Hold both ends of the strait located half a ring clockwise from A, rounding down. On a five-captain chart that is two sectors clockwise. |
| 8 | Last light | Hoist one titanium and one energy from your Hold at the Lighthouse. The delivery cell is additional to the cell spent operating the Winch. |

Each captain also scores **2 VP for their first titanium production** and **2 VP for their first energy production** in the match. Mark each once, including when both occur together. A capture, a disruption and an unspent stockpile are worth zero VP. A captain can earn at most four points from production milestones. One public objective alone is worth more.

## What rivals can read

Ship positions, flags, site upgrades, shore bot duties, site stores, objective progress and scores are public after resolution. At your site and sites one printed edge away, you can inspect a rival's last observed equipment damage, fitted rack or kit, whether the rack was loaded, and which room last operated. More distant readings retain their last observed round. A gate does not extend inspection range. Your own ship shows every bot, item and work queue. Upcoming courses, actions, targets, transfers and priority changes stay hidden during planning. Table talk is open and agreements are voluntary.

## Two rulings to try at the table

**Who owns the bots?** Blue wins a neutral Station's lift on beat 3. Its bots, Pip and Rivet, now belong to Blue. Blue's arrival order puts Pip on a generator and brings Rivet aboard. This capture yields zero energy. If Pip works the next full round, one cell goes into the Station's store. If Red later captures it while Blue is away, Red gains Pip and any stored cell. Rivet remains aboard Blue's flagship. The Station has supplied the same two bots throughout.

**Can the trailing captain steal the lens?** Blue leads Gold 9–7. Both sail to the Lighthouse in round 6. Blue has a loaded Winch rack and an operator in position, so its lift is ready on beat 1. Gold ordered Disrupt against Blue's Winch and has a ready Signal Room. Both operations fall on beat 1. Gold's signal trips Blue's Winch before its lift. Gold spent its action disrupting and scores zero for that alone. If a third captain completes a lift on beat 4, that captain earns five. If Blue had posted a bot to a Winch repair kit, the kit would absorb Gold's signal, Blue would hoist on beat 1 and Blue would lead 14–7. A different Gold order, Hoist with a ready Winch, could instead win 12–9 if Blue's operator needed another beat.

## Playing over the acoustic link

The host is a captain with the same orders and bot budget as everyone else. All phones start from the same chart, unit IDs and rules version. A phone sends the round number, its compact course and action, and only the assignments or dock instructions it changed. The host collects one final order per captain, then publishes one numbered reveal in seat order. Each phone resolves the same four beats and payouts locally. Ship movement, individual bot footsteps and meter animations need no radio messages.

A receipt identifies the latest consecutive reveal that phone applied. A repeated reveal is acknowledged again and applied only once. If a phone misses a round, replay its missing reveals, or restore a confirmed checkpoint containing the chart, stores, bots, open damage, milestones and scores. Resume planning from the same round. A missing packet pauses the reveal. If a captain has actually stepped away, the table can agree aloud to record Hold and Stand by for that seat while its standing shore duties continue. If the host disconnects, pause until the group can resume from the last agreed round.

For a **longer campaign**, play three eight-round charts and add each captain's VP across the three. Rotate the Home seats and starting strait each game. Start each chart with the standard ships, bots and cargo so a captain who finishes behind has a fresh economy. Equal highest campaign totals share the win.
