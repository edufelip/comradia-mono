import assert from 'node:assert/strict';
import { it } from 'node:test';
import { legalUrls } from './legal';

it('does not link to a placeholder or accept unsafe public origins', () => {
  for (const origin of [
    undefined,
    '',
    'http://example.org',
    'https://a@example.org',
    'https://example.org/other',
    'https://example.org/?token=x',
    'invalid',
  ]) {
    assert.equal(legalUrls(origin), null);
  }
});

it('builds the three links from one configured HTTPS origin', () => {
  assert.deepEqual(legalUrls('https://pilot.example/'), {
    privacy: 'https://pilot.example/privacy',
    terms: 'https://pilot.example/terms',
    support: 'https://pilot.example/support',
  });
});
