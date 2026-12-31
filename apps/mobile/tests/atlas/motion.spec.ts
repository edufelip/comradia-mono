import { expect, test, type Locator, type Page } from '@playwright/test';

async function start(page: Page, id: string, path: string) {
  await page.route('**/*', (route) =>
    new URL(route.request().url()).origin === 'http://127.0.0.1:8401'
      ? route.continue()
      : route.abort(),
  );
  await page.addInitScript(
    ({ id, path }) => {
      Object.assign(window, { __COMRADIA_ATLAS_BOOT__: { id } });
      history.replaceState(null, '', path);
    },
    { id, path },
  );
  await page.goto('/');
}

type Motion = 'forward' | 'back' | 'up' | 'down' | 'fade' | 'exit' | 'still';
type Sample = { x: number; y: number; opacity: number; time: number };
type ProbeWindow = Window & { samples: Promise<Sample[]> };

// Observe the receiving node from the actual tap. No fake clocks or animation mocks.
// A route uses its own transform. Tabs are moved by a navigator ancestor.
async function measure(
  page: Page,
  trigger: Locator | string,
  target: string,
  kind: Motion,
  ready?: string,
) {
  const button = typeof trigger === 'string' ? page.getByTestId(trigger) : trigger;
  await button.evaluate((el, id) => {
    el.addEventListener(
      'pointerdown',
      () => {
        (window as unknown as ProbeWindow).samples = new Promise<Sample[]>((resolve) => {
          const samples: Sample[] = [];
          const start = performance.now();
          function tick(time: number) {
            const node = document.querySelector('[data-testid="' + id + '"]');
            if (node) {
              const style = getComputedStyle(node);
              const matrix = new DOMMatrixReadOnly(
                style.transform === 'none' ? undefined : style.transform,
              );
              samples.push({
                x: id.endsWith('-screen') ? node.getBoundingClientRect().x : matrix.m41,
                y: matrix.m42,
                opacity: Number(style.opacity),
                time: time - start,
              });
            }
            if (time - start < 540) requestAnimationFrame(tick);
            else resolve(samples);
          }
          requestAnimationFrame(tick);
        });
      },
      { once: true, capture: true },
    );
  }, target);
  await button.tap();
  if (ready) await expect(page.getByTestId(ready)).toBeVisible();
  if (kind === 'exit') await expect(page.getByTestId(target)).toHaveCount(0);
  const frames = await page.evaluate(() => (window as unknown as ProbeWindow).samples);
  await test
    .info()
    .attach(target + '-' + kind, { body: JSON.stringify(frames), contentType: 'application/json' });
  const reduced = await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  if (kind === 'exit' && reduced) {
    expect(frames.every((frame) => frame.opacity === 1 && frame.y === 0)).toBe(true);
    return;
  }
  const axis =
    kind === 'fade' || kind === 'exit' ? 'opacity' : kind === 'up' || kind === 'down' ? 'y' : 'x';
  const values = frames.map((f) => f[axis]);
  const description = target + ' ' + kind + ' ' + values.map((n) => n.toFixed(3)).join(' ');
  expect(values.length, description).toBeGreaterThan(0);
  const end = axis === 'opacity' ? 1 : 0;
  if (kind !== 'exit') expect(values.at(-1), description).toBeCloseTo(end, 2);
  if (reduced || kind === 'still') {
    expect(
      values.every((n) => Math.abs(n - end) < 0.01),
      description,
    ).toBe(true);
    return;
  }
  expect(new Set(values).size, description).toBeGreaterThanOrEqual(3);
  if (target.endsWith('-screen')) {
    // Distinguish a full slide from a crossfade with a small sideways nudge.
    const width = page.viewportSize()!.width;
    expect(Math.max(...values.map(Math.abs)), description).toBeGreaterThan(width / 2);
    expect(
      values.some((x) => Math.abs(x) > width / 10 && Math.abs(x) < width * 0.9),
      description,
    ).toBe(true);
  }
  if (axis === 'opacity') {
    expect(Math.min(...values), description).toBeLessThan(0.99);
    if (kind === 'exit') expect(values.at(-1)!, description).toBeLessThan(values[0]);
  } else if (kind === 'back' || kind === 'down')
    expect(Math.min(...values), description).toBeLessThan(-1);
  else expect(Math.max(...values), description).toBeGreaterThan(1);
}

