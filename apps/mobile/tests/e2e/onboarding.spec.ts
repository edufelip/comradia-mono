import { expect, type Page, test } from '@playwright/test';
import { expectPathname } from './support/app';
import { signUpWithPhone, uniquePhone } from './support/firebase';
import { completeOnboarding, fillBasics, onboardingStep } from './support/onboarding';

// Same project and emulator as apps/firebase/firebase.json and services/backend/config.ts.
const FIRESTORE = 'http://127.0.0.1:8089';
const PROJECT = 'demo-comradia';
/** The emulator's admin token: rules are bypassed, so the test reads the raw documents. */
const ADMIN_HEADERS = { Authorization: 'Bearer owner' };

type FirestoreValue =
  | { stringValue: string }
  | { integerValue: string }
  | { doubleValue: number }
  | { booleanValue: boolean }
  | { nullValue: null }
  | { arrayValue: { values?: FirestoreValue[] } }
  | { timestampValue: string };

type FirestoreDocument = { name: string; fields?: Record<string, FirestoreValue> };

function decode(value: FirestoreValue): unknown {
  if ('stringValue' in value) return value.stringValue;
  if ('integerValue' in value) return Number(value.integerValue);
  if ('doubleValue' in value) return value.doubleValue;
  if ('booleanValue' in value) return value.booleanValue;
  if ('nullValue' in value) return null;
  if ('arrayValue' in value) return (value.arrayValue.values ?? []).map(decode);
  if ('timestampValue' in value) return value.timestampValue;
  return undefined;
}

function decodeFields(document: FirestoreDocument): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(document.fields ?? {}).map(([key, value]) => [key, decode(value)]),
  );
}

async function listProfiles(): Promise<{ id: string; data: Record<string, unknown> }[]> {
  const response = await fetch(
    // The emulator pages lists at 30; a full run creates more profiles than that.
    // shortcut: one 1000-doc page, switch to a runQuery on displayName if a run ever creates more.
    `${FIRESTORE}/v1/projects/${PROJECT}/databases/(default)/documents/profiles?pageSize=1000`,
    { headers: ADMIN_HEADERS },
  );
  expect(response.ok).toBeTruthy();
  const body = (await response.json()) as { documents?: FirestoreDocument[] };
  return (body.documents ?? []).map((document) => ({
    id: document.name.split('/').pop() as string,
    data: decodeFields(document),
  }));
}

async function readDocument(path: string): Promise<Record<string, unknown> | null> {
  const response = await fetch(
    `${FIRESTORE}/v1/projects/${PROJECT}/databases/(default)/documents/${path}`,
    { headers: ADMIN_HEADERS },
  );
  if (response.status === 404) return null;
  expect(response.ok).toBeTruthy();
  return decodeFields((await response.json()) as FirestoreDocument);
}

async function signUp(page: Page, nationalDigits = uniquePhone()): Promise<void> {
  await signUpWithPhone(page, nationalDigits);
  await expectPathname(page, '/vibe');
}

function continueButton(page: Page, step: 'vibe' | 'values' | 'starter' = 'vibe') {
  return onboardingStep(page, step).getByTestId('onboarding-continue');
}

