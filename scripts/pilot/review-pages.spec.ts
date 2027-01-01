import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

const root = process.env.REVIEW_DIR;
if (!root) throw new Error('Run the private review generator and set REVIEW_DIR first');
const origin = 'https://review.example';
const pages = ['support', 'delete-account', 'child-safety', 'privacy', 'terms'];

for (const width of [320, 1024]) {
  for (const slug of pages) {
    test(width + ' review ' + slug, async ({ page }) => {
      await page.setViewportSize({ width, height: width === 320 ? 568 : 844 });
      await page.route('**/*', (route) => {
        const url = new URL(route.request().url());
        const file = url.pathname.slice(1);
        const type = pages.some((name) => name + '.html' === file)
          ? 'text/html; charset=utf-8'
          : file === 'styles.css'
            ? 'text/css'
            : /^fonts\/Geist_(400Regular|500Medium|700Bold)\.ttf$/.test(file)
              ? 'font/ttf'
              : null;
        if (url.origin !== origin || !type) return route.abort();
        return route.fulfill({
          body: readFileSync(join(root!, file)),
          contentType: type,
          status: 200,
        });
      });
      await page.goto(origin + '/' + slug + '.html');
      await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
      await expect(page.locator('.notice')).toContainText('Rascunho');
      await expect(page.locator('nav a')).toHaveCount(5);
      await page.evaluate(() => document.fonts.ready.then(() => true));
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      );
      // Always change documents and let Firefox finish replacing the old frame.
      const target = slug === 'support' ? 'delete-account' : 'support';
      await page.locator('nav a[href="' + target + '.html"]').click();
      await page.waitForURL(origin + '/' + target + '.html');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(
        target === 'support' ? 'Como podemos ajudar?' : 'Excluir minha conta',
      );
    });
  }
}
