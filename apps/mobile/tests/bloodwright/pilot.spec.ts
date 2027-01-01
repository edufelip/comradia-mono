import { expect, test } from '@playwright/test';

// Only use the isolated static COMRADIA_ATLAS export. The host deliberately has no
// Firebase project or external accounts. Each case gets a fresh synthetic session.
const cases = [
  ['01-entry.restricted', '/discover', 'pilot-delete', 'pilot-delete-cancel'],
  ['01-entry.profile-error', '/', 'session-error-retry', 'discover-screen'],
  ['02-welcome.default', '/', 'welcome-cta-start', 'register-phone-input'],
  ['02-welcome.login', '/', 'welcome-cta-login', 'register-switch-mode'],
  ['03-registration.default', '/register', 'register-phone-input'],
  [
    '04-verification.default',
    '/verify-phone?phone=%2B5511999990000',
    'verify-edit',
    'register-phone-input',
  ],
  ['05-onboarding-basics.default', '/vibe', 'union-toggle', 'union-apeoesp'],
  ['06-onboarding-values.default', '/values', 'value-cycling', 'value-bookshops_coffee'],
  ['07-onboarding-starter.default', '/starter', 'prompt-green_flag', 'starter-answer'],
  ['08-discovery.ready', '/discover', 'discover-like'],
  ['08-discovery.empty', '/discover', 'discover-refresh'],
  ['08-discovery.read-error', '/discover', 'discover-retry', 'discover-like'],
  ['09-discovery-filters.default', '/discover', 'discover-filters-open', 'discover-filters-cancel'],
  ['10-match.ready', '/match/maya_test-user', 'match-send-message', 'chat-input'],
  ['10-match.missing', '/match/maya_test-user', 'match-not-found'],
  ['11-matches.ready', '/matches', 'match-row-maya_test-user', 'chat-input'],
  ['11-matches.empty', '/matches', 'matches-empty'],
  ['12-chat.empty', '/chat/maya_test-user', 'chat-input'],
  ['12-chat.closed', '/chat/maya_test-user', 'chat-closed'],
  ['12-chat.read-error', '/chat/maya_test-user', 'chat-retry', 'chat-input'],
  ['12-chat.history', '/chat/maya_test-user', 'chat-safety', 'safety-screen'],
  ['13-profile.ready', '/profile', 'profile-edit', 'profile-editor'],
  ['13-profile.delete-confirm', '/profile', 'profile-delete-account', 'profile-delete-cancel'],
  ['13-profile.blocked', '/blocked', 'blocked-empty'],
  [
    '14-safety.profile-context',
    '/safety/maya?context=profile',
    'safety-block',
    'safety-block-cancel',
  ],
  ['14-safety.report-draft', '/safety/maya?context=profile', 'report-reason-spam', 'report-submit'],
] as const;

for (const width of [320, 390, 768, 1024]) {
  for (const [id, path, first, next] of cases) {
    test(`${width}px ${id}`, async ({ page }) => {
      await page.setViewportSize({ width, height: width === 320 ? 568 : 844 });
      await page.addInitScript(
        ({ id, path }) => {
          if (location.origin !== 'http://127.0.0.1:8399') return;
          Object.assign(window, { __COMRADIA_ATLAS_BOOT__: { id } });
          history.replaceState(null, '', path);
        },
        { id, path },
      );
      await page.goto('http://127.0.0.1:8399/', { waitUntil: 'domcontentloaded' });
      await expect(page.getByTestId(first)).toBeVisible();
      expect(await page.evaluate(() => document.title)).toBe('Comradia');
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true);
      if (id === '12-chat.empty' || id === '12-chat.history') {
        const send = await page.getByTestId('chat-send').boundingBox();
        expect(send !== null && send.x >= 0 && send.x + send.width <= width).toBe(true);
      }
      if (id === '13-profile.ready') {
        for (const kind of ['terms', 'privacy']) {
          await page.getByTestId('draft-' + kind).click();
          await expect(page.getByRole('dialog')).toHaveCount(1);
          await expect(page.getByTestId('legal-sheet-body')).toContainText(/DRAFT|RASCUNHO/);
          await page.getByTestId('legal-sheet-close').click();
          await expect(page.getByRole('dialog')).toHaveCount(0);
        }
      }
      if (next) {
        await page.getByTestId(first).click();
        await expect(page.getByTestId(next)).toBeVisible();
      }
      if (id === '12-chat.closed') await expect(page.getByTestId('chat-input')).toHaveCount(0);
    });
  }
}
