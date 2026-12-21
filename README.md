# Last Light

An offline mobile naval strategy game for exactly four captains. Play one eight-round chart in about 40 minutes, or rotate Homes across three charts for a campaign. One phone can host the whole group in pass-and-play, or each captain can use a phone and exchange orders through its speaker and microphone. [Play Last Light](https://cyclicalventures.github.io/offline-games/) · [Open Audio check](https://cyclicalventures.github.io/offline-games/?radio=1) · [Read the full rules](docs/naval-game-rules.md)

## Before boarding

1. Open the deployment on each phone while online. In Safari on iPhone, use **Share → Add to Home Screen**. In Chrome on Android, use **Install app**. Launch the installed app once while online to cache its assets.
2. Turn on airplane mode, switch Wi-Fi off, and reopen the PWA. **Set sail → One phone** starts pass-and-play without microphone permission.
3. For separate phones, open **Audio check** beside **How to play** on the title screen. Choose the same table carrier on every phone and check reception between each guest and the host in both directions. Each installation saves its carrier, transmit volume and name as you edit them. **Set sail → Nearby phones** uses those settings and assigns each guest an uplink automatically.

## Your first round

Pick a flagship. The Gunboat starts with armor, the Cutter with a turbine, the Tug with a crane and the Trader with a smelter. The default chart, **Tern Sound**, has 27 locations. For a steady opening, sail to your sheltered Station and Lift. Its two bots start producing immediately. A Gunboat finishes with 4 titanium and 4 energy. Next round you can sail straight to the neutral expansion Yard and put its waiting bot to work. For an early fight, Boost through the mouth of your bay to a frontier Yard or Station. Two neighboring Homes can reach it in the first round, and each bot you land there produces twice as much. **Use suggested move** reads the visible round-two card and can plot an early Lighthouse run.

From round two, read the current and upcoming objective. Tap the chart to sail. You can **Boost**, **Lift** and **Fire** in one order for one energy per room. When firing, choose a rival and the room you think it needs. Working Guns can return fire once, using any prepaid shot. Open **Crew & build** to move bots at an owned starting outpost or schedule a module or bot after repairs. The order preview shows the energy cost and when the Guns and Winch will act.

Cards in rounds 2–7 award their round number in VP. Last light awards 10. A chart goes to the captain with the most VP, then the most outposts. Equal campaign VP totals share victory. The three-chart campaign opens on Tern Sound. Open Sea, Reef, Wide Approaches and Sea Lanes are available immediately as compact single charts or campaign follow-ups. [Ship modules](docs/naval-ship-modules.md) · [Chart layouts and balance results](docs/naval-charts.md)

## How the code fits together

| Responsibility | Source |
| --- | --- |
| Chart, card deck, individual bots, legal moves, beat previews, standings and dated sightings | `src/games/naval/chart.ts`, `tern.ts`, `game.ts`, `model.ts` |
| Resolve aimed shots, return fire, damage and lifts by beat | `src/games/naval/combat.ts`, `systems.ts` |
| Resolve towing, flags, income, repairs, builds and VP | `src/games/naval/resolve.ts` |
| Encode a complete order in four bytes, plus a nine-byte match configuration sent once | `src/games/naval/orders.ts` |
| Draw the touch chart, order controls, report and handoff screens | `src/games/naval/ui/` |
| Supply the UI a room and replay a saved local match | `src/games/naval/controller.ts`, `src/play/room.ts`, `local-room.ts` |
| Collect private orders, publish seat-ordered reveals and resume from a host checkpoint | `src/play/turn-batch.ts`, `src/net/host-session.ts`, `client-session.ts`, `session-room.ts` |
| Select per-frame codebook and Zstandard compression | `src/transport/payload-codec.ts` |
| Choose modulation and baud from matched receipts and acquire the signal | `src/net/rate-control.ts`, `src/modem/rate-receiver.ts` |
| Exchange abstract frames using simulated air or the acoustic modem | `src/net/link.ts`, `sim.ts`, `acoustic-link.ts`, `src/modem/` |

A proposal carries the turn, up to two legs, Lift, the Fire target and room, the shore allocation, and a bot or a module and deck slot. A BPSK receipt identifies the sealed seat, turn and received modulation and baud. Only the host collects the pending choices. Once every seat is sealed, it publishes one numbered reveal in seat order. The game payload takes 18 bytes for four captains, including the reveal type and turn. Every phone resolves it locally. Duplicate packets never repeat a payout. All phones hold the full game state, and the interface enforces fog of war on the honor system. Update every phone before starting a v5 table. The new rules start a fresh match.

The local save includes the seed, revealed rounds and still-sealed inputs. **Name** is shared between Audio check and Nearby phones. Each installation has a persistent 32-bit player ID. Joining maps that ID to a seat, and orders thereafter carry the compact seat number. Two players can use the same name. Their flags distinguish them in the game. Editing a name and rejoining updates the table’s roster and preserves that player’s sealed orders. The host can also resume under a new name. In pass-and-play, **Player names** lets friends name each flag on the shared phone.

A missing captain can take an agreed Stay order, recorded on the host. The radio stays quiet while players consider their decisions.

## Check a table

1. Disconnect headsets, uncover the speakers and microphones, and start with two phones about a handspan apart. Set both to **18.5 kHz**. Keep the app in the foreground and use a moderate media volume.
2. Choose **Host a table** on one phone and **Join a table** on the other. Allow microphone access. Joining makes a call, the host replies, and the crew sends a receipt. The host adds a name to its roster when that receipt arrives.
3. Send a short message in each direction. Move the phones to their intended seats and add the rest of the crew. The host can check the crew again after moving seats. A roster entry records a successful check during this session.
4. If a phone misses a reply, bring the phones closer and retry. Try **17.5 kHz**, then **16.5 kHz** on every phone if needed. **19.0 kHz** is available for comparison. Retuning starts a fresh roster. If the app reports a low sample rate, switch back to built-in audio.
5. To check overlapping orders, start a four-phone game in **Nearby phones**. Put the host within earshot of all three guests and leave its order open. All three guests tap **Seal orders** together. Each should see **Orders sealed**. Seal the host's order and compare the round reveal on all four phones.

**Signal diagnostics** plots the latest decoded frame. The dots show equalized I/Q samples and the crosses mark the two, four or eight ideal symbols for its mode. It reports microphone and silent self-test frames separately, including header or CRC failures, SNR, preamble correlation, frequency offset and clock drift.

**Test message** reports queue time, channel waiting, waveform duration and delivery confirmation. An idle, paired sender listens for 80–280 ms. Discovery, nearby transmissions, and the other phone’s microphone turnaround can add time. One designated phone acknowledges a group message. The page names that phone. A retry uses the same message ID so the receiver shows the text only once.

**Link speed test** measures one pair on the selected table carrier using the same automatic rate controller and retry loop as game proposals. Choose a confirmed phone and tap **Run speed test**. Each of three blocks carries 64 useful bytes. A BPSK receipt identifies the block, its actual payload mode, and which blocks have arrived. The sender can change modulation before its very next block or retry. A final cumulative report can recover missing receipts. The result shows confirmed bytes per second from tap to receipt, counting each block once, plus every mode attempted. Try both directions and repeat after moving the phones.

| Payload modulation | Baud | Raw bits/s | Bits/s after rate-½ coding, before frame overhead |
| --- | ---: | ---: | ---: |
| BPSK | 150 | 150 | 75 |
| BPSK | 300 | 300 | 150 |
| QPSK | 300 | 600 | 300 |
| 8-PSK | 300 | 900 | 450 |
| QPSK | 600 | 1,200 | 600 |
| 8-PSK | 600 | 1,800 | 900 |

Ordinary data starts at 300-baud QPSK. After two clean deliveries a sender probes 600-baud QPSK. A missed probe returns to the proven setting. After a miss, six clean deliveries qualify the link for another probe, starting with a smaller change. Both speed blocks and orders use this controller. Each direction learns independently and group reveals use the weakest active member’s profile. Discovery and explicit receipts use BPSK, with a 150-baud fallback. The receiver acquires the baud from each burst and verifies the advertised profile in its protected header. The speed result counts unique application bytes acknowledged per elapsed second, including turnaround and retries.

The acoustic transport tries raw bytes, a shared byte-phrase codebook, standard Zstandard, and Zstandard over the codebook stream when its intermediate stream fits the frame limit. It sends the shortest encoding. Two bits in the protected header identify the encoding, including raw. Each frame decodes independently, so a lost packet never breaks a later packet’s dictionary. The bundled WebAssembly codec works offline. Signal diagnostics shows application bytes, encoded payload bytes, coding, measured baud and modulation. [Zstandard implementation](https://github.com/hpcc-systems/hpcc-js-wasm)

With the four-captain opening from the test suite, the fixed codebook reduces a 4-byte order to 3 bytes, an 11-byte session proposal to 9, and the complete 31-byte reveal packet to 27. A 120-byte repeated payload takes 17 bytes using Zstandard. These are encoded payload sizes before the preamble, protected header and error correction. Each capture in the radio lab shows the actual result for that frame.

The carrier choice draws on published smartphone experiments in the 18.5–20 kHz band. The default targets low audibility for people aged 65 and over. Hearing, speaker distortion, cases and microphone filtering vary, so audibility and range need checking with the actual phones. [Getreuer et al., Ultrasonic Communication Using Consumer Hardware](https://getreuer.info/papers/getreuer2018ultrasonic/index.html)

## Modem and transport

- The default table carrier is 18,500 Hz. With a root-raised-cosine roll-off of 0.5, a 300-baud burst occupies a nominal 450 Hz and a 600-baud burst occupies 900 Hz. Each finite pulse tapers smoothly to zero. Bursts have 60 ms attack and 25 ms release envelopes, with a separate smooth release if the user stops mid-packet.
- Nearby phones uses frequency-division multiple access for orders. The three guests can transmit on separate carriers into the host’s single microphone at once. The shared modem also supports five guest uplinks for other games. Every guest listens only to the host's table carrier. Each phone remains half-duplex. The host listens across the active guest carriers, then broadcasts receipts and reveals. With the default tuning, the first two seats transmit at 19.7 and 17.3 kHz. An uplink with a neighbor 600 Hz away caps its baud at 300. Widely spaced uplinks can probe 600 baud. Modulation still adapts on each path.
- Discovery spreads unassigned callers over the band and retries on the table carrier. After two unconfirmed order attempts on a guest's assigned carrier, the guest tries the table carrier in a time slot measured from a host broadcast. A confirmed fallback can be reused on subsequent rounds. The receipt identifies the received carrier and rate in the same seven bytes. Each retry retains the seat, turn and proposal sequence.
- The PCM peak is limited to 0.48 before the station’s transmit volume, which starts at 65%. The microphone stays on a single unmonitored audio route. Capture requests unprocessed mono audio. Unsupported sample rates produce an error before transmission.
- The receiver recognizes both preambles and estimates frequency offset in short blocks. Each adaptive frame has a protected BPSK header identifying the encoded length, payload profile and compression format. It uses the starter’s matched filter, adaptive equalizer, carrier and timing tracking, interleaving, convolutional coding and frame checks.
- The table check shares one carrier. It uses addressed requests and receipts, listens before sending, gives replies priority, and retries after a randomized delay. Text frames hold up to 120 UTF-8 bytes. The receiving phone’s log shows what arrived.
- The deterministic game contract is in `src/games/contract.ts`. The host and crew session modules replicate a compact, ordered log over an injected `Link`. A short receipt confirms that the host has sealed an order. Crew acknowledge their highest consecutive reveal and can request a replay. Sessions support one shared carrier or several channels.

## Development

Use Node 22 or newer. The service worker runs in a production build served over HTTPS or localhost. For a physical phone, use an HTTPS origin because microphone capture needs a secure context. [MediaDevices.getUserMedia](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia)

```sh
npm ci
npm test
npm run dev
```

For an offline production preview, run `npm run build` and `npm run preview`. In a second terminal, run the browser checks.

```sh
npx playwright-core install chromium webkit
npm run test:browser
```

The modem tests mix two 600-baud orders or five narrower orders into one host microphone stream with different gains, echo and clock drift. The session tests isolate every guest from the others, block individual uplinks and compare a lossy four-captain game with pass-and-play over eight rounds. The browser checks send actual PCM between offline Chromium and WebKit installations, measure overlapping guest orders on the host's audio clock and exercise Chromium's file-backed capture pipeline. Real speaker-to-microphone performance needs a device trial.

The repository’s GitHub Pages workflow builds and deploys changes merged to `main`. [Open the main deployment](https://kennethmitra.github.io/offline-games/)
