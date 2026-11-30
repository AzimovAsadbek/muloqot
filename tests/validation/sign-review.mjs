import { chromium, expect } from '@playwright/test';
import { resolve } from 'node:path';
import process from 'node:process';
import { log } from 'node:console';
import { pathToFileURL } from 'node:url';

const file = process.argv[2];
if (!file) throw new Error('Pass the private generated review.html path');
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const network = [];
  page.on('request', (req) => {
    if (/^https?:/.test(req.url())) network.push(req.url());
  });
  await page.goto(pathToFileURL(resolve(file)).href);
  await expect(page.locator('#recording option')).toHaveCount(12);
  await expect
    .poll(() => page.locator('#recognition').evaluate((v) => v.videoWidth))
    .toBeGreaterThan(0);
  await expect(page.locator('#verdict')).toContainText('boshqa gapni');
  await page.getByRole('button', { name: 'Videoni topish' }).click();
  const video = page.locator('#generation');
  await expect(video).toBeVisible();
  await video.evaluate(async (v) => {
    v.muted = true;
    await v.play();
  });
  await expect.poll(() => video.evaluate((v) => v.currentTime)).toBeGreaterThan(0);
  await page.locator('#sentence').fill('Bu gap korpusda mavjud emas.');
  await page.locator('#sentence').press('Enter');
  await expect(page.getByRole('status')).toContainText('mos video yo‘q');
  await expect(video).toBeHidden();
  expect(network).toEqual([]);
  log(
    '12 recordings available; actual video played; incorrect and unknown results labeled; offline.',
  );
} finally {
  await browser.close();
}
