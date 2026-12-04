import { expect, test, type Page, webkit, firefox } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { buildApp } from '../../apps/api/src/app.ts';
import { configuration } from '../../apps/api/src/config.ts';

async function say(page: Page, line: string) {
  await page.getByLabel('Nima demoqchisiz?').fill(line);
  await page.getByRole('button', { name: 'Katta qilib ko‘rsatish' }).click();
  await expect(page.getByRole('heading', { name: line, exact: true })).toBeVisible();
}
test('the opt-in offline package cold-starts in a new tab and retains only public assets', async ({
  page,
  context,
  baseURL,
}) => {
  await page.goto('/yonma-yon');
  expect(await page.evaluate(() => caches.keys())).toEqual([]);
  const privateLine = 'Old conversation fixture 112';
  await page.getByLabel('Nima demoqchisiz?').fill(privateLine);
  await page.getByText('Internetsiz foydalanish', { exact: true }).click();
  await page.getByRole('button', { name: 'Oflayn paketni saqlash' }).click();
  await expect(page.getByText('Oflayn paket tayyor.', { exact: true })).toBeVisible();
  const stored = await page.evaluate(async () => {
    const [cacheName] = await caches.keys(),
      cache = await caches.open(cacheName);
    return (await cache.keys()).map((r) => new URL(r.url).pathname);
  });
  expect(stored.length).toBeGreaterThan(4);
  expect(
    stored.every((p) =>
      /^\/(encounter-[a-f0-9]+\.html$|assets\/|fonts\/|brand\/|site\.webmanifest$|favicon\.ico$)/.test(
        p,
      ),
    ),
  ).toBe(true);
  const roomURL = baseURL + '/room/11111111-1111-1111-1111-111111111111';
  expect(
    await page.evaluate(
      (url) => navigator.serviceWorker.getRegistration(url).then(Boolean),
      roomURL,
    ),
  ).toBe(false);
  await page.close();
  await context.setOffline(true);
  const cold = await context.newPage();
  await cold.goto(baseURL + '/yonma-yon');
  await expect(cold.getByLabel('Nima demoqchisiz?')).toHaveValue('');
  await expect(cold.getByText(privateLine)).toHaveCount(0);
  await say(cold, 'Internetsiz savol');
  await cold.getByRole('button', { name: 'Javob berish' }).click();
  await say(cold, 'Internetsiz javob');
  await expect(cold.getByRole('button', { name: 'Ovoz chiqarib o‘qish' })).toBeDisabled();
  expect(
    await cold.evaluate(() =>
      fetch('/api/v1/session').then(
        () => true,
        () => false,
      ),
    ),
  ).toBe(false);
  await cold.getByText('Internetsiz foydalanish', { exact: true }).click();
  await cold.getByRole('button', { name: 'Oflayn paketni o‘chirish' }).click();
  await expect.poll(() => cold.evaluate(() => caches.keys())).toEqual([]);
  await cold.close();
  const unprepared = await context.newPage();
  await expect(unprepared.goto(baseURL + '/yonma-yon')).rejects.toThrow();
});

