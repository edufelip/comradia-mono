import { expect, type Page, test } from '@playwright/test';
import { completeOnboarding } from './support/onboarding';
import { setPilotAccess, signUpWithPhone, submitPhone, uidForPhone } from './support/firebase';

async function restricted(page: Page) {
  await expect(page.getByTestId('pilot-restricted')).toBeVisible();
  await expect(page.getByTestId('pilot-sign-out')).toBeVisible();
  await expect(page.getByTestId('onboarding-name')).toBeHidden();
}

async function admitted(page: Page) {
  await expect(page.getByTestId('onboarding-name')).toBeVisible();
  await expect(page.getByTestId('pilot-restricted')).toBeHidden();
}

test('pending account stays restricted and can cancel deletion', async ({ page }) => {
  await submitPhone(page);
  await restricted(page);
  await page.getByTestId('pilot-delete').click();
  await expect(page.getByTestId('pilot-delete-confirm')).toBeVisible();
  await page.getByTestId('pilot-delete-cancel').click();
  await expect(page.getByTestId('pilot-delete-confirm')).toBeHidden();
  await restricted(page);
});

test('admission unlocks onboarding without another sign-in', async ({ page }) => {
  const phone = await submitPhone(page);
  await restricted(page);
  await setPilotAccess(await uidForPhone(phone));
  await admitted(page);
});

test('live revocation removes onboarding', async ({ page }) => {
  const phone = await signUpWithPhone(page);
  await admitted(page);
  await page.getByTestId('onboarding-name').fill('Private draft');
  await setPilotAccess(await uidForPhone(phone), false);
  await restricted(page);
  await setPilotAccess(await uidForPhone(phone));
  await admitted(page);
  await expect(page.getByTestId('onboarding-name')).toHaveValue('');
});

test('restart checks access revoked while the app was closed', async ({ page }) => {
  const phone = await signUpWithPhone(page);
  await admitted(page);
  await page.goto('about:blank');
  await setPilotAccess(await uidForPhone(phone), false);
  await page.goto('/vibe');
  await restricted(page);
});

test('access expires without a second Firestore write', async ({ page }) => {
  await page.clock.install();
  await signUpWithPhone(page);
  await admitted(page);
  await page.clock.fastForward(3_601_000);
  await restricted(page);
});

test('switching accounts keeps admission scoped to the granted phone', async ({ page }) => {
  const first = await submitPhone(page);
  await restricted(page);
  await page.getByTestId('pilot-sign-out').click();
  await expect(page.getByTestId('welcome-cta-start')).toBeVisible();
  await setPilotAccess(await uidForPhone(first));

  await submitPhone(page);
  await restricted(page);
  await page.getByTestId('pilot-sign-out').click();
  await expect(page.getByTestId('welcome-cta-start')).toBeVisible();

  // Sign back in without writing another grant.
  await submitPhone(page, first.slice(3));
  await admitted(page);
});

test('an active member loses the deck and cannot reopen a protected URL', async ({ page }) => {
  const phone = await signUpWithPhone(page);
  await completeOnboarding(page);
  const uid = await uidForPhone(phone);
  await setPilotAccess(uid, false);
  await restricted(page);
  await expect(page.getByTestId('discover-screen')).toHaveCount(0);
  await page.goto('/profile');
  await restricted(page);
  await expect(page.getByTestId('profile-edit')).toHaveCount(0);
  await setPilotAccess(uid);
  await expect(page.getByTestId('profile-edit')).toBeVisible();
});

test('a pending participant may remove their own emulator sign-in', async ({ page }) => {
  await submitPhone(page);
  await restricted(page);
  await page.getByTestId('pilot-delete').click();
  await page.getByTestId('pilot-delete-confirm').click();
  await expect(page.getByTestId('welcome-cta-start')).toBeVisible();
});
