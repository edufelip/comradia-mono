import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

// All browser requests are intercepted. No live settings or real contact data.
const origin = 'https://pilot.example';
const directory = process.env.WEBSITE_DIR;
if (!directory) throw new Error('Point WEBSITE_DIR at apps/website');
const settings = {
  verified: true,
  noticeVersion: 'fixture-1',
  retentionDays: 7,
  endpoint: '/requests',
  policyUrl: '/privacy',
  withdrawalEmail: 'help@pilot.example',
};
const assets = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/styles.css', ['styles.css', 'text/css']],
  ['/pilot.mjs', ['pilot.mjs', 'text/javascript; charset=utf-8']],
]);
for (const weight of ['400Regular', '500Medium', '700Bold']) {
  const file = 'fonts/Geist_' + weight + '.ttf';
  assets.set('/' + file, [file, 'font/ttf']);
}

async function openSite(page: Page, width: number, responses: number[]) {
  const submissions: unknown[] = [];
  await page.setViewportSize({ width, height: width === 320 ? 568 : 844 });
  await page.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/requests') {
      submissions.push(JSON.parse(request.postData() || 'null'));
      const status = responses[submissions.length - 1] ?? 500;
      return route.fulfill({
        status,
        contentType: 'application/json',
        body: JSON.stringify({ accepted: status === 202 }),
      });
    }
    const asset = assets.get(url.pathname);
    if (!asset) return route.abort();
    const [file, contentType] = asset;
    const data = readFileSync(join(directory!, file));
    // Only the intercepted module gets synthetic config. Exercise the real canEnroll guard.
    const body =
      file === 'pilot.mjs' && responses.length
        ? data
            .toString()
            .replace(
              'if (typeof document',
              'Object.assign(pilot,' + JSON.stringify(settings) + ');\nif (typeof document',
            )
        : data;
    await route.fulfill({ status: 200, body, contentType });
  });
  await page.goto(origin + '/', { waitUntil: 'domcontentloaded' });
  await expect(page.locator(responses.length ? 'form' : '.early-access')).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => true));
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  return submissions;
}

const entry = { city: 'São Paulo', email: 'person@example.org', adult: true, consent: true };

async function fill(page: Page) {
  await page.locator('[name="city"]').fill(entry.city);
  await page.locator('[name="email"]').fill(entry.email);
  await page.locator('[name="adult"]').check();
  await page.locator('[name="consent"]').check();
}

for (const width of [320, 390, 1024]) {
  test(width + ' closed site keeps fictional replies local', async ({ page }) => {
    const sent = await openSite(page, width, []);
    await page.locator('summary').first().click();
    await expect(page.locator('details[open] p')).toBeVisible();
    await expect(page.locator('form')).toHaveCount(0);
    expect(sent).toEqual([]);
  });
  test(width + ' age and consent are required separately', async ({ page }) => {
    const sent = await openSite(page, width, [202]);
    await fill(page);
    for (const name of ['adult', 'consent']) {
      const box = page.locator('[name="' + name + '"]');
      await box.uncheck();
      await page.locator('form button').click();
      await expect(page.locator('form')).toBeVisible();
      await box.check();
    }
    expect(sent).toEqual([]);
  });
  test(width + ' temporary failure preserves answers and permits a retry', async ({ page }) => {
    const sent = await openSite(page, width, [503, 202]);
    await fill(page);
    const submit = page.locator('form button');
    await submit.click();
    const status = page.locator('[role="status"]');
    await expect(status).toContainText('Tente novamente');
    await expect(submit).toBeFocused();
    await submit.click();
    await expect(status).toContainText('Pedido recebido');
    await expect(status).toBeFocused();
    await expect(page.locator('form')).toHaveCount(0);
    expect(sent).toEqual([entry, entry]);
  });
  for (const code of [404, 409]) {
    test(width + ' stops submission after HTTP ' + code, async ({ page }) => {
      const sent = await openSite(page, width, [code]);
      await fill(page);
      await page.locator('form button').click();
      const status = page.locator('[role="status"]');
      await expect(status).toContainText(
        code === 404 ? 'Inscrições fechadas' : 'As condições mudaram',
      );
      await expect(status).toBeFocused();
      await expect(page.locator('form')).toHaveCount(0);
      const reload = page.locator('#pilot button[type="button"]');
      if (code === 409) {
        await reload.click();
        await expect(page.locator('form')).toBeVisible();
        await expect(page.locator('[name="consent"]')).not.toBeChecked();
      } else await expect(reload).toBeHidden();
      expect(sent).toEqual([entry]);
    });
  }
}
