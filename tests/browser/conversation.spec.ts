import { test, expect, chromium, type Browser, type Page } from '@playwright/test';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import { join as joinPath } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { buildApp } from '../../apps/api/src/app.ts';
import { configuration } from '../../apps/api/src/config.ts';
import { captionTiming } from '../validation/caption_timing';

async function create(page: Page, origin = '/') {
  await page.goto(origin);
  await page.getByRole('button', { name: 'Suhbatni boshlash', exact: true }).click();
  await page.getByLabel('Xona nomi').fill('Birga suhbat');
  await page.getByLabel('Ismingiz').fill('Mezbon');
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Xonani yaratish' }).click();
  await expect(page.getByRole('heading', { name: 'Birga suhbat' })).toBeVisible();
}
async function join(page: Page, browser: Browser, name = 'Mehmon') {
  await page.getByRole('button', { name: 'Taklif qilish' }).click();
  const invite = await page.getByLabel('Taklif havolasi').inputValue();
  await expect(page.getByRole('img', { name: 'Xonaga qo‘shilish QR kodi' })).toBeVisible();
  await page.keyboard.press('Escape');
  const ctx = await browser.newContext(),
    other = await ctx.newPage();
  await other.goto(invite);
  await expect(other).not.toHaveURL(/#/);
  await other.getByLabel('Ismingiz').fill(name);
  await other.getByRole('checkbox').check();
  await other.getByRole('button', { name: 'Xonaga kirish' }).click();
  await expect(other.getByRole('heading', { name: 'Birga suhbat' })).toBeVisible();
  return { other, ctx };
}
async function accessible(page: Page) {
  const report = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(
    report.violations.map((v) => v.id + ': ' + v.nodes.map((n) => n.target).join(', ')),
  ).toEqual([]);
}
if (process.env.LAB_DELIVERY === '1')
  test('100 confirmed messages are rendered once across independent browser sessions', async ({
    page,
    browser,
  }) => {
    test.setTimeout(260000);
    const cfg = configuration({ DATABASE_PATH: ':memory:' });
    const { app } = await buildApp(cfg);
    cfg.origin = await app.listen({ host: '127.0.0.1', port: 0 });
    await create(page, cfg.origin);
    const { other, ctx } = await join(page, browser);
    const durations: number[] = [];
    try {
      await page.evaluate(() =>
        document.addEventListener(
          'click',
          (e) => {
            if ((e.target as Element).closest('button')?.textContent?.trim() === 'Yuborish')
              document.body.dataset.approvedAt = String(performance.timeOrigin + performance.now());
          },
          true,
        ),
      );
      await other.evaluate(() => {
        const log = document.querySelector('[role=log] ol')!;
        new MutationObserver(() => {
          const item = log.lastElementChild as HTMLElement | null;
          if (item && !item.dataset.arrivedAt)
            item.dataset.arrivedAt = String(performance.timeOrigin + performance.now());
        }).observe(log, { childList: true });
      });
      for (let i = 1; i <= 100; i++) {
        const body = 'Sinov ' + i;
        await page.getByLabel('Xabaringiz').fill(body);
        await page.getByRole('button', { name: 'Yuborish', exact: true }).click();
        const item = other
          .getByRole('log')
          .getByRole('listitem')
          .filter({ has: other.getByText(body, { exact: true }) });
        await expect(item).toHaveCount(1);
        const arrived = Number(await item.getAttribute('data-arrived-at'));
        const approved = Number(await page.locator('body').getAttribute('data-approved-at'));
        expect(arrived).toBeGreaterThanOrEqual(approved);
        durations.push(arrived - approved);
        // Fixed pilot cadence keeps this delivery measurement within ordinary API quotas.
        await new Promise((resolve) => setTimeout(resolve, 1400));
      }
      await expect(other.getByRole('log').getByRole('listitem')).toHaveCount(100);
      durations.sort((a, b) => a - b);
      console.log(
        'Local browser delivery',
        JSON.stringify({
          sent: 100,
          received: durations.length,
          within5s: durations.filter((d) => d <= 5000).length,
          p50ms: durations[49],
          p95ms: durations[94],
          worstMs: durations[99],
        }),
      );
      expect(durations[94]).toBeLessThanOrEqual(1000);
      expect(durations[98]).toBeLessThanOrEqual(5000);
    } finally {
      await ctx.close();
      await app.close();
    }
  });
test('media-only loss preserves an active sender, retries receiving once and keeps writing', async ({
  page,
  browser,
}) => {
  const cfg = configuration({ DATABASE_PATH: ':memory:' });
  const { app } = await buildApp(cfg);
  cfg.origin = await app.listen({ host: '127.0.0.1', port: 0 });
  const ice: string[] = [];
  page.on('request', (r) => {
    if (r.url().endsWith('/ice')) ice.push(r.url());
  });
  await page.addInitScript(() => {
    const Native = window.RTCPeerConnection;
    window.RTCPeerConnection = class extends Native {
      constructor(config?: RTCConfiguration) {
        super(config);
        const loseMedia = () => {
          Object.defineProperty(this, 'connectionState', { configurable: true, value: 'failed' });
          this.dispatchEvent(new Event('connectionstatechange'));
        };
        window.addEventListener('test-media-loss', loseMedia);
        const close = this.close.bind(this);
        this.close = () => {
          window.removeEventListener('test-media-loss', loseMedia);
          close();
        };
      }
    };
  });
  await create(page, cfg.origin);
  const { other, ctx } = await join(page, browser);
  try {
    await page.getByRole('button', { name: 'Xona sozlamalari' }).click();
    await page.getByRole('checkbox', { name: 'Subtitr', exact: true }).check();
    await page.getByRole('button', { name: 'Saqlash', exact: true }).click();
    await page.setViewportSize({ width: 390, height: 844 });
    for (const p of [page, other]) {
      await p.getByRole('button', { name: 'Qo‘ng‘iroqqa kirish' }).click();
      await p.getByRole('button', { name: 'Kamera', exact: true }).click();
    }
    const remote = page.locator('video[aria-label="Mehmon"]');
    const receiving = () =>
      expect
        .poll(() => remote.evaluate((el: HTMLVideoElement) => el.videoWidth))
        .toBeGreaterThan(0);
    await receiving();
    const long = 'Birinchi avtobus soat o‘nda keladi. '.repeat(12).trim();
    await other.getByLabel('Xabaringiz').fill(long);
    await other.getByLabel('Xabaringiz').press('Control+Enter');
    await page.getByRole('button', { name: 'To‘liq matn' }).click();
    await expect(page.locator('#current-caption')).toHaveText(long);
    await page.getByRole('button', { name: 'Qisqartirish' }).click();
    await page.getByRole('button', { name: 'Xabar yozish', exact: true }).click();
    await page.getByLabel('Xabaringiz').fill('Hali yuborilmagan.');
    await page.getByRole('button', { name: 'Videoga qaytish' }).click();
    await expect(page.locator('#camera-panel')).toBeFocused();
    await page.clock.install();
    await page.evaluate(() => window.dispatchEvent(new Event('test-media-loss')));
    await expect(page.getByRole('button', { name: 'Mediani qayta ulash' })).toBeVisible();
    await page.clock.fastForward(7000);
    expect(ice).toHaveLength(1);
    await expect(page.getByRole('button', { name: 'Kamera', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await page.getByRole('button', { name: 'Mediani qayta ulash' }).click();
    await expect.poll(() => ice.length, { timeout: 12000 }).toBe(2);
    await receiving();
    await expect(page.getByRole('button', { name: 'Kamera', exact: true })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    await expect(page.getByLabel('Xabaringiz')).toHaveValue('Hali yuborilmagan.');
    await page.evaluate(() => window.dispatchEvent(new Event('test-media-loss')));
    await expect(page.getByRole('button', { name: 'Mediani qayta ulash' })).toBeVisible();
    await page.clock.fastForward(7000);
    await expect.poll(() => ice.length).toBe(3);
    await receiving();
    expect(ice).toHaveLength(3);
    await page.evaluate(() => window.dispatchEvent(new Event('test-media-loss')));
    await expect(page.getByRole('button', { name: 'Mediani qayta ulash' })).toBeVisible();
    await page.clock.fastForward(15000);
    expect(ice).toHaveLength(3);
    await page.getByLabel('Xabaringiz').press('Control+Enter');
    await expect(other.getByRole('log')).toContainText('Hali yuborilmagan.');
  } finally {
    await ctx.close();
    await app.close();
  }
});
test('a full five-person room receives a message and closes for every member', async ({
  page,
  browser,
}) => {
  await create(page);
  const participants: Awaited<ReturnType<typeof join>>[] = [];
  try {
    for (let index = 1; index <= 4; index++)
      participants.push(await join(page, browser, 'Mehmon ' + index));
    await expect(page.getByText('5/5 kishi', { exact: false })).toBeVisible();
    const speaker = participants[3].other;
    await speaker.getByLabel('Xabaringiz').fill('Hammaga salom!');
    await speaker.getByRole('button', { name: 'Yuborish', exact: true }).click();
    for (const tab of [page, ...participants.map((p) => p.other)])
      await expect(tab.getByRole('log')).toContainText('Hammaga salom!');
    await page.getByRole('button', { name: 'Xonani yakunlash', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Xonani yakunlash' }).click();
    for (const p of participants) await expect(p.other.getByRole('alert')).toContainText('Xona');
  } finally {
    await Promise.all(participants.map((p) => p.ctx.close()));
  }
});
test('a relay grant near renewal rechecks membership, stops capture and expires without looping', async ({
  page,
  browser,
}) => {
  const cfg = configuration({ DATABASE_PATH: ':memory:' });
  const { app } = await buildApp(cfg);
  cfg.origin = await app.listen({ host: '127.0.0.1', port: 0 });
  await create(page, cfg.origin);
  const { other, ctx } = await join(page, browser);
  try {
    await page.clock.install();
    let grants = 0;
    await page.route('**/rooms/*/ice', async (route) => {
      const real = await route.fetch();
      expect(real.status()).toBe(200);
      const clock = await page.evaluate(() => Date.now());
      await route.fulfill({
        response: real,
        json: { ...(await real.json()), expiresAt: clock + (++grants === 1 ? 65000 : 20000) },
      });
    });
    for (const tab of [page, other])
      await tab.getByRole('button', { name: 'Qo‘ng‘iroqqa kirish' }).click();
    await page.getByRole('button', { name: 'Kamera', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Kamera', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await page.clock.fastForward(17500);
    await other.getByLabel('Xabaringiz').fill('Aloqa davom etmoqda');
    await other.getByLabel('Xabaringiz').press('Control+Enter');
    await expect(page.getByRole('log')).toContainText('Aloqa davom etmoqda');
    await page.clock.fastForward(18000);
    await expect.poll(() => grants).toBe(2);
    await expect(page.getByRole('button', { name: 'Kamera', exact: true })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    await page.clock.fastForward(20500);
    await expect(page.getByText('Media ruxsati tugadi.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Qo‘ng‘iroqqa kirish' })).toBeEnabled();
    await page.getByLabel('Xabaringiz').fill('Yozish ochiq');
    await page.getByLabel('Xabaringiz').press('Control+Enter');
    await expect(other.getByRole('log')).toContainText('Yozish ochiq');
    expect(grants).toBe(2);
  } finally {
    await ctx.close();
    await app.close();
  }
});
test('two guests exchange, edit and remove messages with independent preferences', async ({
  page,
  browser,
}) => {
  await create(page);
  const { other, ctx } = await join(page, browser);
  try {
    await other.getByRole('button', { name: 'Rahmat!', exact: true }).click();
    await other.getByRole('button', { name: 'Yuborish', exact: true }).click();
    const log = page.getByRole('log');
    await expect(log.getByText('Rahmat!', { exact: true })).toBeVisible();
    await expect(
      page.locator('[aria-live="polite"]').filter({ hasText: 'Mehmon. Rahmat!' }),
    ).toHaveCount(1);
    await other.getByRole('button', { name: 'Tahrirlash: Rahmat!' }).click();
    await other.getByLabel('Xabarni tahrirlash').fill('Katta rahmat!');
    await other.getByRole('button', { name: 'Tahrirni saqlash' }).click();
    await expect(log.getByText('Katta rahmat!')).toBeVisible();
    await other.getByRole('button', { name: 'Xona sozlamalari' }).click();
    await other.getByLabel('Katta yozuv').check();
    await other.getByRole('checkbox', { name: 'Subtitr', exact: true }).check();
    await other.getByRole('button', { name: 'Saqlash', exact: true }).click();
    await expect(other.locator('main')).toHaveClass(/large/);
    await expect(page.locator('main')).not.toHaveClass(/large/);
    await other.reload();
    await expect(other.locator('main')).toHaveClass(/large/);
    await expect(other.locator('.caption-band')).toContainText('Katta rahmat!');
    await expect(page.locator('.caption-band')).toHaveCount(0);
    await other.getByRole('button', { name: 'Xona sozlamalari' }).click();
    await other.getByRole('checkbox', { name: 'Subtitr', exact: true }).uncheck();
    await other.getByRole('button', { name: 'Saqlash', exact: true }).click();
    await other.reload();
    await expect(other.getByRole('log')).toContainText('Katta rahmat!');
    await expect(other.locator('.caption-band')).toHaveCount(0);
    await other.getByRole('button', { name: 'O‘chirish: Katta rahmat!' }).click();
    await other.getByRole('button', { name: 'Xabarni o‘chirish', exact: true }).click();
    await expect(log.getByText('Katta rahmat!')).toHaveCount(0);
    await page.getByRole('button', { name: 'Mehmonni xonadan chiqarish' }).click();
    await page.getByRole('button', { name: 'Chiqarish', exact: true }).click();
    await expect(other.getByRole('alert')).toContainText('Xona');
    await expect(page.getByText('1/5 kishi', { exact: false })).toBeVisible();
  } finally {
    await ctx.close();
  }
});
test('narrow keyboard onboarding and WCAG checks for home, dialog and room', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto('/');
  await expect(page).toHaveTitle('Imkon AI · Suhbat maydoni');
  await expect(page.getByRole('link', { name: 'Imkon AI bosh sahifasi' })).toHaveText('Imkon AI');
  await accessible(page);
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Asosiy mazmunga o‘tish' })).toBeFocused();
  const createBtn = page.getByRole('button', { name: 'Suhbatni boshlash', exact: true });
  await createBtn.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Xona nomi')).toBeFocused();
  await accessible(page);
  await page.keyboard.press('Escape');
  await expect(createBtn).toBeFocused();
  await create(page);
  await accessible(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
test('two browsers establish a real WebRTC track and stop capture on leaving', async ({
  page,
  browser,
}) => {
  await create(page);
  const { other, ctx } = await join(page, browser);
  try {
    await page.getByRole('button', { name: 'Qo‘ng‘iroqqa kirish' }).click();
    await other.getByRole('button', { name: 'Qo‘ng‘iroqqa kirish' }).click();
    await page.getByRole('button', { name: 'Kamera', exact: true }).click();
    await expect
      .poll(() =>
        other
          .locator('video[aria-label="Mezbon"]')
          .evaluate((el: HTMLVideoElement) => el.videoWidth),
      )
      .toBeGreaterThan(0);
    await page.getByRole('button', { name: 'Qo‘ng‘iroqdan chiqish' }).click();
    await expect(other.locator('video[aria-label="Mezbon"]')).toHaveCount(0);
  } finally {
    await ctx.close();
  }
});
test('Uzbek playback and microphone captions cross the consent-checked API', async ({
  page,
  browser,
}) => {
  test.skip(
    !process.env.TEST_SPEECH_URL,
    'Set TEST_SPEECH_URL to run against the private speech worker.',
  );
  await create(page);
  await page.getByRole('button', { name: 'Subtitrni boshlash' }).click();
  await page.getByLabel('Ovozimni matnga olishga roziman').check();
  await page.getByLabel('Matnni ovoz chiqarish uchun yuborishga roziman').check();
  await page.getByRole('button', { name: 'Saqlash', exact: true }).click();
  const { other, ctx } = await join(page, browser);
  try {
    // Render the real recording worklet on an offline sample clock so this synthetic
    // integration check also works on headless machines without an audio device.
    await page.evaluate(async () => {
      const path = '/api/v1/rooms/' + location.pathname.split('/').pop() + '/speech/synthesize';
      const roomPath = path.split('/speech/')[0];
      const { memberGeneration } = await (await fetch(roomPath)).json();
      const { ttsEpoch } = await (await fetch('/api/v1/me/communication')).json();
      const r = await fetch(path, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-member-generation': memberGeneration,
          'x-consent-epoch': String(ttsEpoch),
        },
        body: JSON.stringify({ text: 'Salom. Bugun havo yaxshi.', rate: 1 }),
      });
      if (!r.ok || !r.headers.get('content-type')?.includes('audio/wav'))
        throw Error('Synthesis failed');
      const wav = await r.arrayBuffer(),
        decoder = new OfflineAudioContext(1, 16000, 16000);
      const audio = await decoder.decodeAudioData(wav);
      Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
        value: async () => new MediaStream(),
      });
      Object.defineProperty(window, 'AudioContext', {
        value: class extends OfflineAudioContext {
          constructor() {
            super(1, audio.length + audio.sampleRate, audio.sampleRate);
          }
          createMediaStreamSource() {
            const source = this.createBufferSource();
            const padded = this.createBuffer(1, this.length, this.sampleRate);
            padded.copyToChannel(audio.getChannelData(0), 0);
            source.buffer = padded;
            source.start(0);
            return source;
          }
          async resume() {
            window.addEventListener('test-speak', () => void this.startRendering(), { once: true });
          }
          async close() {
            // The finite offline render closes itself after the trailing silence.
          }
        },
      });
    });
    const recognition = page.waitForResponse((r) => r.url().endsWith('/drafts/transcribe'));
    await page.getByRole('button', { name: 'Subtitrni boshlash' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Mikrofon tinglamoqda' }),
    ).toBeVisible();
    await page.evaluate(() => window.dispatchEvent(new Event('test-speak')));
    const result = await recognition;
    expect(result.ok()).toBe(true);
    const transcript = await result.json();
    expect(transcript.text.length).toBeGreaterThan(0);
    await expect(page.getByLabel('Subtitrni tekshiring')).toHaveValue(transcript.text);
    await expect(other.getByRole('log').locator('li')).toHaveCount(0);
    await page.getByLabel('Subtitrni tekshiring').fill('Salom. Bugun havo yaxshi.');
    await page.getByRole('button', { name: 'Subtitrni yuborish' }).click();
    await expect(other.getByRole('log').locator('li')).toHaveCount(1);
    await expect(other.getByRole('log')).toContainText('Salom. Bugun havo yaxshi.');
  } finally {
    await ctx.close();
  }
});

test('a delayed send preserves the next AAC draft and keyboard focus', async ({ page }) => {
  await create(page);
  const reached = Promise.withResolvers<void>(),
    release = Promise.withResolvers<void>();
  await page.route('**/api/v1/rooms/*/messages', async (route) => {
    const response = await route.fetch();
    reached.resolve();
    await release.promise;
    await route.fulfill({ response });
  });
  const box = page.getByLabel('Xabaringiz');
  await box.fill('Birinchi xabar');
  await box.press('Control+Enter');
  await reached.promise;
  await box.fill('Keyingi javob');
  await box.press('Shift+Tab');
  const focused = await page.evaluateHandle(() => document.activeElement);
  release.resolve();
  await expect(page.getByRole('log')).toContainText('Birinchi xabar');
  await expect(page.getByRole('button', { name: 'Yuborish', exact: true })).toBeEnabled();
  await expect(box).toHaveValue('Keyingi javob');
  expect(await focused.evaluate((el) => el === document.activeElement)).toBe(true);
});

test('a silent signaling socket is replaced before a stalled close event', async ({
  page,
  browser,
}) => {
  const cfg = configuration({ DATABASE_PATH: ':memory:' });
  const { app } = await buildApp(cfg);
  cfg.origin = await app.listen({ host: '127.0.0.1', port: 0 });
  await create(page, cfg.origin);
  const { other, ctx } = await join(page, browser);
  try {
    await other.addInitScript(() => {
      let blockFirst = false,
        count = 0;
      window.addEventListener('test-ignore-socket', () => {
        blockFirst = true;
      });
      window.WebSocket = class extends WebSocket {
        constructor(url: string | URL, protocols?: string | string[]) {
          super(url, protocols);
          const first = ++count === 1;
          document.documentElement.dataset.socketCount = String(count);
          this.addEventListener('message', (e) => {
            if (first && blockFirst) e.stopImmediatePropagation();
          });
        }
      };
    });
    await other.clock.install();
    await other.reload();
    await expect(other.getByRole('status').filter({ hasText: 'Ulangan' })).toBeVisible();
    await other.getByLabel('Xabaringiz').fill('Hali shaxsiy');
    await other.evaluate(() => window.dispatchEvent(new Event('test-ignore-socket')));
    await page.getByLabel('Xabaringiz').fill('Uzilish paytidagi xabar');
    await page.getByLabel('Xabaringiz').press('Control+Enter');
    await other.clock.fastForward(32500);
    await other.clock.runFor(600);
    await expect(other.getByRole('log')).toContainText('Uzilish paytidagi xabar');
    await expect(other.locator('html')).toHaveAttribute('data-socket-count', '2');
    await expect(other.getByLabel('Xabaringiz')).toHaveValue('Hali shaxsiy');
  } finally {
    await ctx.close();
    await app.close();
  }
});
test('an interrupted member catches up and rejoins receive-only', async ({ page, browser }) => {
  const cfg = configuration({ DATABASE_PATH: ':memory:' });
  const { app } = await buildApp(cfg);
  cfg.origin = await app.listen({ host: '127.0.0.1', port: 0 });
  await page.addInitScript(() => Object.defineProperty(navigator, 'onLine', { get: () => false }));
  await create(page, cfg.origin);
  const { other, ctx } = await join(page, browser);
  await other.addInitScript(() => {
    const Original = window.WebSocket;
    window.WebSocket = class extends Original {
      constructor(url: string | URL, protocols?: string | string[]) {
        super(url, protocols);
        if (url.toString().endsWith('/events'))
          window.addEventListener('test-drop-signaling', () => this.close(), { once: true });
      }
    };
  });
  try {
    await other.reload();
    for (const p of [page, other]) {
      await p.getByRole('button', { name: 'Qo‘ng‘iroqqa kirish' }).click();
      await p.getByRole('button', { name: 'Kamera', exact: true }).click();
    }
    const remote = other.locator('video[aria-label="Mezbon"]');
    await expect
      .poll(() => remote.evaluate((v: HTMLVideoElement) => v.videoWidth), { timeout: 15000 })
      .toBeGreaterThan(0);
    await ctx.setOffline(true);
    await other.evaluate(() => window.dispatchEvent(new Event('test-drop-signaling')));
    await expect(other.getByText('Qayta ulanmoqda', { exact: false })).toBeVisible();
    await page.getByLabel('Xabaringiz').fill('Aloqa tiklandi');
    await page.getByLabel('Xabaringiz').press('Control+Enter');
    const restored = performance.now();
    await ctx.setOffline(false);
    await expect(other.getByRole('log')).toContainText('Aloqa tiklandi');
    const snapshotMs = Math.round(performance.now() - restored);
    await expect(other.getByRole('button', { name: 'Kamera', exact: true })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    await expect(other.getByRole('button', { name: 'Mikrofon', exact: true })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    await expect
      .poll(() => remote.evaluate((v: HTMLVideoElement) => v.videoWidth), { timeout: 15000 })
      .toBeGreaterThan(0);
    const receiveMs = Math.round(performance.now() - restored);
    await other.getByRole('button', { name: 'Kamera', exact: true }).click();
    const returned = page.locator('video[aria-label="Mehmon"]');
    await expect
      .poll(() => returned.evaluate((v: HTMLVideoElement) => v.videoWidth), { timeout: 15000 })
      .toBeGreaterThan(0);
    if (process.env.LAB_RECOVERY === '1')
      console.log(
        'Local recovery',
        JSON.stringify({
          snapshotMs,
          receiveMs,
          twoWayMs: Math.round(performance.now() - restored),
        }),
      );
    await other.getByRole('button', { name: 'Qo‘ng‘iroqdan chiqish' }).click();
    await other.evaluate(() => window.dispatchEvent(new Event('test-drop-signaling')));
    await expect(other.getByRole('button', { name: 'Qo‘ng‘iroqqa kirish' })).toBeEnabled();
  } finally {
    await ctx.close();
    await app.close();
  }
});

test('withdrawing consent in a second tab releases a live caption microphone', async ({
  page,
  context,
}) => {
  await context.route('**/api/v1/capabilities', (r) =>
    r.fulfill({ json: { calls: true, transcription: true, synthesis: true, messageProtocol: 2 } }),
  );
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const stream = new AudioContext().createMediaStreamDestination().stream;
      for (const track of stream.getAudioTracks()) {
        document.addEventListener(
          'test-track-state',
          () => (document.body.dataset.mic = track.readyState),
        );
      }
      await new Promise<void>((resolve) =>
        window.addEventListener('test-grant-mic', () => resolve(), { once: true }),
      );
      return stream;
    };
  });
  await create(page);
  await page.getByRole('button', { name: 'Subtitrni boshlash' }).click();
  const consent = 'Ovozimni matnga olishga roziman';
  await page.getByLabel(consent).check();
  await page.getByRole('button', { name: 'Saqlash', exact: true }).click();
  await page.getByRole('button', { name: 'Subtitrni boshlash' }).click();
  const track = () =>
    page.evaluate(() => {
      document.dispatchEvent(new Event('test-track-state'));
      return document.body.dataset.mic;
    });
  await expect.poll(track).toBe('live');
  await expect(
    page.getByRole('status').filter({ hasText: 'Mikrofon tayyorlanmoqda' }),
  ).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event('test-grant-mic')));
  await expect(page.getByRole('status').filter({ hasText: 'Mikrofon tinglamoqda' })).toBeVisible();
  const second = await context.newPage();
  await second.goto(page.url());
  await second.getByRole('button', { name: 'Xona sozlamalari' }).click();
  await second.getByLabel(consent).uncheck();
  await second.getByRole('button', { name: 'Saqlash', exact: true }).click();
  await expect.poll(track).toBe('ended');
  await expect(page.getByRole('button', { name: 'Subtitrni boshlash' })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
});

test('keyboard caption review recovers an acknowledged version once after response loss', async ({
  page,
  browser,
}) => {
  const worker = createServer((req, res) => {
    res.setHeader('content-type', 'application/json');
    res.end(
      JSON.stringify(
        req.url === '/health'
          ? { transcription: true, synthesis: false }
          : { text: 'Sinov', confidence: 1 },
      ),
    );
  });
  worker.listen(0, '127.0.0.1');
  await once(worker, 'listening');
  const address = worker.address();
  if (!address || typeof address === 'string') throw Error('worker');
  const cfg = configuration({
    DATABASE_PATH: ':memory:',
    SPEECH_URL: 'http://127.0.0.1:' + address.port,
  });
  const { app } = await buildApp(cfg);
  cfg.origin = await app.listen({ host: '127.0.0.1', port: 0 });
  await create(page, cfg.origin);
  const { other, ctx } = await join(page, browser);
  try {
    const trigger = page.getByRole('button', { name: 'Subtitrni boshlash' });
    await trigger.click();
    await page.getByLabel('Ovozimni matnga olishga roziman').check();
    await page.getByRole('button', { name: 'Saqlash', exact: true }).click();
    await page.evaluate(() => {
      const Original = window.AudioWorkletNode;
      window.AudioWorkletNode = class extends Original {
        constructor(context: BaseAudioContext, name: string, options?: AudioWorkletNodeOptions) {
          super(context, name, options);
          window.addEventListener(
            'test-utterance',
            () => {
              this.port.dispatchEvent(new MessageEvent('message', { data: new ArrayBuffer(3200) }));
            },
            { once: true },
          );
          document.body.dataset.testWorklet = 'ready';
        }
      };
      navigator.mediaDevices.getUserMedia = async () => {
        return new AudioContext().createMediaStreamDestination().stream;
      };
    });
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await trigger.focus();
    await expect(trigger).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('body')).toHaveAttribute('data-test-worklet', 'ready');
    await page.evaluate(() => window.dispatchEvent(new Event('test-utterance')));
    const review = page.getByLabel('Subtitrni tekshiring');
    await expect(review).toBeFocused();
    await expect(page.getByRole('log')).not.toContainText('Sinov');
    let first = true;
    await expect(other.getByRole('log').locator('li')).toHaveCount(0);
    await review.fill('Tuzatilgan subtitr');
    await page.route('**/drafts/*/approve', async (route) => {
      if (!first) return route.continue();
      first = false;
      await route.fetch();
      await route.abort('failed');
    });
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(other.getByRole('log')).toContainText('Tuzatilgan subtitr');
    await page.getByRole('button', { name: 'Yuborilganini tekshirish' }).click();
    await expect(other.getByRole('log').locator('li')).toHaveCount(1);
    await expect(trigger).toBeFocused();
  } finally {
    await ctx.close();
    await app.close();
    worker.closeAllConnections();
    await new Promise<void>((resolve) => worker.close(() => resolve()));
  }
});

if (process.env.LAB_CAPTION_MANIFEST)
  test('field-recording caption timing', async ({ page, browser }) => {
    test.setTimeout(180000);
    await create(page);
    const { other, ctx } = await join(page, browser);
    try {
      await page.getByRole('button', { name: 'Subtitrni boshlash' }).click();
      await page.getByLabel('Ovozimni matnga olishga roziman').check();
      await page.getByRole('button', { name: 'Saqlash', exact: true }).click();
      await captionTiming(page, other, process.env.LAB_CAPTION_MANIFEST!);
    } finally {
      await ctx.close();
    }
  });

test('a burst of room updates converges through a single pending snapshot', async ({
  page,
  browser,
}) => {
  await create(page);
  const { other, ctx } = await join(page, browser);
  try {
    const reached = Promise.withResolvers<void>(),
      release = Promise.withResolvers<void>();
    let reads = 0,
      pending = 0,
      peak = 0;
    await page.route(/\/api\/v1\/rooms\/[\w-]+$/, async (route) => {
      reads++;
      peak = Math.max(peak, ++pending);
      const response = await route.fetch();
      if (reads === 1) {
        reached.resolve();
        await release.promise;
      }
      pending--;
      await route.fulfill({ response });
    });
    const batch = (count: number, start: number) =>
      other.evaluate(
        async ({ count, start }) => {
          for (let i = 0; i < count; i++) {
            const r = await fetch(
              '/api/v1/rooms/' + location.pathname.split('/').pop() + '/messages',
              {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({
                  body: 'Xabar ' + (i + start),
                  kind: 'text',
                  clientId: crypto.randomUUID(),
                }),
              },
            );
            if (!r.ok) throw Error('Test publish failed');
          }
        },
        { count, start },
      );
    await batch(1, 0);
    await reached.promise;
    try {
      await batch(8, 1);
    } finally {
      release.resolve();
    }
    await expect(page.getByRole('log').locator('li')).toHaveCount(9);
    expect(peak).toBe(1);
    expect(reads).toBeLessThanOrEqual(3);
  } finally {
    await ctx.close();
  }
});

test('touch layout preserves portrait signing frames and large captions in both orientations', async () => {
  test.setTimeout(90000);
  const dir = await mkdtemp(joinPath(tmpdir(), 'muloqot-framing-'));
  const fixture = joinPath(dir, 'portrait.y4m'),
    width = 180,
    height = 320;
  const frames = [Buffer.from('YUV4MPEG2 W180 H320 F20:1 Ip A1:1 C420jpeg\n')];
  for (let i = 0; i < 12; i++) {
    const yuv = Buffer.alloc((width * height * 3) / 2, 128);
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++)
        yuv[y * width + x] =
          ((x < 20 || x >= width - 20) && (y < 20 || y >= height - 20)) ||
          (x > 42 + i && x < 70 + i && y > 100 && y < 140)
            ? 235
            : 42;
    frames.push(Buffer.from('FRAME\n'), yuv);
  }
  await writeFile(fixture, Buffer.concat(frames));
  const camera = await chromium.launch({
    channel: process.env.PLAYWRIGHT_CHANNEL || 'chromium',
    args: [
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      '--use-file-for-fake-video-capture=' + fixture,
    ],
  });
  // This two-client device check gets a fresh room store and IP rate-limit budget.
  const settings = configuration({ DATABASE_PATH: ':memory:' });
  const { app } = await buildApp(settings);
  settings.origin = await app.listen({ host: '127.0.0.1', port: 0 });
  const mobile = await camera.newContext({
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
    viewport: { width: 360, height: 740 },
  });
  const page = await mobile.newPage();
  const host = await camera.newContext({ baseURL: settings.origin });
  const signer = await host.newPage();
  page.setDefaultTimeout(30000);
  signer.setDefaultTimeout(30000);
  try {
    await create(signer);
    await signer.getByRole('button', { name: 'Taklif qilish' }).click();
    await page.goto(await signer.getByLabel('Taklif havolasi').inputValue());
    await signer.keyboard.press('Escape');
    await page.getByLabel('Ismingiz').fill('Tinglovchi');
    await page.getByRole('checkbox').check();
    await page.getByRole('button', { name: 'Xonaga kirish' }).tap();
    await page.getByRole('button', { name: 'Xona sozlamalari' }).tap();
    await page.getByRole('checkbox', { name: 'Subtitr', exact: true }).check();
    await page.getByRole('button', { name: 'Saqlash', exact: true }).tap();
    await page.getByRole('button', { name: 'Qo‘ng‘iroqqa kirish' }).tap();
    await signer.getByRole('button', { name: 'Qo‘ng‘iroqqa kirish' }).click();
    await signer.getByRole('button', { name: 'Kamera', exact: true }).click();
    const frame = page.locator('video[aria-label="Mezbon"]');
    await expect(signer.getByRole('button', { name: 'Kamera', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(frame).toBeAttached({ timeout: 10000 });
    await frame.scrollIntoViewIfNeeded();
    await expect
      .poll(() => frame.evaluate((v: HTMLVideoElement) => v.videoHeight), { timeout: 15000 })
      .toBe(320);
    const caption = 'Men sizni tushundim.';
    await signer.getByLabel('Xabaringiz').fill(caption);
    await signer.getByLabel('Xabaringiz').press('Control+Enter');
    const band = page.locator('.caption-band p');
    await expect(band).toHaveText(caption);
    const normal = await band.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    await page.getByRole('button', { name: 'Xona sozlamalari' }).tap();
    await page.getByLabel('Katta yozuv').check();
    await page.getByRole('button', { name: 'Saqlash', exact: true }).tap();
    await expect(page.locator('main')).toHaveClass(/large/);
    const large = await band.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    expect(large).toBeGreaterThan(normal);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => window.scrollTo(0, 0));
    const geometry = await page.evaluate(() => {
      const bottom = (selector: string) =>
        Math.round(document.querySelector(selector)!.getBoundingClientRect().bottom);
      return {
        video: bottom('.media-panel figure video'),
        controls: bottom('.media-panel .actions'),
        caption: bottom('.caption-band p'),
      };
    });
    console.log('390x844 call bounds', JSON.stringify(geometry));
    expect(Math.max(geometry.video, geometry.controls, geometry.caption)).toBeLessThanOrEqual(844);
    for (const viewport of [
      { width: 320, height: 720 },
      { width: 740, height: 360 },
    ]) {
      await page.setViewportSize(viewport);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      );
      const result = await frame.evaluate((v: HTMLVideoElement) => {
        const canvas = document.createElement('canvas');
        canvas.width = v.videoWidth;
        canvas.height = v.videoHeight;
        const ctx = canvas.getContext('2d')!;
        ctx.drawImage(v, 0, 0);
        return {
          width: v.videoWidth,
          fit: getComputedStyle(v).objectFit,
          corners: [
            [5, 5],
            [174, 5],
            [5, 314],
            [174, 314],
          ].map(([x, y]) => ctx.getImageData(x, y, 1, 1).data[0]),
        };
      });
      expect(result.width).toBe(180);
      expect(result.fit).toBe('contain');
      expect(Math.min(...result.corners)).toBeGreaterThan(180);
      await accessible(page);
    }
  } finally {
    await camera.close();
    await app.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test('sign preference starts a private room with a framing shortcut and honest translation status', async ({
  page,
}) => {
  const cfg = { ...configuration({}), database: ':memory:' };
  const { app } = await buildApp(cfg);
  cfg.origin = await app.listen({ host: '127.0.0.1', port: 0 });
  try {
    await page.goto(cfg.origin);
    await expect(
      page.getByRole('heading', {
        name: 'Muloqot qilish uchun bir xil tilda gapirish shart emas.',
      }),
    ).toBeVisible();
    await page.getByRole('link', { name: 'Qanday ishlaydi?' }).click();
    await expect(page.getByRole('heading', { name: 'Suhbat qanday ishlaydi?' })).toBeInViewport();
    await page.getByRole('button', { name: 'Suhbatni boshlash' }).click();
    await page.getByLabel('Xona nomi').fill('Ishora sinovi');
    await page.getByLabel('Ismingiz').fill('Sinovchi');
    await page.getByLabel('Suhbatda qulay usulingiz').selectOption('sign');
    await page.getByRole('checkbox').check();
    await page.getByRole('button', { name: 'Xonani yaratish' }).click();
    await expect(
      page.getByRole('link', { name: 'Imo-ishora uchun kameraga o‘tish' }),
    ).toHaveAttribute('href', '#camera-panel');
    await expect(page.getByRole('region', { name: 'Imo-ishora tarjimasi' })).toContainText(
      'tadqiqot bosqichida',
    );
    await expect(page.locator('video')).toHaveCount(0);
  } finally {
    await app.close();
  }
});

test('a recipient can play a reviewed whole message and editing it clears the rendering', async ({
  page,
  browser,
}) => {
  // Generated color frames exercise a real decoder without recording a person.
  await page.goto('/');
  const bytes = Buffer.from(
    await page.evaluate(async () => {
      const canvas = document.createElement('canvas');
      canvas.width = 64;
      canvas.height = 64;
      const ctx = canvas.getContext('2d')!;
      const stream = canvas.captureStream(10);
      const recorder = new MediaRecorder(stream, { mimeType: 'video/mp4;codecs=vp9' });
      const chunks: BlobPart[] = [];
      const stopped = new Promise<void>((resolve) =>
        recorder.addEventListener('stop', () => resolve(), { once: true }),
      );
      recorder.ondataavailable = (e) => chunks.push(e.data);
      recorder.start();
      for (const color of ['green', 'teal', 'blue']) {
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, 64, 64);
        await new Promise((resolve) => setTimeout(resolve, 120));
      }
      recorder.stop();
      await stopped;
      stream.getTracks().forEach((t) => t.stop());
      return [...new Uint8Array(await new Blob(chunks).arrayBuffer())];
    }),
  );
  const dir = await mkdtemp(joinPath(tmpdir(), 'imkon-reviewed-sign-'));
  const cfg = { ...configuration({ SIGN_CATALOG_DIR: dir }), database: ':memory:' };
  const { app } = await buildApp(cfg);
  cfg.origin = await app.listen({ host: '127.0.0.1', port: 0 });
  const receiver = await browser.newContext();
  try {
    await writeFile(joinPath(dir, 'fixture.mp4'), bytes);
    await writeFile(
      joinPath(dir, 'catalog.json'),
      JSON.stringify({
        version: 'ui-test',
        language: 'sgn-UZ-x-pilot',
        entries: [
          {
            id: 'fixture',
            utterances: ['Sinov gapi.'],
            file: 'fixture.mp4',
            sha256: createHash('sha256').update(bytes).digest('hex'),
            consentRef: 'generated-test',
            displayLicenseRef: 'generated-test',
            annotator: 'fixture-a',
            nativeReviewer: 'fixture-b',
            status: 'approved',
          },
        ],
      }),
    );
    await create(page, cfg.origin);
    await page.getByRole('button', { name: 'Taklif qilish' }).click();
    const link = await page.getByLabel('Taklif havolasi', { exact: true }).inputValue();
    await page.keyboard.press('Escape');
    const other = await receiver.newPage();
    await other.goto(link);
    await other.getByLabel('Ismingiz').fill('Qabul qiluvchi');
    await other.getByRole('checkbox').check();
    await other.getByRole('button', { name: 'Xonaga kirish' }).click();
    await page.getByLabel('Xabaringiz').fill('Sinov gapi.');
    await page.getByRole('button', { name: 'Yuborish', exact: true }).click();
    await other.getByRole('button', { name: 'So‘nggi xabarni imo-ishorada ko‘rish' }).click();
    const video = other.getByLabel('Xabarning imo-ishoradagi tarjimasi');
    await expect(video).toBeVisible();
    await expect.poll(() => video.evaluate((el) => (el as HTMLVideoElement).videoWidth)).toBe(64);
    await other.getByRole('button', { name: 'Xona sozlamalari' }).click();
    await other.getByRole('checkbox', { name: 'Tekshirilgan ishora videosi' }).check();
    await other.getByRole('button', { name: 'Saqlash', exact: true }).click();
    await other.reload();
    await expect(video).toBeVisible();
    expect(await video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);
    await page.getByRole('button', { name: 'Tahrirlash: Sinov gapi.' }).click();
    await page.getByLabel('Xabarni tahrirlash').fill('Boshqa gap.');
    await page.getByRole('button', { name: 'Tahrirni saqlash' }).click();
    await expect(video).toHaveCount(0);
    await expect(
      other
        .getByRole('status')
        .filter({ hasText: 'Bu gap uchun tekshirilgan video hozircha yo‘q.' }),
    ).toBeVisible();
  } finally {
    await receiver.close();
    await app.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test('a second room cannot take the first call, and original audio is a recipient choice', async ({
  page,
  context,
  browser,
}) => {
  const cfg = configuration({ DATABASE_PATH: ':memory:' });
  const { app } = await buildApp(cfg);
  cfg.origin = await app.listen({ host: '127.0.0.1', port: 0 });
  await create(page, cfg.origin);
  const { other, ctx } = await join(page, browser);
  try {
    for (const tab of [page, other])
      await tab.getByRole('button', { name: 'Qo‘ng‘iroqqa kirish' }).click();
    await page.getByRole('button', { name: 'Kamera', exact: true }).click();
    const remote = other.locator('video[aria-label="Mezbon"]');
    await expect(remote).toBeVisible();
    expect(await remote.evaluate((v: HTMLVideoElement) => v.muted)).toBe(true);
    await other.getByRole('button', { name: 'Xona sozlamalari' }).click();
    await other.getByLabel('Suhbatdoshning asl ovozi').check();
    await other.getByRole('button', { name: 'Saqlash', exact: true }).click();
    await expect.poll(() => remote.evaluate((v: HTMLVideoElement) => v.muted)).toBe(false);
    const second = await context.newPage();
    await second.goto(cfg.origin);
    await expect(second.getByRole('heading', { name: 'Suhbatlarim' })).toBeVisible();
    await second.getByRole('button', { name: 'Suhbatni boshlash' }).click();
    await second.getByLabel('Xona nomi').fill('Other room');
    await second.getByRole('button', { name: 'Xonani yaratish' }).click();
    await second.getByRole('button', { name: 'Qo‘ng‘iroqqa kirish' }).click();
    await expect(second.getByRole('alert')).toContainText('boshqa oynada');
    await second.getByLabel('Xabaringiz').fill('Still writing');
    await second.getByLabel('Xabaringiz').press('Control+Enter');
    await expect(second.getByRole('log')).toContainText('Still writing');
    await expect(page.getByRole('button', { name: 'Kamera', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  } finally {
    await ctx.close();
    await app.close();
  }
});
test('reconnect waits for an authorized snapshot, replays history silently and reads only the next new message', async ({
  page,
  browser,
}) => {
  const cfg = configuration({ DATABASE_PATH: ':memory:' });
  const { app } = await buildApp(cfg);
  cfg.origin = await app.listen({ host: '127.0.0.1', port: 0 });
  await create(page, cfg.origin);
  const { other, ctx } = await join(page, browser);
  const spoken: string[] = [];
  try {
    await other.route('**/capabilities', (r) =>
      r.fulfill({
        json: { messageProtocol: 2, calls: true, transcription: false, synthesis: true },
      }),
    );
    await other.route('**/messages/*/voice', (r) => {
      spoken.push(r.request().url());
      return r.fulfill({ status: 503, json: { error: 'speech_unavailable' } });
    });
    await other.addInitScript(() => {
      const Native = WebSocket;
      window.WebSocket = class extends Native {
        constructor(url: string | URL, protocols?: string | string[]) {
          super(url, protocols);
          window.addEventListener('lab-drop', () => this.close(), { once: true });
        }
      };
    });
    await other.reload();
    await other.getByRole('button', { name: 'Xona sozlamalari' }).click();
    await other.getByLabel('Ovozli o‘qish', { exact: true }).check();
    await other.getByLabel('Matnni ovoz chiqarish uchun yuborishga roziman').check();
    await other.getByLabel('Boshqalarning yangi xabarlarini ovozli o‘qish').check();
    await other.getByRole('button', { name: 'Saqlash', exact: true }).click();
    await expect(other.getByRole('dialog')).toHaveCount(0);
    await expect(other.getByText('Ulangan', { exact: false })).toBeVisible();
    await ctx.setOffline(true);
    await other.evaluate(() => window.dispatchEvent(new Event('lab-drop')));
    await expect(other.getByText('Qayta ulanmoqda', { exact: false })).toBeVisible();
    for (const line of ['Tarix bir', 'Tarix ikki', 'Tarix uch']) {
      await page.getByLabel('Xabaringiz').fill(line);
      await page.getByLabel('Xabaringiz').press('Control+Enter');
      await expect(page.getByRole('log')).toContainText(line);
    }
    await page.getByRole('button', { name: 'Tahrirlash: Tarix bir' }).click();
    await page.getByLabel('Xabarni tahrirlash').fill('Yangilangan');
    await page.getByRole('button', { name: 'Tahrirni saqlash' }).click();
    const delay = Promise.withResolvers<void>();
    await other.route(/\/api\/v1\/rooms\/[\w-]+$/, async (r) => {
      await delay.promise;
      await r.continue();
    });
    await ctx.setOffline(false);
    try {
      await expect(other.getByText('Tarix yangilanmoqda', { exact: false })).toBeVisible();
      expect(spoken).toHaveLength(0);
    } finally {
      delay.resolve();
    }
    await expect(other.getByRole('log')).toContainText('Yangilangan');
    await expect(
      other.locator('[aria-live="polite"]').filter({ hasText: 'Tarix ikki' }),
    ).toHaveCount(0);
    await page.getByLabel('Xabaringiz').fill('Yangi xabar');
    await page.getByLabel('Xabaringiz').press('Control+Enter');
    await expect(other.getByRole('log')).toContainText('Yangi xabar');
    await expect.poll(() => spoken.length).toBe(1);
    const last = await other.evaluate(async () => {
      const r = await (
        await fetch('/api/v1' + location.pathname.replace('/room/', '/rooms/'))
      ).json();
      return r.messages.at(-1).id;
    });
    expect(spoken[0]).toContain('/' + last + '/voice');
  } finally {
    await ctx.close();
    await app.close();
  }
});

test('a missing send response can be checked without sending the next draft', async ({ page }) => {
  const cfg = configuration({ DATABASE_PATH: ':memory:' });
  const { app } = await buildApp(cfg);
  cfg.origin = await app.listen({ host: '127.0.0.1', port: 0 });
  try {
    await create(page, cfg.origin);
    const held = Promise.withResolvers<void>(),
      drop = Promise.withResolvers<void>();
    await page.route(
      '**/rooms/*/messages',
      async (r) => {
        const res = await r.fetch();
        if (!res.ok()) throw Error('fixture');
        held.resolve();
        await drop.promise;
        await r.abort('failed');
      },
      { times: 1 },
    );
    const input = page.getByLabel('Xabaringiz');
    await input.fill('Birinchi');
    await input.press('Control+Enter');
    await held.promise;
    await input.fill('Keyingisi');
    drop.resolve();
    await page.getByRole('button', { name: 'Yuborilganini tekshirish' }).click();
    await expect(input).toHaveValue('Keyingisi');
    await expect(page.getByRole('log').locator('li')).toHaveCount(1);
    await expect(page.getByRole('log')).not.toContainText('Keyingisi');
    await page.getByRole('button', { name: 'Yuborish', exact: true }).click();
    await expect(page.getByRole('log').locator('li')).toHaveCount(2);
  } finally {
    await app.close();
  }
});
