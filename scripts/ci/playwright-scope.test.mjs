import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { matrixFor, planFor } from './playwright-scope.mjs';

const smoke = 'tests/e2e/welcome.spec.ts tests/e2e/two-account-smoke.spec.ts';
const full = matrixFor(null);

test('ordinary PRs always run the welcome and two-account smoke journeys', () => {
  const { include } = matrixFor(['docs/testing.md', 'apps/website/index.html']);
  assert.equal(include.length, 1);
  assert.equal(include[0].args, smoke);
  assert.equal(include[0].suite, 'web');
  assert.equal(matrixFor(['apps/admin/src/index.ts']).include[1].suite, 'cravos');
});

test('combine affected journeys across changed paths and keep the wallet fixture isolated', () => {
  const { include } = matrixFor(['apps/mobile/features/chat/use-chat.ts', 'apps/mobile/app/(tabs)/profile.tsx']);
  assert.equal(include.length, 2);
  assert.match(include[0].args, /chat-history\.spec\.ts/);
  assert.match(include[0].args, /photos\.spec\.ts/);
  assert.doesNotMatch(include[0].args, /gamification/);
  assert.equal(include[1].gamification, '1');
  assert.match(include[1].args, /^tests\/e2e\/gamification\.spec\.ts /);
});

test('wallet changes require both suites, including both wallet browsers', () => {
  for (const file of ['features/gamification/flags.ts', 'app/cravos.tsx', 'app/conquista/[id].tsx', 'app/(tabs)/matches.tsx']) {
    const { include } = matrixFor(['apps/mobile/' + file]);
    assert.equal(include.length, 2);
    assert.match(include[1].args, /--project=iphone-chromium --project=iphone-webkit --workers=1/);
  }
});

test('shared inputs, unknowns, and missing diffs default to full coverage', () => {
  assert.equal(full.include.length, 2);
  assert.equal(full.include[0].args, '');
  assert.deepEqual(matrixFor([]), full);
  assert.deepEqual(matrixFor(['chat', 'discovery', 'matches'].map(area => 'apps/mobile/features/' + area + '/test.ts')), full);
  for (const file of ['apps/firebase/firestore.rules', 'apps/mobile/app/_layout.tsx', 'apps/mobile/yarn.lock',
    'apps/mobile/features/auth/session-store.ts', 'apps/mobile/features/unknown/foo.ts', '.github/workflows/mobile-tests.yml']) {
    assert.deepEqual(matrixFor(['apps/mobile/features/welcome/art.tsx', file]), full);
  }
});

test('only development branches use affected tests, release and manual runs use the full matrix', () => {
  const pr = { event: 'pull_request', base: 'develop', head: 'feature/ui' };
  const diff = () => ['docs/testing.md'];
  assert.equal(planFor(pr, diff).include.length, 1);
  assert.equal(planFor({ event: 'push', base: 'develop' }, diff).include.length, 1);
  assert.deepEqual(planFor(pr, () => null), full);
  for (const ctx of [
    { ...pr, base: 'main' }, { ...pr, base: 'release/1.0' }, { ...pr, head: 'hotfix/login' },
    { event: 'push', base: 'release/2.0' }, { event: 'workflow_dispatch', base: 'develop' },
    { event: 'schedule', base: 'develop' },
  ]) assert.deepEqual(planFor(ctx, diff), full);
});

test('every selected path exists and file names never become command arguments', () => {
  for (const folder of ['welcome', 'discovery', 'chat', 'matches', 'profile', 'gamification']) {
    const { include } = matrixFor(['apps/mobile/features/' + folder + '/--version $(false).ts']);
    assert.ok(include[0].args, folder);
    for (const entry of include) {
      for (const arg of entry.args.split(' ')) {
        if (!arg.startsWith('--')) assert.ok(existsSync('apps/mobile/' + arg), arg);
      }
    }
  }
});

test('distribution is manual and every selected browser job contributes to the required check', () => {
  const workflow = name => readFileSync('.github/workflows/' + name + '.yml', 'utf8');
  for (const os of ['ios', 'android']) {
    const dist = workflow('mobile-firebase-distribution-' + os);
    assert.match(dist, /\non:\n  workflow_dispatch: \{\}\n\npermissions:/);
  }
  const mobile = workflow('mobile-tests');
  assert.match(mobile, /name: E2E \(Playwright web\)\s+if: always\(\)\s+needs: \[scope, e2e-web\]/);
  assert.match(mobile, /needs\.e2e-web\.result/);
  assert.doesNotMatch(mobile, /macos-|self-hosted/);
});

test('chat-only changes exercise the portrait in the chat header', () => {
  const { include } = matrixFor(['apps/mobile/app/chat/[id].tsx']);
  assert.match(include[0].args, /photos\.spec\.ts/);
});

test('validation workflows run only on manual dispatch', () => {
  for (const name of ['mobile-tests', 'admin-tests', 'firebase-rules', 'ashnazg-ios', 'ashnazg-android']) {
    const yaml = readFileSync('.github/workflows/' + name + '.yml', 'utf8');
    assert.match(yaml, /\non:\n  workflow_dispatch: \{\}\n\n\S/, name);
  }
});
