import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import type { Page } from '@playwright/test';

declare global {
  interface Window {
    labSpeechEnd: number;
    labCaptionAt: number;
    labApprovalAt: number;
    labCaptionObserver?: MutationObserver;
  }
}

function watch(page: Page, remote: boolean) {
  return page.evaluate((remote) => {
    window.labCaptionObserver?.disconnect();
    window.labCaptionAt = 0;
    const log = document.querySelector('[role=log]')!,
      before = log.querySelectorAll('li').length;
    const observer = new MutationObserver(() => {
      if (
        log.querySelectorAll('li').length > before ||
        (!remote && document.querySelector('aside form textarea'))
      ) {
        window.labCaptionAt = performance.timeOrigin + performance.now();
        observer.disconnect();
      }
    });
    observer.observe(document.querySelector('main')!, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    window.labCaptionObserver = observer;
  }, remote);
}

export async function captionTiming(sender: Page, receiver: Page, manifest: string) {
  const local: number[] = [],
    remote: number[] = [];
  const rows = (await readFile(manifest, 'utf8')).trim().split('\n');
  let attempted = 0,
    empty = 0;
  // Keep both real-time audio clocks running on a headless host without a speaker.
  await sender.evaluate(() => {
    const NativeContext = window.AudioContext;
    window.AudioContext = class extends NativeContext {
      constructor(options: AudioContextOptions = {}) {
        super({ ...options, sinkId: { type: 'none' } } as AudioContextOptions);
      }
    };
  });
  for (const row of rows) {
    if (attempted === 12) break;
    const file = resolve(dirname(manifest), JSON.parse(row).audio);
    const data = (await readFile(file)).toString('base64');
    const suitable = await sender.evaluate(async (encoded) => {
      const ctx = new AudioContext({ sampleRate: 16000 });
      const wav = await ctx.decodeAudioData(
        Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0)).buffer,
      );
      const pcm = wav.getChannelData(0);
      let first = -1,
        last = -1,
        gap = 0;
      for (let i = 0; i + 128 <= pcm.length; i += 128) {
        let power = 0;
        for (let j = i; j < i + 128; j++) power += pcm[j] * pcm[j];
        if (power / 128 <= 0.000075) continue;
        if (first < 0) first = i;
        if (last >= 0) gap = Math.max(gap, i - last);
        last = i + 128;
      }
      if (first < 0 || gap > 0.45 * 16000 || last - first > 4.8 * 16000) {
        await ctx.close();
        return false;
      }
      navigator.mediaDevices.getUserMedia = async () => {
        await ctx.resume();
        const destination = ctx.createMediaStreamDestination(),
          source = ctx.createBufferSource();
        const padded = ctx.createBuffer(1, wav.length + 16000, 16000);
        padded.copyToChannel(pcm, 0);
        source.buffer = padded;
        source.connect(destination);
        window.addEventListener(
          'lab-speak',
          () => {
            const start = ctx.currentTime + 0.1;
            window.labSpeechEnd =
              performance.timeOrigin +
              performance.now() +
              (start - ctx.currentTime + last / 16000) * 1000;
            source.start(start);
          },
          { once: true },
        );
        source.onended = () => setTimeout(() => void ctx.close(), 800);
        return destination.stream;
      };
      return true;
    }, data);
    if (!suitable) continue;
    attempted++;
    await Promise.all([watch(sender, false), watch(receiver, true)]);
    await sender.getByRole('button', { name: 'Subtitrni boshlash' }).click();
    await sender.getByRole('status').filter({ hasText: 'Mikrofon tinglamoqda' }).waitFor();
    const [result] = await Promise.all([
      sender.waitForResponse((r) => r.url().endsWith('/drafts/transcribe'), { timeout: 25000 }),
      sender.evaluate(() => window.dispatchEvent(new Event('lab-speak'))),
    ]);
    if (!result.ok()) throw Error('Worker failed in caption timing run');
    const transcript = await result.json();
    if (!transcript.text) {
      empty++;
      await sender.getByText('Nutq aniqlanmadi. Qayta gapiring yoki yozing.').waitFor();
      if (await receiver.evaluate(() => window.labCaptionAt > 0))
        throw Error('An empty recognition result appeared in the room');
      continue;
    }
    await sender.waitForFunction(() => window.labCaptionAt > 0);
    const end = await sender.evaluate(() => window.labSpeechEnd);
    local.push((await sender.evaluate(() => window.labCaptionAt)) - end);
    if (await receiver.evaluate(() => window.labCaptionAt > 0))
      throw Error('The receiver saw an unapproved transcript');
    const approval = sender.getByRole('button', { name: 'Subtitrni yuborish' });
    await approval.evaluate((button) =>
      button.addEventListener(
        'click',
        () => (window.labApprovalAt = performance.timeOrigin + performance.now()),
        { once: true },
      ),
    );
    await approval.click();
    await receiver.waitForFunction(() => window.labCaptionAt > 0);
    remote.push(
      (await receiver.evaluate(() => window.labCaptionAt)) -
        (await sender.evaluate(() => window.labApprovalAt)),
    );
  }
  if (attempted !== 12 || local.length + empty !== attempted || !remote.length)
    throw Error('Incomplete timing sample');
  const summary = (a: number[]) => {
    const s = [...a].sort((x, y) => x - y);
    return {
      n: s.length,
      p50_ms: Math.round(s[Math.ceil(s.length / 2) - 1]),
      p95_ms: Math.round(s[Math.ceil(s.length * 0.95) - 1]),
    };
  };
  console.log(
    JSON.stringify({
      recorded_speech_to_first_visible: summary(local),
      approval_click_to_receiver: summary(remote),
      attempted_recordings: attempted,
      empty_results: empty,
      private_reviews: local.length,
    }),
  );
}
