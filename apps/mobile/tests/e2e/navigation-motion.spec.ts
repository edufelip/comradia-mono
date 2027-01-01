import { expect, test } from '@playwright/test';
import { gotoApp } from './support/app';
import { signUpWithPhone } from './support/firebase';
import { completeOnboarding } from './support/onboarding';

for (const reduced of [false, true]) {
  test('forward, state change and back with reduced motion ' + reduced, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
    await page.addInitScript(() => {
      const original = Element.prototype.animate;
      Element.prototype.animate = function (frames, opts) {
        const result = original.call(this, frames, opts);
        if (this.getAttribute('data-testid')?.startsWith('route-') && Array.isArray(frames)) {
          this.setAttribute('data-slide', String(frames[0].transform));
        }
        return result;
      };
    });
    await gotoApp(page);
    await page.getByTestId('welcome-cta-start').click();
    const field = page.getByTestId('register-phone-input');
    await field.fill('11987654321');
    const register = page.getByTestId('route-register');
    if (reduced) await expect(register).not.toHaveAttribute('data-slide', /.+/);
    else await expect(register).toHaveAttribute('data-slide', /^translateX\(\d/);
    await field.evaluate((node) => node.setAttribute('data-original', 'yes'));
    await page.getByTestId('register-switch-mode').click();
    await expect(page).toHaveURL(/mode=login/);
    await expect(field).toHaveAttribute('data-original', 'yes');
    await expect(field).toHaveValue('(11) 98765-4321');
    await page.getByTestId('register-back').click();
    await expect(page.getByTestId('welcome-cta-start')).toBeVisible();
    const welcome = page.getByTestId('route-welcome');
    if (reduced) await expect(welcome).not.toHaveAttribute('data-slide', /.+/);
    else await expect(welcome).toHaveAttribute('data-slide', /^translateX\(-/);
  });
}

test('all six tab directions settle and direct-entry Back has a destination', async ({ page }) => {
  test.setTimeout(90000);
  await signUpWithPhone(page);
  await completeOnboarding(page);
  for (const tab of ['Matches', 'Profile', 'Discover', 'Profile', 'Matches', 'Discover']) {
    const target = page.getByRole('tab', { name: tab });
    await target.click();
    await expect(target).toHaveAttribute('aria-selected', 'true');
    const screen = page.getByTestId(tab.toLowerCase() + '-screen');
    await expect(screen).toBeVisible();
    await expect.poll(async () => Math.abs((await screen.boundingBox())?.x ?? 999)).toBeLessThan(1);
  }
  // Interrupt an in-flight slide and reselect the destination. Neither action should stack routes.
  for (const tab of ['Profile', 'Matches', 'Profile', 'Profile']) {
    await page.getByRole('tab', { name: tab }).click();
  }
  await expect(page.getByRole('tab', { name: 'Profile' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('profile-edit')).toBeVisible();
  await expect
    .poll(async () => Math.abs((await page.getByTestId('profile-screen').boundingBox())?.x ?? 999))
    .toBeLessThan(1);
  await page.goto('/blocked');
  await page.getByTestId('blocked-back').click();
  await expect(page.getByTestId('profile-screen')).toBeVisible();
});
