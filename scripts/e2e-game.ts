/** Use the same installed, offline game and audio entry points that captains use. */
import assert from 'node:assert/strict';
import { chromium, webkit, type Browser, type BrowserContext, type Page } from 'playwright-core';
import { DEFAULT_PARAMS } from '../src/modem/params';
import { RateReceiver } from '../src/modem/rate-receiver';
import { gameCarriers } from '../src/net/acoustic-channels';
import { decodePacket, T, type Packet } from '../src/net/packet';
import { loadPayloadCodec } from '../src/transport/payload-codec';
import { connectAudio, installMicrophone, type MicInterval, type SpeakerBurst } from './virtual-phones';

const args = process.argv.slice(2);
const url = args.find(arg => !arg.startsWith('--')) ?? 'http://localhost:4173/';
const runLocal = !args.includes('--audio');
const runAudio = !args.includes('--local');
const roundLimit = Number(args.find(arg => arg.startsWith('--rounds='))?.split('=')[1] ?? 8);
assert.ok(Number.isInteger(roundLimit) && roundLimit >= 1 && roundLimit <= 8);
const phones: Page[] = [];
const errors: string[] = [];
const chrome = await chromium.launch();
const safari = await webkit.launch();
const overAir = { timeout: 150_000 };
const carriers = gameCarriers(17500);
const codec = await loadPayloadCodec();

async function openApp(context: BrowserContext) {
  const page = await context.newPage();
  phones.push(page);
  page.on('pageerror', err => errors.push(err.message));
  await page.goto(url);
  return page;
}

async function offlinePhone(browser: Browser, width: number, height: number) {
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: true, reducedMotion: 'reduce' });
  const page = await openApp(context);
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
  await page.context().setOffline(true);
  await page.reload();
  await page.getByTestId('set-sail').waitFor();
  return page;
}

async function configurePhone(page: Page, name: string, percent: number) {
  const check = page.getByRole('link', { name: 'Audio check', exact: true });
  const bounds = await check.boundingBox();
  assert.ok(bounds && bounds.width >= 44 && bounds.height >= 44 && bounds.y + bounds.height <= page.viewportSize()!.height);
  await check.click();
  await page.getByLabel('Carrier', { exact: true }).selectOption('17500');
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByText('Radio settings', { exact: true }).click();
  await page.locator('#station-volume').evaluate((slider: HTMLInputElement, value) => {
    slider.value = String(value);
    slider.dispatchEvent(new Event('input', { bubbles: true }));
  }, percent);
  assert.equal(await page.locator('[data-ui="volume-value"]').innerText(), percent + '%');
}

function readTransmission(burst: SpeakerBurst, carrierHz: number): Packet | null {
  const buffer = Buffer.from(burst.pcm, 'base64');
  const samples = new Float32Array(buffer.buffer, buffer.byteOffset, buffer.byteLength / 4);
  const receiver = new RateReceiver(burst.rate, { ...DEFAULT_PARAMS, carrierHz });
  let packet: Packet | null = null;
  receiver.onFrame = frame => {
    if (frame.ok && frame.payload) packet = decodePacket(codec.unpack(frame.coding, frame.payload));
  };
  const silence = new Float32Array(burst.rate / 4);
  receiver.push(silence);
  for(let i=0; i<samples.length; i+=1024) receiver.push(samples.subarray(i,i+1024));
  receiver.push(silence);
  return packet;
}

async function fitsPhone(page: Page) {
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'Horizontal page overflow');
  assert.equal(await page.locator('select').count(), 0, 'Game controls must be directly accessible on a phone');
}

async function asSuggested(page: Page) {
  await page.getByTestId('suggest-order').click(overAir);
  await page.getByTestId('seal-orders').click();
}

