// Measure the local display after the shared page is loaded. Supply a loopback preview.
import assert from 'node:assert/strict';
import { chromium, firefox, webkit } from 'playwright';

declare global {
  interface Window {
    displayMeasurement: Promise<number>;
  }
}

const origin = new URL(process.argv[2] || 'http://127.0.0.1:3000');
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(origin.hostname));
for (const [engine, type] of Object.entries({ chromium, firefox, webkit })) {
  const browser = await type.launch({ args: [] });
  try {
    for (const offline of [false, true]) {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
      try {
        const page = await ctx.newPage();
        await page.goto(new URL('/yonma-yon', origin).href);
        await page.evaluate(() => document.fonts.ready);
        await ctx.setOffline(offline);
        const times = [];
        for (let i = 0; i < 30; i++) {
          const sentence = 'Sinov ' + (i + 1);
          await page.getByLabel('Nima demoqchisiz?').fill(sentence);
          const show = page.getByRole('button', { name: 'Katta qilib ko‘rsatish' });
          await show.evaluate((button, text) => {
            window.displayMeasurement = new Promise((resolve, reject) => {
              button.addEventListener(
                'click',
                () => {
                  const start = performance.now();
                  requestAnimationFrame(() =>
                    requestAnimationFrame(() => {
                      const heading = document.querySelector('h2.presented-line');
                      if (heading?.textContent !== text || !heading.getBoundingClientRect().height)
                        return reject(new Error('Confirmed text missing from layout'));
                      resolve(performance.now() - start);
                    }),
                  );
                },
                { once: true },
              );
            });
          }, sentence);
          await show.click();
          times.push(await page.evaluate(() => window.displayMeasurement));
          await page.getByRole('button', { name: 'Javob berish' }).click();
        }
        times.sort((a, b) => a - b);
        console.log(
          JSON.stringify({
            engine,
            offline,
            attempts: times.length,
            p50Ms: Math.round(times[14]),
            p95Ms: Math.round(times[28]),
            maxMs: Math.round(times[29]),
          }),
        );
      } finally {
        await ctx.close();
      }
    }
  } finally {
    await browser.close();
  }
}