test('a damaged offline asset leaves no partial installation and can be retried', async ({
  page,
  context,
}) => {
  const cfg = configuration({ DATABASE_PATH: ':memory:' });
  const { app } = await buildApp(cfg);
  let damaged = true;
  app.addHook('onRequest', async (req, reply) => {
    if (damaged && req.url === '/brand/icon-512.png')
      return reply.type('image/png').send('fixture');
  });
  cfg.origin = await app.listen({ host: '127.0.0.1', port: 0 });
  try {
    await page.addInitScript(() =>
      Object.defineProperty(navigator, 'onLine', { get: () => false }),
    );
    await page.goto(cfg.origin + '/yonma-yon');
    await page.getByText('Internetsiz foydalanish', { exact: true }).click();
    const save = page.getByRole('button', { name: 'Oflayn paketni saqlash' });
    await test.step('Reject the damaged asset and discard the incomplete cache', async () => {
      await save.click();
      await expect(page.getByText('Paketni o‘zgartirib bo‘lmadi. Qayta urining.')).toBeVisible();
      expect(await page.evaluate(() => caches.keys())).toEqual([]);
    });
    await test.step('Install a fresh complete package on the same page', async () => {
      damaged = false;
      await save.click();
      await expect(page.getByText('Oflayn paket tayyor.')).toBeVisible();
    });
  } finally {
    await test.step('Close the browser and its service worker before stopping their origin', async () => {
      await context.close();
      await app.close();
    });
  }
});
test('an offline network hint allows an explicit private check of a reachable voice server', async ({
  page,
  context,
  baseURL,
}) => {
  await context.addCookies([{ name: 'fixture', value: 'private', url: baseURL! }]);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'onLine', { get: () => false });
    navigator.mediaDevices.getUserMedia = async () => {
      document.documentElement.dataset.unexpectedMic = 'true';
      throw Error('unexpected capture');
    };
  });
  let checks = 0;
  const apiRequests: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/api/v1/')) apiRequests.push(r.method());
  });
  await page.route('**/healthz', async (route) => {
    const request = route.request();
    expect(request.method()).toBe('GET');
    expect(request.postData()).toBeNull();
    expect((await request.allHeaders()).cookie).toBeUndefined();
    if (++checks === 1) await route.abort();
    else await route.continue();
  });
  await page.goto('/yonma-yon');
  await page.getByLabel('Nima demoqchisiz?').fill('Mening qoralamam');
  const mic = page.getByRole('button', { name: 'Gapni matnga olish' });
  await expect(mic).toBeDisabled();
  const retry = page.getByRole('button', { name: 'Server bilan aloqani tekshirish' });
  expect(checks).toBe(0);
  await retry.click();
  await expect(
    page.getByText('Serverga ulanib bo‘lmadi. Yozishda davom etishingiz mumkin.'),
  ).toBeVisible();
  await expect(mic).toBeDisabled();
  await retry.click();
  await expect(mic).toBeEnabled();
  await expect(page.getByLabel('Nima demoqchisiz?')).toHaveValue('Mening qoralamam');
  await expect(page.locator('html')).not.toHaveAttribute('data-unexpected-mic', 'true');
  expect(apiRequests).toEqual([]);
  expect(checks).toBe(2);
});
test('one shared phone exchanges a ticket time offline without any session, microphone or network content', async ({
  page,
  context,
}) => {
  const requests: string[] = [],
    sockets: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/api/')) requests.push(r.url());
  });
  page.on('websocket', (s) => sockets.push(s.url()));
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      document.body.dataset.unexpectedCapture = 'true';
      throw Error('fixture');
    };
  });
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto('/yonma-yon');
  await expect(page.getByLabel('Nima demoqchisiz?')).toBeFocused();
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Suhbatni tushuntirish' }).click();
  await expect(page.getByLabel('Nima demoqchisiz?')).toHaveValue(
    'Men telefon orqali javob beraman. Siz gapirishingiz yoki yozishingiz mumkin.',
  );
  await page.getByRole('button', { name: 'Bir dona chipta, iltimos.' }).click();
  await page.getByRole('button', { name: 'Katta qilib ko‘rsatish' }).click();
  await expect(page.getByRole('heading', { name: 'Bir dona chipta, iltimos.' })).toBeFocused();
  await page.getByRole('button', { name: 'Javob berish' }).click();
  await say(page, 'Soat 11:00.');
  await expect(page.getByText('Bir dona chipta, iltimos.')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Ovoz chiqarib o‘qish' })).toBeDisabled();
  await page.setViewportSize({ width: 740, height: 320 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(
    (
      await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze()
    ).violations.map((v) => v.id),
  ).toEqual([]);
  await context.setOffline(false);
  await page.reload();
  await expect(page.getByLabel('Nima demoqchisiz?')).toHaveValue('');
  await expect(page.getByText('Soat 11:00.')).toHaveCount(0);
  expect(requests).toEqual([]);
  expect(sockets).toEqual([]);
  expect(await page.locator('body').getAttribute('data-unexpected-capture')).toBeNull();
});
test('shared handover erases content, a personal foreground return waits for an explicit action', async ({
  page,
}) => {
  const hide = async () =>
    page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        get: () => 'hidden',
      });
      document.dispatchEvent(new Event('visibilitychange'));
    });
  await page.goto('/');
  await page.getByRole('button', { name: 'Yonma-yon suhbat' }).click();
  await say(page, 'Shared fixture');
  await hide();
  await expect(page.getByText('Shared fixture')).toHaveCount(0);
  await page.reload();
  await page.getByLabel('Shaxsiy telefon.', { exact: false }).check();
  await say(page, 'Personal fixture');
  await hide();
  await expect(page.getByText('Personal fixture')).toHaveCount(0);
  await page.getByRole('button', { name: 'Suhbatni davom ettirish' }).click();
  await expect(page.getByRole('heading', { name: 'Personal fixture' })).toBeVisible();
  await page.evaluate(() =>
    window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })),
  );
  await page.evaluate(() =>
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })),
  );
  await expect(page.getByText('Personal fixture')).toHaveCount(0);
  await say(page, 'Last fixture');
  await page.getByRole('button', { name: 'Yashirish', exact: true }).click();
  await expect(page.getByText('Last fixture')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Suhbatni davom ettirish' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Last fixture' })).toBeFocused();
  await page.getByRole('button', { name: 'Suhbatni yakunlash' }).click();
  await expect(page.getByText('Last fixture')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { name: 'Last fixture' })).toBeFocused();
  await page.getByRole('button', { name: 'Suhbatni yakunlash' }).click();
  await page.getByRole('button', { name: 'Tozalash va chiqish' }).click();
  await page.goBack();
  await expect(page.getByText('Last fixture')).toHaveCount(0);
  await expect(page.getByLabel('Nima demoqchisiz?')).toHaveValue('');
});
test('local voice requires each new speaker, pauses capture for review and discards late results', async ({
  page,
}) => {
  const work: string[] = [];
  const held = Promise.withResolvers<void>(),
    release = Promise.withResolvers<void>();
  let delay = false;
  const worker = createServer(async (req, res) => {
    for await (const chunk of req) void chunk;
    work.push(req.url!);
    if (delay) {
      held.resolve();
      await release.promise;
    }
    res.end(JSON.stringify({ text: 'Soat 10:00.', confidence: 1 }));
  });
  worker.listen(0, '127.0.0.1');
  await once(worker, 'listening');
  const addr = worker.address();
  if (!addr || typeof addr === 'string') throw Error('fixture');
  const cfg = configuration({
    DATABASE_PATH: ':memory:',
    SPEECH_URL: 'http://127.0.0.1:' + addr.port,
  });
  const { app } = await buildApp(cfg);
  cfg.origin = await app.listen({ host: '127.0.0.1', port: 0 });
  try {
    await page.addInitScript(() => {
      navigator.mediaDevices.getUserMedia = async () => {
        const stream = new AudioContext().createMediaStreamDestination().stream;
        document.addEventListener(
          'state',
          () => (document.body.dataset.track = stream.getAudioTracks()[0].readyState),
        );
        return stream;
      };
      const Native = window.AudioWorkletNode;
      window.AudioWorkletNode = class extends Native {
        constructor(c: BaseAudioContext, n: string, o?: AudioWorkletNodeOptions) {
          super(c, n, o);
          window.addEventListener(
            'fixture-line',
            () =>
              this.port.dispatchEvent(new MessageEvent('message', { data: new ArrayBuffer(3200) })),
            { once: true },
          );
        }
      };
    });
    await page.goto(cfg.origin + '/yonma-yon');
    await page.getByRole('button', { name: 'Gapni matnga olish' }).click();
    await page.getByRole('button', { name: 'Bekor qilish' }).click();
    expect(work).toEqual([]);
    await page.getByRole('button', { name: 'Gapni matnga olish' }).click();
    await page.getByRole('button', { name: 'Roziman, mikrofonni yoqish' }).click();
    await expect(page.getByRole('status')).toHaveText('Mikrofon tinglamoqda.');
    await page.getByRole('button', { name: 'Suhbatni yakunlash' }).click();
    await page.evaluate(() => document.dispatchEvent(new Event('state')));
    await expect(page.locator('body')).toHaveAttribute('data-track', 'ended');
    await page.keyboard.press('Escape');
    await expect(page.getByLabel('Nima demoqchisiz?')).toBeFocused();
    expect(work).toEqual([]);
    const speak = async () => {
      await page.getByRole('button', { name: 'Gapni matnga olish' }).click();
      await page.getByRole('button', { name: 'Roziman, mikrofonni yoqish' }).click();
      await expect(page.getByRole('status')).toHaveText('Mikrofon tinglamoqda.');
      await page.evaluate(() => window.dispatchEvent(new Event('fixture-line')));
    };
    await speak();
    const review = page.getByLabel('So‘zlovchi matnni tekshirsin');
    await expect(review).toHaveValue('Soat 10:00.');
    await page.evaluate(() => document.dispatchEvent(new Event('state')));
    await expect(page.locator('body')).toHaveAttribute('data-track', 'ended');
    await expect(page.getByRole('heading', { name: 'Soat 10:00.' })).toHaveCount(0);
    await review.fill('Soat 11:00.');
    await page.getByRole('button', { name: 'Muallif tasdiqladi, ko‘rsatish' }).click();
    await expect(page.getByRole('heading', { name: 'Soat 11:00.' })).toBeVisible();
    await page.getByRole('button', { name: 'Ovoz chiqarib o‘qish' }).click();
    await page.getByRole('button', { name: 'Bekor qilish' }).click();
    await page.getByRole('button', { name: 'Javob berish' }).click();
    delay = true;
    await speak();
    await held.promise;
    await page.getByLabel('Nima demoqchisiz?').fill('Qoladigan matn');
    release.resolve();
    await expect(page.getByLabel('Nima demoqchisiz?')).toHaveValue('Qoladigan matn');
    await say(page, 'Qoladigan matn');
    await expect(page.getByLabel('So‘zlovchi matnni tekshirsin')).toHaveCount(0);
    expect(work).toEqual(['/transcribe', '/transcribe']);
  } finally {
    release.resolve();
    await app.close();
    worker.closeAllConnections();
    await new Promise<void>((r) => worker.close(() => r()));
  }
});
for (const [engine, type] of Object.entries({ webkit, firefox }))
  test('one-device text exchange on ' + engine, async ({ baseURL }) => {
    test.skip(
      process.env.EXTRA_BROWSERS !== '1',
      'Install optional browser engines to run this device-independent smoke test.',
    );
    // These text-only engines must not inherit Chromium's fake media device flags.
    const browser = await type.launch({ args: [], channel: undefined });
    try {
      const context = await browser.newContext();
      const page = await context.newPage();
      await page.goto(baseURL + '/yonma-yon');
      await page.getByText('Internetsiz foydalanish', { exact: true }).click();
      await page.getByRole('button', { name: 'Oflayn paketni saqlash' }).click();
      await expect(page.getByText('Oflayn paket tayyor.')).toBeVisible();
      await say(page, 'Soat 11:00.');
      await page.close();
      await context.setOffline(true);
      const next = await context.newPage();
      await next.goto(baseURL + '/yonma-yon');
      await expect(next.getByLabel('Nima demoqchisiz?')).toHaveValue('');
      await say(next, 'Narxi qancha?');
      await next.getByRole('button', { name: 'Javob berish' }).click();
      await say(next, 'Rahmat!');
    } finally {
      await browser.close();
    }
  });
