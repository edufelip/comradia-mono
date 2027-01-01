const { createHash } = require('node:crypto');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');
const config = getDefaultConfig(__dirname);
// Expo inlines the web manifest. Invalidate it when the variant or review copy changes.
const variant = process.env.APP_VARIANT === 'prod' ? 'prod' : 'dev';
const atlas = process.env.COMRADIA_ATLAS === '1';
if (atlas && variant === 'prod') {
  throw new Error('Unset COMRADIA_ATLAS before building a store bundle.');
}
// Expo also replaces EXPO_PUBLIC_* reads in application modules. Changing the
// emulator host or a fixture flag must invalidate those cached transforms.
const publicEnv = Object.keys(process.env)
  .filter((key) => key.startsWith('EXPO_PUBLIC_'))
  .sort()
  .map((key) => [key, process.env[key]]);
const manifest = createHash('sha256')
  .update(JSON.stringify(publicEnv))
  .update(variant)
  .update(atlas ? 'atlas' : 'app')
  .update(readFileSync(path.join(__dirname, 'app.config.ts')));
if (variant === 'dev') {
  for (const name of ['terms.en', 'terms.pt-BR', 'privacy-policy.en', 'privacy-policy.pt-BR']) {
    manifest.update(readFileSync(path.join(__dirname, '../../docs/legal', name + '.md')));
  }
}
config.cacheVersion = config.cacheVersion + '-' + manifest.digest('hex');

if (atlas) {
  config.resolver.resolveRequest = (context, moduleName, platform) => {
    if (platform !== 'web') return context.resolveRequest(context, moduleName, platform);
    if (
      moduleName === '@/services/backend' ||
      moduleName === path.join(__dirname, 'services/backend')
    ) {
      return { type: 'sourceFile', filePath: path.join(__dirname, 'tests/atlas/backend.web.ts') };
    }
    if (moduleName === '@/features/profile/pick-photo')
      return {
        type: 'sourceFile',
        filePath: path.join(__dirname, 'tests/atlas/pick-photo.web.ts'),
      };
    return context.resolveRequest(context, moduleName, platform);
  };
}
module.exports = config;