async function localVoyage() {
  const phone = await offlinePhone(chrome, 375, 667);
  await phone.setViewportSize({ width:320, height:568 });
  await configurePhone(phone, 'Mako', 0);
  await phone.getByRole('button', { name:'Run silent self-test' }).click();
  await phone.locator('[data-ui="test-result"][data-passed="true"]').waitFor();
  await phone.getByRole('link', { name:'Play Last Light' }).click();
  await phone.getByTestId('set-sail').click();
  await phone.getByTestId('mode-acoustic').click();
  assert.equal(await phone.getByLabel('Name', { exact:true }).inputValue(), 'Mako');
  assert.match(await phone.getByTestId('table-radio-settings').innerText(), /17\.5 kHz · Transmit muted/);
  await phone.getByTestId('open-table').click();
  await phone.getByRole('status').getByText(/Transmit volume is muted/).waitFor();
  await phone.getByRole('button', { name:'Back', exact:true }).click();
  await phone.setViewportSize({ width:375, height:667 });
  await phone.getByRole('button', { name: 'How to play' }).click();
  await phone.getByRole('dialog').getByText('Read the beats').waitFor();
  await phone.keyboard.press('Escape');
  await phone.getByTestId('set-sail').click();
  await phone.getByTestId('mode-local').click();
  await phone.getByTestId('captain-count-3').click();
  await phone.getByRole('button',{ name:'Player names' }).click();
  await phone.getByLabel('Name for flag 2').fill('Skipper');
  await phone.getByRole('button',{ name:'Done' }).click();
  await phone.getByTestId('bonus-0').click();
  await phone.getByTestId('start-local').click();
  await phone.getByRole('heading', { name:'Pass to Mako' }).waitFor();
  await phone.getByRole('button', { name:'Voyage menu' }).click();
  await phone.getByRole('dialog').getByRole('link', { name:'Audio check' }).waitFor();
  await phone.keyboard.press('Escape');
  for (let round = 1; round <= 8; round++) {
    for (let seat = 0; seat < 3; seat++) {
      await phone.getByTestId('open-orders').click();
      if (round === 1 && seat === 0) {
        await fitsPhone(phone);
        await phone.getByRole('button', { name: 'Inspect', exact: true }).click();
        await phone.getByTestId('site-2').click();
        await phone.getByRole('dialog').getByRole('heading', { name: 'Station 1' }).waitFor();
        await phone.keyboard.press('Escape');
        await phone.getByRole('button', { name: 'Sail', exact: true }).click();
        await phone.getByTestId('site-2').click();
        await phone.getByTestId('action-lift').click();
        assert.match(await phone.locator('.ll-order-preview').innerText(), /Beat 2/);
        await phone.getByTestId('seal-orders').click();
        await phone.reload();
        await phone.getByTestId('open-orders').waitFor();
        assert.equal(await phone.getByTestId('site-2').count(), 0, 'Handoff must hide the last order after reload');
      } else if (round === 1 && seat === 1) {
        await phone.getByTestId('site-4').click();
        await phone.getByTestId('crew-build').click();
        await phone.getByTestId('build-gate').click();
        await phone.getByRole('button', { name: 'Back to orders' }).click();
        await phone.getByTestId('seal-orders').click();
      } else if (round === 2 && seat === 0) {
        await phone.getByTestId('crew-build').click();
        await phone.getByTestId('board-bot').click();
        await phone.getByRole('button', { name: 'Back to orders' }).click();
        await phone.getByTestId('boost').click();
        await phone.getByTestId('site-9').click();
        await phone.getByTestId('site-5').click();
        await phone.getByTestId('action-jam').click();
        await phone.getByTestId('jam-target-1').click();
        assert.match(await phone.locator('.ll-order-preview').innerText(), /2 energy/);
        await phone.getByTestId('seal-orders').click();
      } else {
        await asSuggested(phone);
      }
    }
    await phone.getByTestId('reveal-round').click();
    await phone.getByRole('heading', { name: 'Round ' + round + ' reveal' }).waitFor();
    if (round === 1) {
      await phone.getByRole('button', { name: 'Show beat 2' }).click();
      await phone.getByText(/Mako captured Station 1/i).first().waitFor();
      await phone.getByTestId('skip-reveal').click();
    }
    await phone.getByTestId('next-round').click();
  }
  await phone.getByTestId('new-voyage').waitFor();
  assert.equal(await phone.locator('.ll-ranking li').count(), 3);
  await phone.getByTestId('new-voyage').click();
  await phone.getByTestId('set-sail').click();
  await phone.getByTestId('captain-count-6').click();
  await phone.getByTestId('three-chart-campaign').click();
  await phone.getByTestId('start-local').click();
  await phone.getByTestId('open-orders').click();
  assert.equal(await phone.locator('[data-site]').count(), 19);
  await fitsPhone(phone);
  await phone.getByTestId('ship-intel').click();
  await phone.getByRole('dialog').getByText('Azure', { exact: true }).waitFor();
  console.log('Offline pass-and-play completed eight rounds, kept a sealed order across reload, and opened a six-captain campaign.');
  await phone.close();
}

