/** Run against the production preview. Bridge real speaker PCM to a virtual microphone in the other browser. */
import assert from 'node:assert/strict';
import { connectAudio, type Burst } from './virtual-phones';
import { chromium, webkit, type Page } from 'playwright-core';
import { modulate } from '../src/modem/modulator';
import { DEFAULT_PARAMS } from '../src/modem/params';

// A clean preamble and header followed by a splice between two different valid codewords.
// The receiver should display the measured symbols even though the payload CRC fails.
function damagedBurst(): Burst {
  const rate = 48000;
  const first = modulate(new Uint8Array(24).fill(0x33), rate, DEFAULT_PARAMS);
  const second = modulate(new Uint8Array(24).fill(0x88), rate, DEFAULT_PARAMS);
  const split = Math.floor(first.length * 0.65);
  first.set(second.subarray(split), split);
  const samples = new Float32Array(rate / 2 + first.length);
  samples.set(first, rate / 2); // Let the sending phone release its echo blanking.
  return { rate, pcm: Buffer.from(samples.buffer).toString('base64') };
}

async function cacheAndReopen(page: Page, url: string, carrier: string) {
  await page.goto(url);
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
  await page.getByLabel('Carrier', { exact: true }).selectOption(carrier);
  await page.context().setOffline(true);
  await page.reload();
  await page.getByRole('button', { name: 'Host a table' }).waitFor();
  await page.waitForFunction(() => Array.from(document.images).every(image => image.complete && image.naturalWidth > 0));
  assert.equal(await page.getByLabel('Carrier', { exact: true }).inputValue(), carrier);
  await page.getByRole('button', { name: 'Field guide' }).click();
  await page.getByText('Install before leaving Wi-Fi', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Close field guide' }).click();
}

const entry = new URL(process.argv[2] ?? 'http://localhost:4173/');
entry.searchParams.set('radio', '1');
const url = entry.href;
const chrome = await chromium.launch();
const safari = await webkit.launch();
let inspected: Page[] = [];
try {
  const host = await chrome.newPage({ viewport: { width: 390, height: 844 } });
  const crew = await safari.newPage({ viewport: { width: 393, height: 852 } });
  inspected = [host, crew];
  const errors: string[] = [];
  for (const page of [host, crew]) page.on('pageerror', err => errors.push(err.message));
  await Promise.all([cacheAndReopen(host, url, '18500'), cacheAndReopen(crew, url, '18500')]);
  await Promise.all([connectAudio(host, [crew]), connectAudio(crew, [host])]);
  const plot = host.locator('[data-ui="constellation"]');
  const emptyPlot = await plot.evaluate((c: HTMLCanvasElement) => c.toDataURL());
  await host.getByRole('button', { name: 'Run silent self-test' }).click();
  await host.locator('[data-ui="test-result"][data-passed="true"]').waitFor();
  await host.locator('[data-ui="frame-report"][data-source="self-test"][data-outcome="passed"]').waitFor();
  assert.notEqual(await plot.evaluate((c: HTMLCanvasElement) => c.toDataURL()), emptyPlot);
  assert.equal(await host.locator('[data-ui="roster-count"]').textContent(), '0 confirmed');
  await host.getByLabel('Name').fill('Bridge');
  await host.getByRole('button', { name: 'Host a table' }).click();
  await host.getByText('Hosting as Bridge', { exact: true }).waitFor();
  await crew.getByLabel('Name').fill('Wren');
  await crew.getByRole('button', { name: 'Join a table' }).click();
  await Promise.all([
    host.locator('[data-ui="roster"]').getByText('Wren', { exact: true }).waitFor({ timeout: 90000 }),
    crew.locator('[data-ui="roster"]').getByText('Bridge', { exact: true }).waitFor({ timeout: 90000 }),
  ]);
  for (const page of [host, crew]) {
    await page.locator('[data-ui="frame-report"][data-source="microphone"][data-outcome="passed"]').waitFor();
    assert.match(await page.locator('[data-ui="frame-snr"]').innerText(), /[\d.]+ dB/);
  }
  for (const [sender, receiver, message] of [[host, crew, 'Crew aboard!'], [crew, host, 'All clear 🚢']] as const) {
    await sender.getByRole('textbox', { name: 'Test message' }).fill(message);
    await sender.getByRole('button', { name: 'Send', exact: true }).click();
    await receiver.locator('[data-ui="entries"] [data-kind="received"]').filter({ hasText: message }).first().waitFor();
    await sender.locator('[data-ui="tx-stage"][data-stage="sent"]').waitFor();
    await sender.locator('[data-ui="text-delivery"][data-stage="confirmed"]').waitFor({ timeout: 30000 });
    assert.match(await sender.locator('[data-ui="tx-times"]').innerText(), /to playback · .+ airtime/);
  }
  const compressionChecks: [string, RegExp][] = [
    ['Lighthouse captain Station titanium '.repeat(3).trim(), /codebook.*baud/],
    ['All clear! '.repeat(10).trim(), /zstd.*baud/],
  ];
  for (const [message, coding] of compressionChecks) {
    await host.getByRole('textbox', { name: 'Test message' }).fill(message);
    await host.getByRole('button', { name: 'Send', exact: true }).click();
    await crew.locator('[data-ui="entries"] [data-kind="received"]').filter({ hasText: message }).first().waitFor();
    await crew.locator('[data-ui="frame-summary"]').filter({ hasText: coding }).waitFor();
    await host.locator('[data-ui="text-delivery"][data-stage="confirmed"]').waitFor();
  }
  for (const [sender, peer] of [[host, 'Wren'], [crew, 'Bridge']] as const) {
    await sender.getByLabel('Receiving phone').selectOption({ label: peer });
    await sender.getByRole('button', { name: 'Run speed test' }).click();
    await sender.locator('[data-ui="speed-output"][data-stage="complete"]').waitFor({ timeout: 90000 });
    const detail = await sender.locator('[data-ui="speed-detail"]').innerText();
    assert.match(detail, new RegExp(`${peer} confirmed [1-3]/3 blocks`));
    assert.match(detail, /(?:150|300|600) baud/);
    const rate = await sender.locator('[data-ui="speed-rate"]').innerText();
    assert.match(rate, /^\d+ bit\/s · [\d.]+ B\/s$/);
    console.log(`${sender.context().browser()?.browserType().name()} → ${peer}: ${rate}. ${detail}`);
  }
  await crew.evaluate(burst => window.playIntoMic(burst), damagedBurst());
  await crew.locator('[data-ui="frame-report"][data-source="microphone"][data-outcome="failed"]').filter({ hasText: 'CRC failed' }).waitFor();
  assert.match(await crew.locator('[data-ui="constellation"]').getAttribute('aria-label') ?? '', /236 equalized symbols/);
  await crew.getByLabel('Carrier', { exact: true }).selectOption('17500');
  await crew.locator('[data-ui="frame-report"][data-source=""]').waitFor();
  assert.equal(await crew.locator('[data-ui="tx-timing"]').isVisible(), false);
  await host.getByRole('button', { name: 'Stop microphone' }).click();
  await host.getByRole('button', { name: 'Host a table' }).waitFor();
  assert.deepEqual(errors, []);
  console.log('Chromium ↔ WebKit: offline reopen, loopback and microphone constellations, two-way text with send timing, failed CRC diagnostics and retune.');
} catch (error) {
  for (const page of inspected) {
    const state = await page.locator('[data-ui="phase"], [data-ui="report"], [data-ui="error"], [data-ui="sent"], [data-ui="received"], [data-ui="entries"], [data-ui="frame-report"], [data-ui="rx-channel"], [data-ui="tx-times"], [data-ui="control-stage"], [data-ui="speed-output"]').allTextContents();
    console.error(page.context().browser()?.browserType().name(), state.join(' ').replace(/\s+/g, ' ').trim());
  }
  throw error;
} finally {
  await Promise.all([chrome.close(), safari.close()]);
}
