import assert from 'node:assert/strict';
import { it } from 'node:test';
import buildConfig from '../../app.config';
import type { ConfigContext } from 'expo/config';

void it('includes marked legal drafts only in development', (context) => {
  const config = () => buildConfig({ config: {} } as ConfigContext).extra;
  const origin = process.env.EXPO_PUBLIC_LEGAL_ORIGIN;
  const original = process.env.APP_VARIANT;
  context.after(() => {
    if (origin === undefined) delete process.env.EXPO_PUBLIC_LEGAL_ORIGIN;
    else process.env.EXPO_PUBLIC_LEGAL_ORIGIN = origin;
    if (original === undefined) delete process.env.APP_VARIANT;
    else process.env.APP_VARIANT = original;
  });
  process.env.APP_VARIANT = 'dev';
  const drafts = config()?.legalDrafts as Record<string, Record<string, string>>;
  for (const language of ['en', 'pt']) {
    for (const kind of ['terms', 'privacy']) {
      assert.match(drafts[language][kind], /DRAFT|RASCUNHO/);
      for (const detail of [
        'Eduardo Felipe Ribeiro dos Santos',
        '51.724.027/0001-68',
        'eduardofelipi@gmail.com',
      ]) {
        assert.ok(drafts[language][kind].includes(detail), language + '/' + kind);
      }
      assert.doesNotMatch(drafts[language][kind], /\[|\*\*|Effective date|Data de vigência/);
    }
  }
  process.env.APP_VARIANT = 'prod';
  delete process.env.EXPO_PUBLIC_LEGAL_ORIGIN;
  assert.throws(config, /EXPO_PUBLIC_LEGAL_ORIGIN/);
  for (const value of [
    'http://comradia-prod.web.app',
    'https://example.org',
    'https://pilot.example',
    'https://localhost.local',
    'https://127.0.0.1',
    'https://site.invalid',
    'https://site.test',
    'https://comradia-prod.web.app/path',
  ]) {
    process.env.EXPO_PUBLIC_LEGAL_ORIGIN = value;
    assert.throws(config, /EXPO_PUBLIC_LEGAL_ORIGIN/);
  }
  process.env.EXPO_PUBLIC_LEGAL_ORIGIN = 'https://comradia-prod.web.app';
  assert.equal(config()?.legalDrafts, undefined);
});