async function nearbyVoyage() {
  const names = ['Bridge', 'Wren', 'Wren'], volumes = [48, 61, 73];
  const installs = await Promise.all([offlinePhone(chrome, 390, 844), offlinePhone(safari, 375, 812), offlinePhone(chrome, 360, 760)]);
  const fleet = await Promise.all(installs.map(async (page,i) => {
    await configurePhone(page, names[i], volumes[i]);
    const context = page.context();
    await page.close();
    return openApp(context);
  }));
  const [host, first, second] = fleet;
  // The host gets both speakers mixed into one microphone. Neither guest hears
  // a single sample from the other. Use the host's audio clock for both bursts.
  let recordOrders = false;
  const captures: { seat: number; burst: SpeakerBurst; interval: MicInterval }[] = [];
  const output = await Promise.all(fleet.map((page, i) => connectAudio(page, i ? [host] : [first, second], (burst, interval) => {
    if (recordOrders && i) captures.push({ seat:i, burst, interval });
  })));
  for (let i = 0; i < fleet.length; i++) {
    const page = fleet[i];
    await page.getByTestId('set-sail').click();
    await page.getByTestId('mode-acoustic').click();
    if (i) await page.getByRole('button', { name: 'Join a table', exact: true }).click();
    assert.equal(await page.getByLabel('Name', {exact:true}).inputValue(), names[i]);
    assert.equal(await page.getByTestId('table-radio-settings').innerText(), '17.5 kHz · ' + volumes[i] + '% transmit');
    await page.getByTestId(i ? 'join-table' : 'open-table').click();
    await host.locator('.ll-roster li').nth(i).getByText(names[i], { exact: true }).waitFor(overAir);
  }
  await host.getByTestId('start-host').click();
  for (let round = 1; round <= roundLimit; round++) {
    if (round === 3) {
      // Hold the last seat open while the host and one sealed guest reopen the PWA.
      await asSuggested(host);
      await asSuggested(first);
      const confirmed = host.locator('.ll-seals li').nth(1).getByText('Sealed', { exact: true });
      await confirmed.waitFor(overAir);
      await host.reload();
      await installMicrophone(host);
      await host.getByTestId('set-sail').click();
      await host.getByTestId('mode-acoustic').click();
      await host.getByLabel('Name', {exact:true}).fill('Admiral');
      await host.getByTestId('resume-host').click();
      await confirmed.waitFor(overAir);
      await first.reload();
      await installMicrophone(first);
      await first.getByTestId('set-sail').click();
      await first.getByTestId('mode-acoustic').click();
      await first.getByRole('button', { name: 'Join a table', exact: true }).click();
      await first.getByLabel('Name', {exact:true}).fill('Ren');
      await first.getByTestId('join-table').click();
      await first.getByRole('heading', { name: 'Orders sealed' }).waitFor(overAir);
      await first.locator('.ll-seals li').nth(1).getByText('Ren', {exact:true}).waitFor(overAir);
      await host.locator('.ll-seals li').nth(2).getByText('Wren', {exact:true}).waitFor(overAir);
      await asSuggested(second);
    } else {
      await Promise.all(fleet.map(page => page.getByTestId('suggest-order').click(overAir)));
      if (round === 1) {
        recordOrders = true;
        const guests = [first, second];
        await Promise.all(guests.map(page => page.getByTestId('seal-orders').click()));
        await Promise.all(guests.map(page => page.getByRole('heading', { name:'Orders sealed' }).waitFor(overAir)));
        recordOrders = false;
        await host.getByTestId('seal-orders').click();
      } else {
        await Promise.all(fleet.map(page => page.getByTestId('seal-orders').click()));
      }
    }
    const logs = await Promise.all(fleet.map(async page => {
      await page.getByRole('heading', { name: 'Round ' + round + ' reveal' }).waitFor(overAir);
      await page.getByTestId('next-round').waitFor();
      const log = await page.locator('.ll-log-list').textContent();
      await page.getByTestId('next-round').click();
      return log;
    }));
    assert.ok(logs[0], 'An empty reveal cannot confirm a shared outcome');
    assert.deepEqual(logs, [logs[0], logs[0], logs[0]], 'The three captains must see the same resolved events');
    if (round === 1) {
      const orders = captures.filter(c => (readTransmission(c.burst, carriers[c.seat]) || readTransmission(c.burst, carriers[0]))?.type === T.Propose);
      assert.deepEqual(orders.map(o => o.seat).sort(), [1, 2], 'The host must seal both overlapping orders on their first transmission');
      for (const order of orders) assert.equal(readTransmission(order.burst, carriers[order.seat])?.src, order.seat);
      const overlap = orders.some(a => orders.some(b => a.seat !== b.seat && a.interval.start < b.interval.end && b.interval.start < a.interval.end));
      assert.ok(overlap, 'Two different guest proposals must physically overlap on the host microphone on their assigned carriers');
      console.log('Overlapping sealed orders decoded on distinct guest carriers. Neither guest could hear the other.');
      captures.length = 0;
    }
    console.log('Three acoustic phones agreed on round ' + round);
  }
  for (let i = 0; i < fleet.length; i++) {
    const burst = output[i]();
    assert.ok(burst && Math.abs(burst.volume - volumes[i] / 100) < 0.00001, 'Game speaker gain must match Audio check');
    assert.ok(readTransmission(burst, carriers[i]) || readTransmission(burst, carriers[0]), 'Unexpected game carrier');
  }
  console.log('The game used the saved 17.5 kHz table tuning and each phone’s calibrated volume.');
  if (roundLimit === 8) {
    const rankings = await Promise.all(fleet.map(async page => {
      await page.getByTestId('new-voyage').waitFor();
      await fitsPhone(page);
      return page.locator('.ll-ranking').innerText();
    }));
    assert.deepEqual(rankings, [rankings[0], rankings[0], rankings[0]]);
    console.log('Chromium and WebKit finished the same eight-round voyage over speaker PCM while offline.\n' + rankings[0]);
  }
}

try {
  if (runLocal) await localVoyage();
  if (runAudio) await nearbyVoyage();
  assert.deepEqual(errors, []);
} catch (error) {
  for (const page of phones.filter(p => !p.isClosed())) {
    const state = await page.locator('body').innerText({ timeout: 2000 }).catch(() => 'Browser closed.');
    console.error(page.context().browser()?.browserType().name(), state.replace(/\s+/g, ' ').slice(0, 1700));
  }
  throw error;
} finally {
  await Promise.all([chrome.close(), safari.close()]);
}
