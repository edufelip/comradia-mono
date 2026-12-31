import assert from 'node:assert/strict';
import fs from 'node:fs';
import { join, relative } from 'node:path';
import { it, type TestContext } from 'node:test';
import buildConfig from '../../app.config';
import { expo } from '../../app.json';
import type { ConfigContext } from 'expo/config';

const storeConfig = () => buildConfig({ config: expo } as ConfigContext);

function configure(t: TestContext) {
  const original = process.env;
  t.after(() => {
    process.env = original;
  });
  process.env = {
    NODE_ENV: 'test',
    APP_VARIANT: 'prod',
    EXPO_PUBLIC_LEGAL_ORIGIN: 'https://comradia-prod.web.app',
    EXPO_PUBLIC_APP_CHECK_DEBUG_TOKEN: 'synthetic-debug-token',
  };

  const firebase = join(__dirname, '../../firebase');
  t.mock.method(fs, 'existsSync', (path: string) => {
    const name = relative(firebase, path);
    assert.match(name, /^(dev|prod)\/(GoogleService-Info\.plist|google-services\.json)$/);
    return true;
  });
}

void it('selects store identities, production Firebase files and distribution entitlements', (t) => {
  configure(t);
  const config = storeConfig();
  assert.equal(config.name, 'Comradia');
  assert.equal(config.scheme, 'comradia');
  assert.match(config.version ?? '', /^\d+\.\d+\.\d+$/);
  assert.equal(config.ios?.bundleIdentifier, 'com.edufelip.comradia');
  assert.equal(config.android?.package, 'com.edufelip.comradia');
  assert.equal(config.ios?.googleServicesFile, './firebase/prod/GoogleService-Info.plist');
  assert.equal(config.android?.googleServicesFile, './firebase/prod/google-services.json');
  assert.equal(config.ios?.entitlements?.['aps-environment'], 'production');
  assert.equal(
    config.ios?.entitlements?.['com.apple.developer.devicecheck.appattest-environment'],
    'production',
  );
  assert.ok(config.plugins?.includes('@react-native-firebase/crashlytics'));
  assert.equal(config.extra?.appVariant, 'prod');
  assert.equal(config.extra?.legalDrafts, undefined);
  assert.doesNotMatch(JSON.stringify(config), /synthetic-debug-token|comradia_emulator_network/);
});

void it('rejects emulator hosts before Expo can inline them into a store bundle', (t) => {
  configure(t);
  for (const host of ['10.0.2.2', ' 127.0.0.1 ', 'emulator.test']) {
    process.env.EXPO_PUBLIC_FIREBASE_EMULATOR_HOST = host;
    assert.throws(storeConfig, /EXPO_PUBLIC_FIREBASE_EMULATOR_HOST/);
  }
});
