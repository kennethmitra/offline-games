import { fileURLToPath } from 'node:url';
import type { Page } from 'playwright-core';

export interface Burst { rate: number; pcm: string }
export interface SpeakerBurst extends Burst { volume: number }
export interface MicInterval { start: number; end: number }
declare global {
  interface Window {
    sendToOtherPhone(burst: SpeakerBurst): Promise<void>;
    playIntoMic(burst: Burst): MicInterval | undefined;
  }
}

export async function connectAudio(page: Page, others: Page[], onDelivery?: (burst: SpeakerBurst, interval: MicInterval) => void) {
  let last: SpeakerBurst | undefined;
  await page.exposeFunction('sendToOtherPhone', (burst: SpeakerBurst) => {
    last = burst;
    return Promise.all(others.map(async other => {
      const interval = await other.evaluate(b => window.playIntoMic(b), burst);
      if (interval) onDelivery?.(burst, interval);
    }));
  });
  await installMicrophone(page);
  return () => last;
}

export async function installMicrophone(page: Page) {
  await page.addScriptTag({ path: fileURLToPath(new URL('./virtual-mic.js', import.meta.url)) });
}