test.describe('onboarding S2–S4', () => {
  test('a new account finishes onboarding and lands on the Discover deck', async ({ page }) => {
    await signUp(page);

    await completeOnboarding(page);

    await expectPathname(page, '/discover');
    await expect(page.getByTestId('discover-like')).toBeVisible();
  });

  test('reloading keeps the finished session on Discover', async ({ page }) => {
    await signUp(page);
    await completeOnboarding(page);

    // The route and controls below establish app readiness; avoid waiting for `load`.
    await page.reload({ waitUntil: 'domcontentloaded' });

    await expectPathname(page, '/discover');
    await expect(page.getByTestId('discover-like')).toBeVisible();
    await expect(page.getByTestId('onboarding-name')).toHaveCount(0);
  });

  test('scrolling a focused birthday into view keeps the last two digits', async ({ page }) => {
    await signUp(page);
    const vibe = onboardingStep(page, 'vibe');
    const birthday = vibe.getByTestId('onboarding-birthday');
    await birthday.click();
    await birthday.pressSequentially('140319');
    await expect(birthday).toHaveValue('14/03/19');
    await vibe.evaluate(
      (screen) =>
        new Promise<void>((resolve) => {
          screen.addEventListener('scroll', () => requestAnimationFrame(() => resolve()), {
            once: true,
          });
          screen.scrollBy(0, 40);
        }),
    );
    // Send to the actual active element. A locator action would refocus it.
    await expect(birthday).toBeFocused();
    await page.keyboard.type('94');
    await expect(birthday).toHaveValue('14/03/1994');
  });

  test('an under-18 birthday blocks Continue and says why', async ({ page }) => {
    await signUp(page);
    await expectPathname(page, '/vibe');

    await fillBasics(page, 'Rosa', '01/01/2020');
    await onboardingStep(page, 'vibe').getByTestId('onboarding-name').click();
    await expect(page.getByText('You need to be 18 or older to use Comradia.')).toBeVisible();
    await expect(continueButton(page)).toHaveAttribute('aria-disabled', 'true');

    await onboardingStep(page, 'vibe').getByTestId('onboarding-birthday').fill('14/03/1994');
    await onboardingStep(page, 'vibe').getByTestId('vibe-bookworm').click();
    await onboardingStep(page, 'vibe').getByTestId('looking-for-everyone').click();

    await expect(continueButton(page)).not.toHaveAttribute('aria-disabled', 'true');
    await expect(page.getByText('You need to be 18 or older to use Comradia.')).toHaveCount(0);
  });

  test('going back from Values keeps the vibe answers', async ({ page }) => {
    await signUp(page);
    await expectPathname(page, '/vibe');

    await fillBasics(page);
    await onboardingStep(page, 'vibe').getByTestId('vibe-bookworm').click();
    await onboardingStep(page, 'vibe').getByTestId('looking-for-everyone').click();
    const vibe = onboardingStep(page, 'vibe');
    await vibe.getByTestId('union-toggle').click();
    const hint = vibe.getByRole('alert');
    await expect(hint).toHaveText('Choose a union or turn off the badge.');
    await expect(hint).toHaveAttribute('aria-live', 'polite');
    // RN Web uses pixel sizes. Double both metrics to exercise wrapping at 200%.
    await hint.evaluate((element) => {
      const { fontSize, lineHeight } = getComputedStyle(element);
      element.style.fontSize = `${parseFloat(fontSize) * 2}px`;
      element.style.lineHeight = `${parseFloat(lineHeight) * 2}px`;
    });
    await hint.scrollIntoViewIfNeeded();
    await expect(hint).toBeInViewport({ ratio: 1 });
    expect(
      await hint.evaluate(
        (element) =>
          element.scrollWidth <= element.clientWidth &&
          element.scrollHeight <= element.clientHeight,
      ),
    ).toBe(true);
    await expect(continueButton(page)).toHaveAttribute('aria-disabled', 'true');
    await vibe.getByTestId('union-seesp').click();
    await expect(hint).toHaveCount(0);
    await continueButton(page, 'vibe').click();
    await expectPathname(page, '/values');

    await onboardingStep(page, 'values').getByTestId('onboarding-back').click();

    await expectPathname(page, '/vibe');
    await expect(vibe.getByTestId('union-seesp')).toHaveAttribute('aria-checked', 'true');
    await expect(hint).toHaveCount(0);
    await expect(onboardingStep(page, 'vibe').getByTestId('onboarding-name')).toHaveValue('Rosa');
    await expect(onboardingStep(page, 'vibe').getByTestId('onboarding-birthday')).toHaveValue(
      '14/03/1994',
    );
    await expect(onboardingStep(page, 'vibe').getByTestId('vibe-bookworm')).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await expect(onboardingStep(page, 'vibe').getByTestId('looking-for-everyone')).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });

  test('writes the public profile and the private account, with no private field in public', async ({
    page,
  }) => {
    const nationalDigits = uniquePhone();
    const displayName = `E2E ${nationalDigits}`;

    await signUp(page, nationalDigits);
    await completeOnboarding(page, { name: displayName });

    // The app may leave S4 before the REST listing sees the write (seen on WebKit).
    let profile: Awaited<ReturnType<typeof listProfiles>>[number] | undefined;
    await expect
      .poll(async () => {
        profile = (await listProfiles()).find(
          (candidate) => candidate.data.displayName === displayName,
        );
        return profile;
      })
      .toBeDefined();
    const uid = profile?.id as string;

    // Everything the public card may hold and nothing else: the birth date and the
    // shared-passion weight stay in the owner-only `users/{uid}` document.
    expect(Object.keys(profile?.data ?? {}).sort()).toEqual([
      'age',
      'createdAt',
      'displayName',
      'lookingFor',
      'photoPath',
      'promptAnswer',
      'promptId',
      'union',
      'unionMember',
      'updatedAt',
      'values',
      'vibe',
    ]);
    expect(profile?.data).toMatchObject({
      displayName,
      vibe: 'bookworm',
      lookingFor: 'everyone',
      unionMember: false,
      union: null,
      photoPath: null,
      values: ['bookshops_coffee', 'tenant_rights', 'cycling'],
      promptId: 'green_flag',
      promptAnswer: 'You know your neighbours by name.',
    });
    expect(typeof profile?.data.age).toBe('number');
    expect(profile?.data.age as number).toBeGreaterThanOrEqual(18);

    const account = await readDocument(`users/${uid}`);
    expect(account).toMatchObject({ birthDate: '1994-03-14', sharedPassionWeight: 60 });
    expect(account).toHaveProperty('createdAt');
    expect(account).not.toHaveProperty('displayName');
  });
});
