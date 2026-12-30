import assert from 'node:assert/strict';
import { it } from 'node:test';
import buildConfig from '../../app.config';
import type { ConfigContext } from 'expo/config';

void it('includes marked legal drafts only in development', (context) => {
  const config = () => buildConfig({ config: {} } as ConfigContext).extra;
  const original = process.env.APP_VARIANT;
  context.after(() => {
    if (original === undefined) delete process.env.APP_VARIANT;
    else process.env.APP_VARIANT = original;
  });
  process.env.APP_VARIANT = 'dev';
  const drafts = config()?.legalDrafts as Record<string, Record<string, string>>;
  for (const language of ['en', 'pt']) {
    for (const kind of ['terms', 'privacy']) {
      assert.match(drafts[language][kind], /DRAFT|RASCUNHO/);
      for (const detail of [
        'Eduardo Felipe Ribeiro dos Santos LTDA',
        '51.724.027/0001-68',
        'guiabrechoapp@gmail.com',
      ]) {
        assert.ok(drafts[language][kind].includes(detail), language + '/' + kind);
      }
      assert.doesNotMatch(drafts[language][kind], /\[|\*\*|Effective date|Data de vigência/);
    }
  }
  process.env.APP_VARIANT = 'prod';
  assert.equal(config()?.legalDrafts, undefined);
});