test('another tab holding the microphone prevents shared-device read-aloud before any content is sent', async ({
  page,
  context,
}) => {
  const call = await context.newPage();
  await call.goto('/yonma-yon');
  await call.evaluate(async () => {
    const ready = Promise.withResolvers<void>();
    void navigator.locks.request('imkon-microphone', async () => {
      ready.resolve();
      await new Promise<void>(() => {});
    });
    await ready.promise;
  });
  let contentRequests = 0;
  page.on('request', (r) => {
    if (r.url().endsWith('/in-person/synthesize')) contentRequests++;
  });
  try {
    await page.goto('/yonma-yon');
    await say(page, 'Shaxsiy sinov');
    await page.getByRole('button', { name: 'Ovoz chiqarib o‘qish' }).click();
    await page.getByRole('button', { name: 'Roziman, shu gapni o‘qish' }).click();
    await expect(page.getByRole('alert')).toContainText('Mikrofon boshqa suhbatda');
    expect(contentRequests).toBe(0);
    await page.getByRole('button', { name: 'Javob berish' }).click();
    await say(page, 'Rahmat');
  } finally {
    await call.close();
  }
});
test('local read-aloud sends only the presented turn and stops before the next speaker', async ({
  page,
}) => {
  test.skip(!process.env.TEST_SPEECH_URL, 'Private speech worker required');
  const sent: string[] = [];
  page.on('request', (r) => {
    if (r.url().endsWith('/in-person/synthesize')) sent.push(r.postDataJSON().text);
  });
  await page.goto('/yonma-yon');
  await say(page, 'Salom. Bugun havo yaxshi.');
  await page.getByRole('button', { name: 'Ovoz chiqarib o‘qish' }).click();
  const audio = page.waitForResponse((r) => r.url().endsWith('/in-person/synthesize'));
  const approved = page.getByRole('button', { name: 'Roziman, shu gapni o‘qish' });
  await approved.dblclick();
  const res = await audio;
  expect(res.status()).toBe(200);
  expect((await res.body()).subarray(0, 4).toString()).toBe('RIFF');
  await page.getByRole('button', { name: 'Javob berish' }).click();
  await expect(page.getByLabel('Nima demoqchisiz?')).toHaveValue('');
  expect(sent).toEqual(['Salom. Bugun havo yaxshi.']);
});
test('dialog text has full contrast at first focus with motion, reduced motion and enlarged text', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto('/');
  for (const motion of ['no-preference', 'reduce'] as const) {
    await page.emulateMedia({ reducedMotion: motion });
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    const start = page.getByRole('button', { name: 'Suhbatni boshlash', exact: true });
    await start.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByLabel('Xona nomi')).toBeFocused();
    expect(await page.getByRole('dialog').evaluate((d) => getComputedStyle(d).opacity)).toBe('1');
    expect(
      (await new AxeBuilder({ page }).withRules(['color-contrast']).analyze()).violations,
    ).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(start).toBeFocused();
  }
});
