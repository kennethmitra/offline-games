import { BITS_PER_SYMBOL, MODE_LABEL, profileBaud, profileLabel } from '../modem/params'
import { CARRIER_OPTIONS, MAX_TEXT_BYTES, SPEED_BLOCK_BYTES, SPEED_BLOCKS, station, type StationState } from '../station'
import { playerNameError } from '../player'
import { savePlayerName } from '../settings'
import { drawConstellation, duration, signalLabels, txLabels, waitBreakdown } from './diagnostics'
import './station.css'

const marks = {
  guide: '<path d="M3 5c3.4-1 6.1-.5 9 1.6C14.9 4.5 17.6 4 21 5v13.7c-3.2-.8-6-.2-9 1.6-3-1.8-5.8-2.4-9-1.6zM12 6.6v13.7"/>',
  flag: '<path d="M5 21V4m.5 1c4.5-3.3 8.5 3.3 14-.5l-1.9 4.1 2 3.8c-5.6 2.9-9.5-3.6-14 .1"/>',
  join: '<path d="M12 4h7.5v16H12M3 12h12m-5-5 5 5-5 5"/>',
  signal: '<circle cx="12" cy="12" r="1.4" fill="currentColor"/><path d="M7.5 7.5a6.4 6.4 0 0 0 0 9m9-9a6.4 6.4 0 0 1 0 9M4 4a11.4 11.4 0 0 0 0 16M20 4a11.4 11.4 0 0 1 0 16"/>',
  crew: '<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2m.5-15a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3.5 4.8V20"/>',
  message: '<path d="M3 4.5h18v12H10l-5.5 4v-4H3zM7 9h10M7 12.5h6"/>',
  log: '<rect x="5" y="3" width="15" height="18" rx="1.5"/><path d="M3 7h4m-4 5h4m-4 5h4m3-10h6m-6 4h6"/>',
  send: '<path d="m3 10 18-7-6.3 18-3.6-7.9L3 10Zm8.1 3.1L21 3"/>',
  tune: '<path d="M3 7h4m5 0h9M3 17h9m5 0h4"/><circle cx="9.5" cy="7" r="2.5"/><circle cx="14.5" cy="17" r="2.5"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  close: '<path d="m5 5 14 14M19 5 5 19"/>',
  test: '<path d="M8 3v5m8-5v5M6 8h12v2a6 6 0 0 1-6 6v3c0 1.5-1 2-2.5 2H6"/>',
} as const

function icon(name: keyof typeof marks): string {
  return `<svg class="station-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${marks[name]}</svg>`
}

const encoded = new TextEncoder()
const timeFormat = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', second: '2-digit' })
const kindLabel = { sent: 'Sent', received: 'Received', system: 'Station', error: 'Error' } as const
const phaseLabel = { off: 'Mic off', starting: 'Opening mic', listening: 'Listening', sending: 'Transmitting' } as const

function setText(element: HTMLElement, value: string): void {
  if (element.textContent !== value) element.textContent = value
}

function textNode(tag: string, className: string, value: string): HTMLElement {
  const element = document.createElement(tag)
  element.className = className
  element.textContent = value
  return element
}

function peerName(s: StationState, id: number | null | undefined): string {
  const peer = s.peers.find(p => p.id === id)
  if (!peer) return 'the other phone'
  const matches = s.peers.filter(p => p.name === peer.name)
  return matches.length > 1 ? `${peer.name} (${matches.indexOf(peer) + 1})` : peer.name
}

function linkReport(s: StationState): string {
  if (s.phase === 'off') return 'Host or join a table to start checking nearby phones.'
  if (s.phase === 'starting') return 'Allow microphone access on this phone.'
  if (s.check === 'waiting') {
    return s.role === 'host' ? 'Listening for crew replies…' : 'Waiting for the host to reply…'
  }
  if (s.check === 'timeout') return 'No reply to this check. Match carriers, move the phones closer and try again.'
  if (s.check === 'confirmed') {
    return `Two-way check confirmed with ${peerName(s, s.peer)}.`
  }
  return s.role === 'host' ? 'Ready for crew. Join this table from the other phones.' : 'Check the link to find the host.'
}