for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  test.describe(reducedMotion, () => {
    test.use({ contextOptions: { reducedMotion } });
    test.beforeEach(async ({ page }) => {
      expect(
        await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches),
      ).toBe(reducedMotion === 'reduce');
    });
    test('all directed tabs, reselect, inline changes, push and back', async ({ page }) => {
      await start(page, '08-discovery.ready', '/discover');
      const tab = (name: string, kind: Motion) =>
        measure(
          page,
          page.getByRole('tab', { name }),
          name.toLowerCase() + '-screen',
          kind,
          name.toLowerCase() + '-screen',
        );
      await measure(
        page,
        'discover-filters-open',
        'discover-screen.fade',
        'fade',
        'discover-filters-cancel',
      );
      await measure(
        page,
        'discover-filters-cancel',
        'discover-screen.fade',
        'fade',
        'discover-like',
      );
      await tab('Matches', 'forward');
      await tab('Profile', 'forward');
      await tab('Profile', 'still');
      await measure(page, 'profile-edit', 'profile-screen.fade', 'fade', 'profile-editor');
      await measure(page, 'profile-edit-cancel', 'profile-screen.fade', 'fade', 'profile-edit');
      await measure(page, 'profile-blocked', 'route-blocked', 'forward', 'blocked-back');
      await measure(page, 'blocked-back', 'route-(tabs)', 'back', 'profile-edit');
      await tab('Discover', 'back');
      await tab('Profile', 'forward');
      await tab('Matches', 'back');
      await tab('Discover', 'back');
    });
    test('phone registration, mode switch, draft sheet exit and back', async ({ page }) => {
      await start(page, '02-welcome.default', '/welcome');
      await measure(page, 'welcome-cta-start', 'route-register', 'forward', 'register-phone-input');
      const phone = page.getByTestId('register-phone-input');
      await phone.fill('11987654321');
      await measure(page, 'register-switch-mode', 'register-heading-motion', 'fade');
      await expect(phone).toHaveValue('(11) 98765-4321');
      await measure(page, 'draft-terms', 'legal-sheet', 'up', 'legal-sheet-body');
      await measure(page, 'legal-sheet-close', 'legal-sheet', 'exit');
      await measure(page, 'register-back', 'route-welcome', 'back', 'welcome-cta-start');
    });
    test('matches to chat, safety modal, confirm, cancel and reverse', async ({ page }) => {
      await start(page, '11-matches.ready', '/matches');
      await measure(page, 'match-row-maya_test-user', 'route-chat/[id]', 'forward', 'chat-input');
      await measure(page, 'chat-safety', 'route-safety/[uid]', 'up', 'safety-block');
      await measure(
        page,
        'safety-block',
        'safety-block-confirm-motion',
        'fade',
        'safety-block-cancel',
      );
      await page.getByTestId('safety-block-cancel').tap();
      await expect(page.getByTestId('safety-block')).toBeVisible();
      await measure(page, 'safety-close', 'route-chat/[id]', 'down', 'chat-input');
      await measure(page, 'chat-back', 'route-(tabs)', 'back', 'match-row-maya_test-user');
    });
    test('pass, report, modal return and invalid filter recovery', async ({ page }) => {
      await start(page, '08-discovery.ready', '/discover');
      const card = page.getByTestId('discover-card-name');
      await expect(card).toBeVisible();
      const before = await card.textContent();
      await measure(page, 'discover-pass', 'discover-card-motion', 'fade', 'discover-like');
      expect(await card.textContent()).not.toBe(before);
      await measure(page, 'discover-report', 'route-safety/[uid]', 'up', 'safety-close');
      await measure(page, 'safety-close', 'route-(tabs)', 'down', 'discover-like');
      await page.getByTestId('discover-filters-open').tap();
      await page.getByTestId('discover-filter-min-age').fill('12');
      await measure(
        page,
        'discover-filters-apply',
        'discover-filters-panel',
        'fade',
        'discover-filters-error',
      );
      await measure(
        page,
        'discover-filters-reset',
        'discover-screen.fade',
        'fade',
        'discover-like',
      );
    });
    test('direct match opens chat, then returns to matches', async ({ page }) => {
      await start(page, '10-match.ready', '/match/maya_test-user');
      await measure(page, 'match-send-message', 'route-chat/[id]', 'forward', 'chat-input');
      await measure(page, 'chat-back', 'route-(tabs)', 'back', 'matches-screen');
    });
    test('restricted confirmation and cancel', async ({ page }) => {
      await start(page, '01-entry.restricted', '/discover');
      await measure(page, 'pilot-delete', 'pilot-delete-motion', 'fade', 'pilot-delete-cancel');
      await measure(page, 'pilot-delete-cancel', 'pilot-delete-motion', 'fade', 'pilot-delete');
    });
    test('field validation keeps the next field focused', async ({ page }) => {
      await start(page, '05-onboarding-basics.default', '/vibe');
      await page.getByTestId('onboarding-name').tap();
      await measure(
        page,
        'onboarding-birthday',
        'onboarding-name.fade',
        'fade',
        'onboarding-name-error',
      );
      await expect(page.getByTestId('onboarding-birthday')).toBeFocused();
    });
    test('verification, edit, return and direct register fallback', async ({ page }) => {
      await start(page, '03-registration.default', '/register');
      await page.getByTestId('register-phone-input').fill('11987654321');
      await measure(page, 'register-send-code', 'route-verify-phone', 'forward', 'verify-edit');
      await measure(page, 'verify-edit', 'route-register', 'back', 'register-phone-input');
      await measure(page, 'register-back', 'route-welcome', 'back', 'welcome-cta-start');
    });
    test('values, starter, prompt change, back and direct-entry fallback', async ({ page }) => {
      await start(page, '06-onboarding-values.default', '/values');
      for (const value of ['cycling', 'tenant_rights', 'bookshops_coffee'])
        await measure(page, 'value-' + value, 'values-count-motion', 'fade');
      await measure(page, 'onboarding-continue', 'route-starter', 'forward', 'starter-answer');
      await measure(page, 'prompt-green_flag', 'starter-prompt-motion', 'fade');
      await measure(
        page,
        page.getByTestId('onboarding-starter').getByTestId('onboarding-back'),
        'route-values',
        'back',
        'values-count',
      );
      await measure(page, 'onboarding-back', 'route-vibe', 'back', 'onboarding-name');
      await measure(page, 'union-toggle', 'union-row-motion', 'fade', 'union-apeoesp');
      await measure(page, 'union-toggle', 'union-row-motion', 'fade');
      await expect(page.getByTestId('union-apeoesp')).toHaveCount(0);
    });
  });
}
