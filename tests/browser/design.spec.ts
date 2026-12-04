import { expect, test } from '@playwright/test';
import { buildApp } from '../../apps/api/src/app.ts';
import { configuration } from '../../apps/api/src/config.ts';

let server: Awaited<ReturnType<typeof buildApp>>;
let origin: string;
test.beforeAll(async () => {
  const settings = configuration({ DATABASE_PATH: ':memory:' });
  server = await buildApp(settings);
  origin = settings.origin = await server.app.listen({ host: '127.0.0.1', port: 0 });
});
test.afterAll(async () => {
  await server?.app.close();
});

test('changing interface language preserves room content, draft and membership', async ({
  page,
}) => {
  await page.goto(origin);
  await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName(
    'Muloqot qilish uchun bir xil tilda gapirish shart emas.',
  );
  await page.getByLabel('Interfeys tili').selectOption('ru');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName(
    'Чтобы общаться, необязательно говорить на одном языке.',
  );
  await page.getByRole('button', { name: 'Начать разговор' }).click();
  await page.getByLabel('Название комнаты').fill('Salom!');
  await page.getByLabel('Ваше имя').fill('Shaxsiy');
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Создать комнату', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Salom!' })).toBeVisible();
  await page.getByLabel('Ваше сообщение').fill('Rahmat!');
  await page.getByRole('button', { name: 'Отправить', exact: true }).click();
  await expect(page.getByRole('log')).toContainText('Rahmat!');
  await page.getByLabel('Ваше сообщение').fill('Мой черновик');
  await page.getByLabel('Язык интерфейса').selectOption('en');
  await expect(page.getByLabel('Your message')).toHaveValue('Мой черновик');
  await expect(page.getByRole('log')).toContainText('Shaxsiy');
  await expect(page.getByRole('log')).toContainText('Rahmat!');
  await expect(page.getByRole('heading', { name: 'Salom!' })).toBeVisible();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('log')).toContainText('Rahmat!');
  await page.getByRole('button', { name: 'Room settings' }).click();
  await expect(page.getByLabel('Your name')).toHaveValue('Shaxsiy');
});

test('mobile navigation, privacy and invitation work from the keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto(origin);
  const menu = page.getByRole('button', { name: 'Menyu' });
  await menu.focus();
  await page.keyboard.press('Enter');
  await expect(menu).toHaveAttribute('aria-expanded', 'true');
  const privacy = page.getByRole('button', { name: 'Maxfiylik', exact: true });
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Imkoniyatlar' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(privacy).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: 'Maxfiylik' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(privacy).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toBeFocused();
  await expect(menu).toHaveAttribute('aria-expanded', 'false');
  const join = page.getByRole('button', { name: 'Taklif orqali kirish', exact: true });
  await join.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Taklif havolasi yoki kod')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(join).toBeFocused();
});