export function mountStation(root: HTMLElement): () => void {
  // All markup here is authored locally. Names, received messages and errors are inserted as text.
  root.innerHTML = `
    <div class="station-shell">
      <header class="station-masthead">
        <div class="station-brand">
          <img src="${new URL('./station-mark.svg', import.meta.url).href}" class="station-mark" width="52" height="52" alt="">
          <h1>Sonar Link</h1>
        </div>
        <nav class="station-tools" aria-label="Table activities">
          <a class="guide-button" href="./">Play Last Light</a>
          <button class="guide-button" data-ui="open-guide" type="button" aria-haspopup="dialog">
            ${icon('guide')}<span>Field guide</span>
          </button>
        </nav>
      </header>

      <div class="station-desk">
        <section class="radio-case" aria-labelledby="radio-title">
          <img src="${new URL('./signal-cutter.jpg', import.meta.url).href}" class="cutter-print" width="1440" height="480" alt="">
          <div class="radio-face">
            <div class="radio-title-line">
              <h2 id="radio-title">Audio check</h2>
              <span class="radio-phase" data-ui="phase" role="status">
                <i class="phase-lamp" aria-hidden="true"></i><span data-ui="phase-text">Mic off</span>
              </span>
            </div>
            <div class="radio-instrument">
              <div class="tuner">
                <label for="station-carrier">Carrier</label>
                <div class="carrier-control">
                  <select id="station-carrier" data-ui="carrier" aria-describedby="carrier-hint"></select>
                  ${icon('chevron')}
                </div>
              </div>
              <div class="level-dial">
                <span id="station-level-label">Mic input</span>
                <div class="level-meter" data-ui="meter" role="meter" aria-labelledby="station-level-label" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
                  <div class="level-bars" data-ui="bars" aria-hidden="true"></div>
                </div>
              </div>
            </div>
            <p id="carrier-hint" class="carrier-hint">Match the carrier on every phone. Last Light remembers this phone’s carrier and transmit volume.</p>
            <p class="radio-form-error muted-warning" data-ui="muted" hidden>Transmit volume is muted. Raise it in Radio settings to send sound.</p>

            <div data-ui="setup">
              <label class="radio-label" for="station-name">Name</label>
              <input class="player-name-input" id="station-name" data-ui="name" type="text" autocomplete="nickname" spellcheck="false" placeholder="Use an automatic name" aria-describedby="station-name-error">
              <p id="station-name-error" data-ui="name-error" class="radio-form-error" hidden></p>
              <p class="radio-instruction">One person hosts. Everyone else joins. Allow microphone access when prompted.</p>
              <div class="radio-actions">
                <button data-ui="host" type="button" class="key key-amber">${icon('flag')}<span>Host a table</span></button>
                <button data-ui="join" type="button" class="key key-paper">${icon('join')}<span>Join a table</span></button>
              </div>
            </div>
            <div data-ui="active" hidden>
              <p class="operator-line" data-ui="operator"></p>
              <div class="radio-actions">
                <button data-ui="check" type="button" class="key key-amber">${icon('signal')}<span data-ui="check-label">Check link</span></button>
                <button data-ui="stop" type="button" class="key key-outline">Stop microphone</button>
              </div>
            </div>
            <p class="radio-alert" data-ui="error" role="alert" hidden></p>
            <details class="radio-settings">
              <summary>${icon('tune')}<span>Radio settings</span>${icon('chevron')}</summary>
              <div class="settings-body">
                <label class="range-label" for="station-volume">Transmit volume <output data-ui="volume-value" for="station-volume"></output></label>
                <input data-ui="volume" id="station-volume" type="range" min="0" max="100" step="1" aria-describedby="station-volume-hint">
                <p id="station-volume-hint" data-ui="volume-hint" class="setting-note"></p>
                <dl class="station-specs">
                  <div><dt>Sample rate</dt><dd data-ui="sample-rate"></dd></div>
                  <div><dt>Symbol rate</dt><dd data-ui="baud"></dd></div>
                  <div><dt>Sent</dt><dd data-ui="sent"></dd></div>
                  <div><dt>Received</dt><dd data-ui="received"></dd></div>
                  <div><dt>Failed</dt><dd data-ui="failed"></dd></div>
                </dl>
              </div>
            </details>
          </div>
        </section>

        <div class="station-sheet">
          <section class="sheet-section roster-section" aria-labelledby="station-roster-title">
            <div class="sheet-heading">
              ${icon('crew')}<h2 id="station-roster-title">Table roster</h2>
              <span class="confirmed-count" data-ui="roster-count">0 confirmed</span>
            </div>
            <p class="link-report" data-ui="report" role="status"></p>
            <ul class="crew-list" data-ui="roster" aria-label="Phones confirmed this session" hidden></ul>
          </section>
          <section class="sheet-section" aria-labelledby="station-message-title">
            <div class="sheet-heading">${icon('message')}<h2 id="station-message-title">Test message</h2></div>
            <form data-ui="message-form">
              <label class="visually-hidden" for="station-message">Test message</label>
              <div class="message-line">
                <input id="station-message" data-ui="draft" type="text" autocomplete="off" placeholder="Write a short message…" aria-describedby="station-message-hint station-message-error">
                <button type="submit" data-ui="send" class="send-key">${icon('send')}<span>Send</span></button>
              </div>
              <div class="message-help">
                <p id="station-message-hint" data-ui="message-hint"></p>
                <span data-ui="byte-count"></span>
              </div>
              <p id="station-message-error" data-ui="message-error" class="sheet-error" hidden></p>
            </form>
            <div class="tx-timing" data-ui="tx-timing" hidden>
              <strong data-ui="tx-stage" role="status"></strong>
              <p data-ui="tx-times"></p>
              <small data-ui="tx-breakdown"></small>
              <p data-ui="text-delivery" role="status"></p>
            </div>
          </section>
          <section class="sheet-section diagnostics-section" aria-labelledby="station-diagnostics-title">
            <div class="sheet-heading">${icon('signal')}<h2 id="station-diagnostics-title">Signal diagnostics</h2></div>
            <p class="frame-report" data-ui="frame-report"><strong>Last frame</strong> <span data-ui="frame-summary">Waiting for a microphone frame or a silent self-test.</span></p>
            <div class="scope-layout">
              <figure class="iq-scope">
                <figcaption data-ui="scope-caption">PSK constellation</figcaption>
                <canvas data-ui="constellation" width="400" height="400" role="img" aria-label="I and Q symbol plot awaiting a frame"></canvas>
              </figure>
              <dl class="frame-stats">
                <div><dt>Estimated SNR</dt><dd data-ui="frame-snr">—</dd></div>
                <div><dt>Preamble correlation</dt><dd data-ui="frame-corr">—</dd></div>
                <div><dt>Carrier offset</dt><dd data-ui="frame-offset">—</dd></div>
                <div><dt>Timing drift</dt><dd data-ui="frame-drift">—</dd></div>
              </dl>
            </div>
            <p class="scope-legend">Dots show measured symbols. Crosses mark the ideal positions. Both axes span ±1.5.</p>
            <p class="channel-readout"><strong>Receiver now</strong> <span data-ui="rx-channel">Mic off</span></p>
            <p class="control-readout" data-ui="control-timing" hidden><strong>Link check</strong> <span data-ui="control-stage"></span></p>
          </section>
          <section class="sheet-section speed-section" aria-labelledby="station-speed-title">
            <div class="sheet-heading">${icon('send')}<h2 id="station-speed-title">Link speed test</h2></div>
            <p class="speed-explainer">Send ${SPEED_BLOCKS} × ${SPEED_BLOCK_BYTES} bytes. Each receipt tunes the next send.</p>
            <label for="station-speed-peer">Receiving phone</label>
            <div class="speed-actions">
              <select id="station-speed-peer" data-ui="speed-peer"></select>
              <button type="button" data-ui="speed-start" class="test-key">Run speed test</button>
            </div>
            <p class="speed-limit" data-ui="speed-limit"></p>
            <div class="speed-output" data-ui="speed-output" role="status" hidden>
              <strong data-ui="speed-rate"></strong>
              <p data-ui="speed-detail"></p>
            </div>
          </section>
          <section class="sheet-section log-section" aria-labelledby="station-log-title">
            <div class="sheet-heading">
              ${icon('log')}<h2 id="station-log-title">Radio log</h2>
              <button type="button" data-ui="clear" class="clear-log" aria-label="Clear radio log">Clear</button>
            </div>
            <div class="empty-log" data-ui="empty-log"><p>Link checks and messages will appear here.</p></div>
            <ol class="radio-log" data-ui="entries" aria-label="Radio log, newest first" tabindex="0" hidden></ol>
            <p class="visually-hidden" data-ui="announcement" role="status"></p>
          </section>
          <section class="sheet-section self-test-section" aria-labelledby="station-test-title">
            <div class="sheet-heading">${icon('test')}<h2 id="station-test-title">Local self-test</h2></div>
            <p>Check this phone’s modem without using the speaker or microphone.</p>
            <button type="button" data-ui="test" class="test-key">Run silent self-test</button>
            <p data-ui="test-result" class="test-result" role="status" hidden></p>
          </section>
        </div>
      </div>
    </div>

    <dialog class="station-guide" data-ui="guide" aria-labelledby="station-guide-title">
      <div class="guide-heading">
        <h2 id="station-guide-title">Field guide</h2>
        <button data-ui="close-guide" type="button" aria-label="Close field guide" class="close-guide" autofocus>${icon('close')}</button>
      </div>
      <div class="guide-content">
        <h3>Get a table talking</h3>
        <ol>
          <li>Place the phones near each other with their speakers and microphones uncovered. Disconnect headphones and Bluetooth speakers.</li>
          <li>Set each phone to the same carrier. Choose <strong>Host a table</strong> on one phone and <strong>Join a table</strong> on the others. Allow microphone access and keep Sonar Link open.</li>
          <li>Watch the roster for a two-way check. The host lists confirmed crew, and each crew phone lists its host. Take turns sending short test messages.</li>
        </ol>
        <h3>If a phone gets no reply</h3>
        <p>Move the phones closer, check that media volume is on and try another link check. If needed, select a lower carrier on every phone. Some people can hear these tones. Keep the speakers on the table and adjust the volume gradually.</p>
        <p>The input meter responds to room sound. A name in the roster confirms a two-way exchange, even when you can’t hear the tones. Check again after a phone moves. A sent message is logged when this phone finishes playing it. Check the receiving phone’s log for delivery.</p>
        <h3>Install before leaving Wi-Fi</h3>
        <p data-ui="offline-status" class="offline-status" role="status"></p>
        <p>Open Sonar Link online on every phone.</p>
        <dl class="install-steps">
          <div><dt>iPhone · Safari</dt><dd>Open <strong>Share</strong> from the toolbar or page menu. Tap <strong>Add to Home Screen</strong>. Turn on <strong>Open as Web App</strong> if offered, then tap <strong>Add</strong>.</dd></div>
          <div><dt>Android · Chrome</dt><dd>Open the <strong>More</strong> menu. Choose <strong>Install app</strong> or <strong>Install and create shortcut</strong>, then <strong>Install</strong>. Older versions may show <strong>Add to Home screen</strong>.</dd></div>
        </dl>
        <p>Open the installed app once while online. Then switch to airplane mode, turn Wi-Fi off and reopen it from the home screen on each phone.</p>
        <details class="type-credits"><summary>Typeface licenses</summary><a data-ui="barlow-license" download="Barlow-Condensed-license.txt">Barlow Condensed</a> · <a data-ui="fugaz-license" download="Fugaz-One-license.txt">Fugaz One</a></details>
      </div>
    </dialog>`

  const ui = <T extends HTMLElement = HTMLElement>(name: string): T => root.querySelector<T>(`[data-ui="${name}"]`)!
  ui<HTMLAnchorElement>('barlow-license').href = new URL('./barlow-condensed-license.txt', import.meta.url).href
  ui<HTMLAnchorElement>('fugaz-license').href = new URL('./fugaz-one-license.txt', import.meta.url).href

  let serviceWorker: ServiceWorkerContainer | undefined
  try { serviceWorker = navigator.serviceWorker } catch { /* This address may not allow service workers. */ }
  function updateOfflineStatus(): void {
    const status = ui('offline-status')
    if (!serviceWorker) setText(status, 'Offline installation is unavailable in this browser or at this address.')
    else if (serviceWorker.controller) setText(status, 'Offline copy ready on this phone.')
    else setText(status, 'Offline copy unconfirmed. Open the app online, then reload to check.')
    status.dataset.ready = String(Boolean(serviceWorker?.controller))
  }
  serviceWorker?.addEventListener('controllerchange', updateOfflineStatus)
  updateOfflineStatus()

  const carrier = ui<HTMLSelectElement>('carrier')
  for (const hz of CARRIER_OPTIONS) carrier.add(new Option(`${(hz / 1000).toFixed(1)} kHz`, String(hz)))
  const bars = ui('bars')
  for (let i = 0; i < 12; i++) bars.append(document.createElement('i'))
  const meter = ui('meter')
  const name = ui<HTMLInputElement>('name')
  const draft = ui<HTMLInputElement>('draft')
  const send = ui<HTMLButtonElement>('send')
  const check = ui<HTMLButtonElement>('check')
  const stop = ui<HTMLButtonElement>('stop')
  const host = ui<HTMLButtonElement>('host')
  const join = ui<HTMLButtonElement>('join')
  const volume = ui<HTMLInputElement>('volume')
  const report = ui('report')
  const roster = ui<HTMLUListElement>('roster')
  const entries = ui<HTMLOListElement>('entries')
  const clear = ui<HTMLButtonElement>('clear')
  const guide = ui<HTMLDialogElement>('guide')
  const canvas = ui<HTMLCanvasElement>('constellation')
  const channel = ui('rx-channel')
  const txStage = ui('tx-stage')
  const txTiming = ui('tx-timing')
  const txTimes = ui('tx-times')
  const txBreakdown = ui('tx-breakdown')
  const controlTiming = ui('control-timing')
  const controlStage = ui('control-stage')
  const speedPeer = ui<HTMLSelectElement>('speed-peer')
  const speedStart = ui<HTMLButtonElement>('speed-start')
  const speedOutput = ui('speed-output')
  let state: StationState
  let drawnFrame: StationState['frame'] | undefined
  let transmittingDraft = false
  let meterTimer: number | undefined
  let litBars = -1
  let oldPeers = ''
  let previousLogId: number | undefined
  let previousLogSize = -1

  function updateFrame(frame: StationState['frame']): void {
    if (frame === drawnFrame) return
    drawnFrame = frame
    const result = frame?.result
    drawConstellation(canvas, result)
    const format = result ? MODE_LABEL[result.mode] : 'PSK'
    setText(ui('scope-caption'), `${format} constellation`)
    canvas.dataset.mode = result?.mode ?? ''
    const status = result?.ok ? 'CRC passed' : result?.error === 'header' ? 'Header failed' : result?.error === 'coding' ? 'Compressed data invalid' : 'CRC failed'
    const symbols = result ? result.constellation.length / 2 : 0
    const bytes = result?.payloadLen === undefined ? '' : ` · ${result.payloadLen} B payload / ${result.wireBytes ?? result.payloadLen} B encoded · ${result.coding}`
    const source = frame?.source === 'microphone' ? 'Microphone' : 'Silent self-test'
    const report = ui('frame-report')
    report.dataset.source = frame?.source ?? ''
    report.dataset.outcome = result ? (result.ok ? 'passed' : 'failed') : ''
    setText(ui('frame-summary'), frame ? `${source} · ${status}${bytes} · ${result?.baud} baud · ${symbols} symbols · ${(frame.carrierHz / 1000).toFixed(1)} kHz · ${timeFormat.format(frame.time)}`
      : 'Waiting for a microphone frame or a silent self-test.')
    canvas.setAttribute('aria-label', frame ? `${source} ${format} constellation, ${symbols} equalized symbols, ${status}` : 'I and Q symbol plot awaiting a frame')
    setText(ui('frame-snr'), result ? `${result.snrDb.toFixed(1)} dB` : '—')
    setText(ui('frame-corr'), result ? result.corr.toFixed(2) : '—')
    setText(ui('frame-offset'), result ? `${result.freqOffsetHz.toFixed(1)} Hz` : '—')
    setText(ui('frame-drift'), result ? `${Math.round(result.timingDriftPpm)} ppm` : '—')
  }

  function updateTiming(): void {
    const control = state.controlTiming
    controlTiming.hidden = !control
    if (control) {
      const retry = control.attempt > 1 ? ` · Try ${control.attempt}` : ''
      const latency = control.startedAt === null ? '' : ` · ${duration(control.startedAt - control.requestedAt)} to playback`
      setText(controlStage, `${signalLabels[control.signal]}${retry} · ${txLabels[control.stage]}${latency}`)
    }
    const tx = state.messageTiming
    txTiming.hidden = !tx
    if (!tx) return
    txStage.dataset.stage = tx.stage
    setText(txStage, txLabels[tx.stage])
    const stopped = tx.stage === 'failed' || tx.stage === 'cancelled'
    const waitingUntil = stopped ? tx.stageSince : performance.now()
    const wait = duration((tx.startedAt ?? waitingUntil) - tx.requestedAt)
    const times = tx.startedAt === null ? `Wait ${wait} · Estimated airtime ${duration(tx.airtimeMs)}`
      : `${wait} to playback · ${duration(tx.airtimeMs)} airtime`
    setText(txTimes, times)
    setText(txBreakdown, tx.startedAt !== null || stopped ? waitBreakdown(tx) : '')
    const delivery = state.delivery
    const peer = peerName(state, delivery?.peer)
    const receipt = !delivery ? 'Compatibility mode' : delivery.stage === 'confirmed' ? `Confirmed by ${peer}`
      : delivery.stage === 'waiting' ? `Awaiting ${peer}’s receipt` : delivery.stage === 'unconfirmed' ? 'Delivery unknown'
      : delivery.stage === 'failed' ? 'Transmission stopped' : `Sending to ${peer}`
    setText(ui('text-delivery'), `${profileLabel(tx.mode)} · ${receipt}${delivery && delivery.attempt > 1 ? ` · Try ${delivery.attempt}` : ''}`)
    ui('text-delivery').dataset.stage = delivery?.stage ?? 'legacy'

  }

  function updateMeter(): void {
    const listening = state.phase === 'listening' && !document.hidden
    const rx = listening ? station.receiver() : null
    if (rx) {
      const mode = rx.state === 'search' ? (rx.busy ? 'Channel busy' : 'Searching') : `Reading ${rx.state}`
      const level = rx.aboveFloorDb === null ? 'Below measurement floor' : `${rx.aboveFloorDb.toFixed(1)} dB vs. noise floor`
      setText(channel, `${mode} · ${level} · Peak correlation ${rx.peak.toFixed(2)}`)
    } else {
      setText(channel, state.phase === 'sending' ? 'Paused during transmission' : phaseLabel[state.phase])
    }
    updateTiming()
    const amplitude = listening ? station.level() : 0
    // A logarithmic display leaves room to see quiet input. It measures microphone level, including ambient sound.
    const normalized = amplitude > 0 ? Math.min(1, Math.max(0, (20 * Math.log10(amplitude) + 60) / 60)) : 0
    const count = Math.round(normalized * bars.childElementCount)
    if (litBars === count) return
    litBars = count
    Array.from(bars.children).forEach((bar, i) => bar.classList.toggle('lit', i < count))
    meter.setAttribute('aria-valuenow', String(Math.round(normalized * 100)))
  }

  function syncMeter(): void {
    if (state.phase === 'listening' && !document.hidden) {
      if (meterTimer === undefined) meterTimer = window.setInterval(updateMeter, 120)
    } else {
      window.clearInterval(meterTimer)
      meterTimer = undefined
    }
    updateMeter()
  }

  function validateName(): boolean {
    const message = playerNameError(name.value)
    const valid = !message
    name.setAttribute('aria-invalid', String(!valid))
    const error = ui('name-error')
    error.hidden = valid
    setText(error, message)
    return valid
  }

  function updateDraft(): void {
    const bytes = encoded.encode(draft.value.trim()).length
    const remaining = MAX_TEXT_BYTES - bytes
    const valid = remaining >= 0
    const error = ui('message-error')
    error.hidden = valid
    draft.setAttribute('aria-invalid', String(!valid))
    setText(error, valid ? '' : `Shorten the message by ${-remaining} ${remaining === -1 ? 'byte' : 'bytes'}.`)
    setText(ui('byte-count'), `${bytes}/${MAX_TEXT_BYTES} bytes`)
    send.disabled = state.phase !== 'listening' || state.peers.length === 0 || state.volume === 0 || transmittingDraft || !valid || bytes === 0
      || speedRunning(state)
  }

  function speedRunning(s: StationState): boolean {
    return !!s.speed && s.speed.endedAt === null
  }

  function updateSpeed(s: StationState): void {
    const run = s.speed
    const active = speedRunning(s)
    speedStart.disabled = s.phase !== 'listening' || !s.peers.length || s.volume === 0 || active || transmittingDraft || s.check === 'waiting'
    speedPeer.disabled = !s.peers.length || active
    const selected = s.peers.find(p => p.id === Number(speedPeer.value))
    const mode = active && run ? run.mode : selected?.mode
    setText(ui('speed-limit'), mode
      ? `${mode === 'legacy' ? 'Compatibility' : 'Auto'} · ${profileLabel(mode)} ${active ? 'in test' : 'next'} · ${profileBaud(mode) * BITS_PER_SYMBOL[mode]} raw bit/s`
      : 'Automatic · 150–600 baud · 150–1,800 raw bit/s')
    ui('speed-limit').dataset.mode = mode ?? ''
    speedOutput.hidden = !run
    speedOutput.dataset.stage = run?.stage ?? ''
    if (!run) return
    const peer = peerName(s, run.peer)
    let headline: string
    let detail: string
    if (run.stage === 'complete' || run.stage === 'partial') {
      const bytes = run.confirmed! * SPEED_BLOCK_BYTES
      const elapsed = run.endedAt! - run.startedAt
      const bytesPerSecond = bytes * 1000 / Math.max(1, elapsed)
      headline = `${run.stage === 'partial' ? '≥ ' : ''}${Math.round(bytesPerSecond * 8)} bit/s · ${bytesPerSecond.toFixed(1)} B/s`
      detail = `${peer} confirmed ${run.confirmed}/${SPEED_BLOCKS} blocks (${bytes} B) in ${duration(elapsed)}, including receipts. Profiles ${run.transmissions.map(tx => profileLabel(tx.mode)).join(' → ')}.`
      if (run.stage === 'partial') detail += ' The final receipt was missed. Other blocks may have arrived.'
    } else if (run.stage === 'sending') {
      headline = 'Sending test blocks'
      detail = `${run.sent}/${SPEED_BLOCKS} sent to ${peer}.`
    } else if (run.stage === 'block-ack') {
      headline = 'Waiting for block receipt'
      detail = `${profileLabel(run.mode)} · Block ${run.sent}/${SPEED_BLOCKS} · Try ${run.attempt}`
    } else if (run.stage === 'report') {
      headline = 'Waiting for receipt'
      detail = `Request ${run.attempt} of 2 · ${peer}`
    } else {
      headline = run.stage === 'unconfirmed' ? 'Delivery unknown' : 'Test stopped'
      detail = run.stage === 'unconfirmed' ? `No receipt from ${peer}. Check that both phones have the update and retry.` : `${run.sent}/${SPEED_BLOCKS} blocks sent.`
    }
    setText(ui('speed-rate'), headline)
    setText(ui('speed-detail'), detail)
  }

  function updateRoster(s: StationState): void {
    setText(report, linkReport(s))
    report.dataset.check = s.check
    const key = JSON.stringify([s.role, s.peers])
    if (key === oldPeers) return
    oldPeers = key
    const selected = speedPeer.value
    speedPeer.replaceChildren(...(s.peers.length
      ? s.peers.map(peer => new Option(peerName(s, peer.id), String(peer.id)))
      : [new Option('Confirm a phone first', '')]))
    if (s.peers.some(peer => peer.id === Number(selected))) speedPeer.value = selected
    const count = ui('roster-count')
    count.dataset.confirmed = String(s.peers.length > 0)
    setText(count, `${s.peers.length} confirmed`)
    roster.replaceChildren(...s.peers.map((peer) => {
      const row = document.createElement('li')
      const label = textNode('span', 'peer-name', peerName(s, peer.id))
      label.dir = 'auto'
      row.append(label, textNode('span', 'peer-kind', s.role === 'crew' ? 'Host' : 'Crew'))
      return row
    }))
    roster.hidden = s.peers.length === 0
  }

  function updateLog(s: StationState): void {
    const head = s.entries[0]
    if (previousLogId === head?.id && previousLogSize === s.entries.length) return
    const hadLog = previousLogSize >= 0
    previousLogId = head?.id
    previousLogSize = s.entries.length
    clear.disabled = !head
    entries.hidden = !head
    ui('empty-log').hidden = Boolean(head)
    entries.replaceChildren(...s.entries.map((entry) => {
      const row = document.createElement('li')
      const time = document.createElement('time')
      const date = new Date(entry.time)
      if (Number.isFinite(date.getTime())) {
        time.dateTime = date.toISOString()
        time.textContent = timeFormat.format(date)
      }
      const kind = textNode('span', 'log-kind', kindLabel[entry.kind])
      const body = textNode('p', 'log-text', entry.text)
      body.dir = 'auto'
      row.dataset.kind = entry.kind
      row.append(kind, time, body)
      return row
    }))
    if (head?.kind === 'received' && hadLog) setText(ui('announcement'), `Received. ${head.text}`)
  }

  function showError(message: string | null): void {
    const alert = ui('error')
    alert.hidden = !message
    setText(alert, message || '')
  }

  function render(s: StationState): void {
    if (!state || (s.phase === 'off' && s.name !== state.name && document.activeElement !== name)) name.value = s.name
    state = s
    const active = s.phase === 'listening' || s.phase === 'sending'
    const busy = s.phase === 'starting' || s.phase === 'sending'
    ui('setup').hidden = s.phase !== 'off'
    ui('active').hidden = s.phase === 'off'
    ui('phase').dataset.phase = s.phase
    setText(ui('phase-text'), phaseLabel[s.phase])
    const operator = s.role === 'host' ? `Hosting as ${s.name}` : `Joined as ${s.name}`
    setText(ui('operator'), s.phase === 'starting' ? 'Waiting for microphone permission…' : operator)
    host.disabled = join.disabled = name.disabled = s.phase === 'starting'
    check.hidden = s.phase === 'starting'
    check.disabled = s.phase !== 'listening' || s.check === 'waiting' || s.volume === 0 || speedRunning(s)
    setText(stop, s.phase === 'starting' ? 'Cancel request' : 'Stop microphone')
    setText(ui('check-label'), s.check === 'waiting' ? 'Awaiting reply…' : s.role === 'host' ? 'Check crew links' : 'Check host link')
    carrier.value = String(s.carrierHz)
    carrier.disabled = busy || s.check === 'waiting'
    volume.value = String(Math.round(s.volume * 100))
    volume.disabled = busy
    setText(ui('volume-value'), `${volume.value}%`)
    ui('muted').hidden = s.volume !== 0
    setText(ui('volume-hint'), s.volume === 0 ? 'Transmitter muted. Raise the volume to send sound.' : 'Adjust gradually with the phones on the table.')
    const messageHint = !active ? 'Host or join a table to send.' : s.peers.length === 0 ? 'Confirm a phone before sending.' : 'The delivery receipt identifies the phone that heard your message.'
    setText(ui('message-hint'), messageHint)
    setText(ui('sample-rate'), s.sampleRate ? `${s.sampleRate / 1000} kHz` : 'Mic off')
    setText(ui('baud'), s.frame ? s.frame.result.baud + ' baud received' : 'Auto · 150 / 300 / 600 baud')
    setText(ui('sent'), String(s.sent))
    setText(ui('received'), String(s.received))
    setText(ui('failed'), String(s.failed))
    showError(s.error)
    updateDraft()
    updateRoster(s)
    updateSpeed(s)
    updateLog(s)
    updateFrame(s.frame)
    syncMeter()
  }

  const unsubscribe = station.subscribe(render)
  const refreshPreferences = () => station.refreshPreferences()
  window.addEventListener('storage', refreshPreferences)
  document.addEventListener('visibilitychange', syncMeter)
  name.addEventListener('input', () => {
    if (validateName()) savePlayerName(name.value)
  })
  draft.addEventListener('input', updateDraft)
  carrier.addEventListener('change', () => station.configure({ carrierHz: Number(carrier.value) }))
  volume.addEventListener('input', () => station.configure({ volume: Number(volume.value) / 100 }))

  async function start(role: 'host' | 'crew'): Promise<void> {
    if (!validateName()) {
      name.focus()
      return
    }
    if (await station.start(role, name.value.trim())) {
      const target = check.disabled ? stop : check
      target.focus({ preventScroll: true })
    }
  }
  host.onclick = () => { void start('host') }
  join.onclick = () => { void start('crew') }
  check.onclick = () => { void station.checkLink() }
  speedPeer.onchange = () => updateSpeed(state)
  speedStart.onclick = () => { if (speedPeer.value) void station.testSpeed(Number(speedPeer.value)) }
  stop.onclick = async () => {
    await station.stop()
    host.focus({ preventScroll: true })
  }
  clear.onclick = () => station.clearLog()
  ui<HTMLButtonElement>('test').onclick = () => {
    const result = ui('test-result')
    const passed = station.selfTest()
    result.hidden = false
    result.dataset.passed = String(passed)
    setText(result, passed ? 'Passed. This phone decoded its own test signal.' : 'Failed. This phone could not decode its own test signal.')
  }
  ui<HTMLFormElement>('message-form').onsubmit = async (event) => {
    event.preventDefault()
    if (send.disabled) return
    const submitted = draft.value
    transmittingDraft = true
    updateDraft()
    try {
      if (await station.sendText(submitted.trim()) && draft.value === submitted) {
        draft.value = ''
      }
    } finally {
      transmittingDraft = false
      updateDraft()
      updateSpeed(state)
    }
  }
  const openGuide = ui<HTMLButtonElement>('open-guide')
  openGuide.onclick = () => guide.showModal()
  ui<HTMLButtonElement>('close-guide').onclick = () => guide.close()
  guide.addEventListener('close', () => openGuide.focus({ preventScroll: true }))

  return () => {
    unsubscribe()
    window.removeEventListener('storage', refreshPreferences)
    window.clearInterval(meterTimer)
    document.removeEventListener('visibilitychange', syncMeter)
    serviceWorker?.removeEventListener('controllerchange', updateOfflineStatus)
    if (guide.open) guide.close()
    root.replaceChildren()
  }
}
