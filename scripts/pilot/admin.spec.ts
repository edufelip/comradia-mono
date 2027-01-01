import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

// The fixture is built from tests/ops.fixture.tsx, never the live admin entry point.
const script = readFileSync('ops.js', 'utf8');
const styles = readFileSync('ops.css', 'utf8');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
async function open(page: Page, width: number) {
  await page.setViewportSize({ width, height: 720 });
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (url === 'https://admin.example/')
      return route.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><link rel="stylesheet" href="/ops.css"><div id="root"></div><script src="/ops.js"></script>',
      });
    if (url === 'https://admin.example/ops.js')
      return route.fulfill({ contentType: 'text/javascript', body: script });
    if (url === 'https://admin.example/ops.css')
      return route.fulfill({ contentType: 'text/css', body: styles });
    return route.abort();
  });
  await page.goto('https://admin.example/', { waitUntil: 'domcontentloaded' });
  await expect(button(page, 'Ledger')).toBeVisible();
}
async function fits(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}

for (const width of [320, 1024]) {
  test(width + ' changing member drops previous adjustment fields', async ({ page }) => {
    await open(page, width);
    await button(page, 'Ledger').click();
    const uid = page.getByLabel('Member UID');
    const amount = page.getByLabel('Signed amount');
    const reason = page.getByLabel('Adjustment reason');
    const pending = page.getByLabel('Pending adjustment ID');
    await uid.fill('user-a');
    await button(page, 'Look up ledger').click();
    await expect(page.getByText(/demo-a/)).toBeVisible();
    await amount.fill('40');
    await reason.fill('Correction for user A');
    await pending.fill('previous-request');
    await expect(button(page, 'Approve adjustment')).toBeEnabled();
    await uid.fill('user-a ');
    await expect(amount).toHaveValue('40');
    await uid.fill('user-b');
    await expect(page.getByText(/demo-a/)).toHaveCount(0);
    await expect(amount).toHaveValue('');
    await expect(reason).toHaveValue('');
    await expect(pending).toHaveValue('');
    await expect(button(page, 'Approve adjustment')).toBeDisabled();
    await expect(button(page, 'Request or apply adjustment')).toBeDisabled();
    await fits(page);
  });
  test(width + ' keeps the ledger inputs stable during a pending lookup', async ({ page }) => {
    await open(page, width);
    await button(page, 'Ledger').click();
    await page.getByLabel('Member UID').fill('waiting');
    await button(page, 'Look up ledger').click();
    await expect(page.getByText('Working…')).toBeVisible();
    for (const name of [
      'Member UID',
      'Signed amount',
      'Adjustment reason',
      'Pending adjustment ID',
    ]) {
      await expect(page.getByLabel(name)).toBeDisabled();
    }
    await expect(button(page, 'Rule sets')).toBeDisabled();
  });
  test(width + ' rules and simulation stay in sync and fit the viewport', async ({ page }) => {
    await open(page, width);
    await page.getByRole('combobox').selectOption('two');
    const field = page.getByLabel('Earn rules JSON');
    await expect(field).toBeVisible();
    await fits(page);
    await button(page, 'Simulator').click();
    await button(page, 'Replay the last 14 days').click();
    await expect(page.getByText('32 events replayed')).toBeVisible();
    await fits(page);
    await button(page, 'Rule sets').click();
    await field.fill('[');
    await expect(button(page, 'Save draft')).toBeDisabled();
    await button(page, 'Simulator').click();
    await expect(page.getByText('32 events replayed')).toHaveCount(0);
    await expect(button(page, 'Replay the last 14 days')).toBeDisabled();
  });
  test(width + ' each report shows only its own result', async ({ page }) => {
    await open(page, width);
    for (const [tab, action, text] of [
      ['Flags', 'Read flags', 'gam_redemption'],
      ['Liability', 'Calculate liability', 'outstanding'],
      ['Audit', 'Load audit history', 'fixture-event'],
    ]) {
      await button(page, tab).click();
      await expect(page.locator('pre')).toHaveCount(0);
      await button(page, action).click();
      await expect(page.locator('pre')).toContainText(text);
      await fits(page);
    }
  });
}
