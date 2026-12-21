/** Chromium's actual media capture pipeline decodes the WAV written by make-test-wav.ts. */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';

const entry = new URL(process.argv[2] ?? 'http://localhost:4173/');
entry.searchParams.set('radio', '1');
const url = entry.href;
const wav = resolve(process.argv[3] ?? '/tmp/modem-test.wav');
const browser = await chromium.launch({ args: [
  '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream',
  `--use-file-for-fake-audio-capture=${wav}`, '--mute-audio',
] });
try {
  const page = await browser.newPage();
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => localStorage.setItem('player.id', String(0xabcd)));
  await page.goto(url);
  await page.getByRole('button', { name: 'Host a table' }).click();
  await page.locator('[data-ui="roster"]').getByText('WAV Mate', { exact: true }).waitFor({ timeout: 40000 });
  await page.locator('[data-ui="entries"] [data-kind="received"]').filter({ hasText: 'Hello from the microphone' }).waitFor();
  for (const [message, baud] of [['Adaptive capture at 8-PSK', 600], ['Robust capture at BPSK', 150]] as const) {
    await page.locator('[data-ui="entries"] [data-kind="received"]').filter({ hasText: message }).waitFor();
    await page.locator('[data-ui="frame-summary"]').filter({ hasText: baud + ' baud' }).waitFor();
  }
  assert.deepEqual(errors, []);
  console.log('File-backed microphone decoded a call and receipt, a 600-baud 8-PSK message, and a 150-baud BPSK message.');
} finally { await browser.close(); }
