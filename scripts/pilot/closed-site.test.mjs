import assert from 'node:assert/strict';
import { readFileSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { buildClosedSite } from './closed-site.mjs';

test('the isolated landing page can show both choices without collecting submissions', (t) => {
  const root = buildClosedSite();
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const config = JSON.parse(readFileSync(join(root, 'firebase.json'), 'utf8'));
  assert.deepEqual(Object.keys(config), ['hosting']);
  assert.equal(config.hosting.public, 'public');
  assert.match(
    config.hosting.headers[0].headers.find((h) => h.key === 'Content-Security-Policy').value,
    /form-action 'none'/,
  );
  const dir = join(root, 'public');
  assert.deepEqual(readdirSync(dir, { recursive: true }).sort(), [
    'fonts',
    'fonts/Geist_400Regular.ttf',
    'fonts/Geist_500Medium.ttf',
    'fonts/Geist_700Bold.ttf',
    'fonts/LICENSE.txt',
    'index.html',
    'robots.txt',
    'styles.css',
  ]);
  const html = readFileSync(join(dir, 'index.html'), 'utf8');
  assert.match(html, /Inscrições fechadas/);
  assert.equal((html.match(/<details\b/g) || []).length, 2);
  assert.doesNotMatch(html, /<script|pilot\.mjs|<form|<input|<iframe|https?:/i);
  assert.doesNotMatch(readFileSync(join(dir, 'styles.css'), 'utf8'), /https?:|@import/i);
});
