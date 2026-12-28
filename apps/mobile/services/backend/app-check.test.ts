import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  appCheckProviderOptions,
  shouldInitializeWebAppCheck,
  webAppCheckConfiguration,
} from './app-check';

const attestation = {
  android: { provider: 'playIntegrity' },
  apple: { provider: 'appAttestWithDeviceCheckFallback' },
};

describe('appCheckProviderOptions', () => {
  it('uses the debug provider with the trimmed token when one is set', () => {
    assert.deepEqual(appCheckProviderOptions('  dev-token-123 \n', 'dev'), {
      android: { provider: 'debug', debugToken: 'dev-token-123' },
      apple: { provider: 'debug', debugToken: 'dev-token-123' },
    });
  });

  it('uses the real attestation providers when the token is missing or blank', () => {
    assert.deepEqual(appCheckProviderOptions(undefined, 'dev'), attestation);
    assert.deepEqual(appCheckProviderOptions('', 'dev'), attestation);
    assert.deepEqual(appCheckProviderOptions('   ', 'dev'), attestation);
  });
});

it('ignores a debug token for production and unknown variants', () => {
  for (const variant of ['prod', undefined, 'unexpected']) {
    assert.deepEqual(appCheckProviderOptions('dev-token-123', variant), attestation);
  }
});

describe('shouldInitializeWebAppCheck', () => {
  void it('defers a configured provider until a browser document exists', () => {
    assert.equal(shouldInitializeWebAppCheck(null, 'site-key', false), false);
    assert.equal(shouldInitializeWebAppCheck(null, 'site-key', true), true);
  });

  it('requires a non-empty site key and skips all emulator hosts', () => {
    assert.equal(shouldInitializeWebAppCheck(null, 'site-key', true), true);
    assert.equal(shouldInitializeWebAppCheck(null, '  site-key  ', true), true);
    assert.equal(shouldInitializeWebAppCheck(null, undefined, true), false);
    assert.equal(shouldInitializeWebAppCheck(null, '  ', true), false);
    assert.equal(shouldInitializeWebAppCheck('127.0.0.1', 'site-key', true), false);
  });
});

void describe('webAppCheckConfiguration', () => {
  void it('reports emulator, configured and missing-key states explicitly', () => {
    assert.equal(webAppCheckConfiguration('127.0.0.1', 'site-key'), 'emulator');
    assert.equal(webAppCheckConfiguration(null, 'site-key'), 'configured');
    assert.equal(webAppCheckConfiguration(null, undefined), 'missing-site-key');
    assert.equal(webAppCheckConfiguration(null, '  '), 'missing-site-key');
  });
});
