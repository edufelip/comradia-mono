const { createHash } = require('node:crypto');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');
const config = getDefaultConfig(__dirname);
// Expo inlines the web manifest. Invalidate it when the variant or review copy changes.
const variant = process.env.APP_VARIANT === 'prod' ? 'prod' : 'dev';
const manifest = createHash('sha256')
  .update(variant)
  .update(readFileSync(path.join(__dirname, 'app.config.ts')));
if (variant === 'dev') {
  for (const name of ['terms.en', 'terms.pt-BR', 'privacy-policy.en', 'privacy-policy.pt-BR']) {
    manifest.update(readFileSync(path.join(__dirname, '../../docs/legal', name + '.md')));
  }
}
config.cacheVersion = config.cacheVersion + '-' + manifest.digest('hex');

if (process.env.COMRADIA_ATLAS === '1') {
  config.resolver.resolveRequest = (context, moduleName, platform) => {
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
