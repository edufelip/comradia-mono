import { test, expect } from '@playwright/test';
for (const width of [320, 390, 1024])
  test('closed static page ' + width, async ({ page }) => {
    const requests: string[] = [];
    page.on('request', (req) => {
      if (req.method() !== 'GET' || !req.url().startsWith('http://127.0.0.1:8599/'))
        requests.push(req.method());
    });
    await page.setViewportSize({ width, height: 700 });
    await page.goto('http://127.0.0.1:8599/');
    await expect(page.getByText('Inscrições fechadas.')).toBeVisible();
    await expect(page.locator('script,form,input,iframe')).toHaveCount(0);
    await page.getByText('Qual é a primeira parada?', { exact: false }).click();
    await expect(page.getByText(/A banca de discos/)).toBeVisible();
    await page.getByText('Divide um pastel comigo?', { exact: false }).click();
    await expect(page.getByText(/provar o de jaca/)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    expect(requests.length).toBe(0);
  });
