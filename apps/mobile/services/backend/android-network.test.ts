import assert from 'node:assert/strict';
import { it } from 'node:test';
import { emulatorNetworkPolicy } from '../../app.config';

void it('restricts cleartext in an offline Android dev APK to the emulator bridge', () => {
  const policy = emulatorNetworkPolicy('dev', ' 10.0.2.2 ');
  assert.ok(policy);
  assert.match(policy, /<base-config cleartextTrafficPermitted="false"/);
  assert.match(policy, /<domain-config cleartextTrafficPermitted="true">/);
  assert.deepEqual(policy.match(/<domain .*?<\/domain>/g), [
    '<domain includeSubdomains="false">10.0.2.2</domain>',
  ]);
});

void it('never opts in for production, normal dev builds or arbitrary hosts', () => {
  assert.equal(emulatorNetworkPolicy('prod', '10.0.2.2'), null);
  for (const host of [undefined, '', '10.0.2.20', 'example.org', '10.0.2.2:9099']) {
    assert.equal(emulatorNetworkPolicy('dev', host), null);
  }
});
