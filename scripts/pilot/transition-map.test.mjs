import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./transition-map.mjs', import.meta.url));
const run = (...args) => spawnSync(process.execPath, args, { encoding: 'utf8' });

test('mobile source matches the reviewed transition inventory', () => {
  const result = run(script);
  assert.equal(result.status, 0, result.stderr);
});

test('detects nested controls, duplicate bindings, tab order and destination drift', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'transition-map-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const mobile = join(root, 'apps/mobile');
  for (const dir of ['app', 'features', 'components', 'hooks', 'services']) {
    mkdirSync(join(mobile, dir), { recursive: true });
  }
  symlinkSync(
    fileURLToPath(new URL('../../apps/mobile/node_modules', import.meta.url)),
    join(mobile, 'node_modules'),
    'dir',
  );
  mkdirSync(join(root, 'scripts/pilot'), { recursive: true });
  mkdirSync(join(root, 'docs/qa'), { recursive: true });
  const fixture = join(root, 'scripts/pilot/transition-map.mjs');
  copyFileSync(script, fixture);
  writeFileSync(
    join(root, 'docs/qa/transition-map.md'),
    '# Map\n<!-- generated transition inventory -->',
  );
  const view = join(mobile, 'features/view.tsx');
  const button = '<Button onPress={open} />';
  const stateView =
    '<DsScreen transitionKey={status}><DsStateFade enter stateKey={error}/><DsMotionView variant="fade"/></DsScreen>';
  writeFileSync(view, 'const view = ' + stateView);
  assert.equal(run(fixture, '--write').status, 0);
  writeFileSync(
    view,
    'const view = ' +
      stateView
        .replace('status', 'other')
        .replace(' enter stateKey={error}', '')
        .replace('fade', 'slide'),
  );
  const motion = run(fixture);
  assert.equal(motion.status, 1);
  assert.match(motion.stderr, /- features\/view.tsx  DsScreen transitionKey=\{status\}/);
  assert.match(motion.stderr, /- features\/view.tsx  DsStateFade enter stateKey=\{error\}/);
  assert.match(motion.stderr, /DsMotionView variant="slide"/);
  writeFileSync(
    view,
    `const open = () => router.push('/a');
    const view = <><Tabs.Screen name="a"/><Tabs.Screen name="b"/>{ok && <>${button}${button}</>}</>;`,
  );
  assert.equal(run(fixture, '--write').status, 0);
  assert.equal(run(fixture).status, 0);
  writeFileSync(
    view,
    `const open = () => router.push('/b');
    const view = <><Tabs.Screen name="b"/><Tabs.Screen name="a"/>{ok && <>${button}<Chip onPress={choose}/></>}</>;`,
  );
  const result = run(fixture);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /- features\/view.tsx  Button onPress/);
  assert.match(result.stderr, /\+ features\/view.tsx  Chip onPress/);
  assert.match(result.stderr, /Tabs.Screen#0 name="b"/);
  assert.match(result.stderr, /router.push\('\/b'\)/);
});
