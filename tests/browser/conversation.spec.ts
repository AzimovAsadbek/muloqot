import { test, expect, type Browser, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

async function create(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Xona yaratish', exact: true }).click();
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
    await other.getByRole('button', { name: 'Tahrirlash: Rahmat!' }).click();
    await other.getByLabel('Xabarni tahrirlash').fill('Katta rahmat!');
    await other.getByRole('button', { name: 'Tahrirni saqlash' }).click();
    await expect(log.getByText('Katta rahmat!')).toBeVisible();
    await other.getByRole('button', { name: 'Xona sozlamalari' }).click();
    await other.getByLabel('Katta yozuv').check();
    await other.getByRole('button', { name: 'Saqlash', exact: true }).click();
    await expect(other.locator('main')).toHaveClass(/large/);
    await expect(page.locator('main')).not.toHaveClass(/large/);
    await other.reload();
    await expect(other.locator('main')).toHaveClass(/large/);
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
  await accessible(page);
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Asosiy mazmunga o‘tish' })).toBeFocused();
  const createBtn = page.getByRole('button', { name: 'Xona yaratish', exact: true });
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
test('Uzbek playback and microphone captions cross the consent-checked API', async ({ page }) => {
  test.skip(
    !process.env.TEST_SPEECH_URL,
    'Set TEST_SPEECH_URL to run against the private speech worker.',
  );
  await create(page);
  await page.getByRole('button', { name: 'Subtitrni boshlash' }).click();
  await page.getByLabel('Ovoz va matnni nutq xizmatida qayta ishlashga roziman').check();
  await page.getByRole('button', { name: 'Saqlash', exact: true }).click();
  // Replace only the physical microphone with audio generated by the actual Uzbek voice.
  await page.evaluate(async () => {
    const id = location.pathname.split('/').pop();
    const response = await fetch('/api/v1/rooms/' + id + '/speech/synthesize', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: 'Salom. Bugun havo yaxshi.', rate: 1 }),
    });
    if (!response.ok || !response.headers.get('content-type')?.includes('audio/wav'))
      throw new Error('Synthesis failed');
    const wav = await response.arrayBuffer();
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
      value: async () => {
        const ctx = new AudioContext(),
          destination = ctx.createMediaStreamDestination(),
          source = ctx.createBufferSource();
        source.buffer = await ctx.decodeAudioData(wav.slice(0));
        source.connect(destination);
        await ctx.resume();
        source.start(ctx.currentTime + 0.6);
        return destination.stream;
      },
    });
  });
  const recognition = page.waitForResponse((r) => r.url().endsWith('/speech/transcribe'));
  await page.getByRole('button', { name: 'Subtitrni boshlash' }).click();
  const result = await recognition;
  expect(result.ok()).toBe(true);
  const transcript = await result.json();
  expect(transcript.text.length).toBeGreaterThan(0);
  if (transcript.confidence === null || transcript.confidence < 0.78) {
    await expect(page.getByRole('log')).not.toContainText(transcript.text);
    await page.getByLabel('Subtitrni tekshiring').fill('Salom. Bugun havo yaxshi.');
    await page.getByRole('button', { name: 'Subtitrni yuborish' }).click();
    await expect(page.getByRole('log')).toContainText('Salom. Bugun havo yaxshi.');
  } else await expect(page.getByRole('log')).toContainText(transcript.text);
});
