import assert from 'node:assert/strict';
import { it } from 'node:test';
import buildConfig from '../../app.config';
import { addScene } from '../../plugins/with-ios-scene.cjs';
import type { ConfigContext } from 'expo/config';

void it('installs one scene and forwards cold and warm links through the app delegate', () => {
  const source = 'public class AppDelegate: ExpoAppDelegate { var window: UIWindow? }';
  const output = addScene(source);
  assert.equal(addScene(output), output);
  assert.match(output, /window.windowScene = windowScene/);
  assert.match(output, /connectionOptions.urlContexts/);
  assert.match(output, /application\(UIApplication.shared, open: context.url/);
  assert.match(output, /continue: userActivity/);
  assert.throws(() => addScene('unknown template'));
});

void it('registers the generated scene delegate for a single app window', () => {
  const config = buildConfig({ config: {} } as ConfigContext);
  assert.ok(config.plugins?.includes('./plugins/with-ios-scene.cjs'));
  assert.deepEqual(config.ios?.infoPlist?.UIApplicationSceneManifest, {
    UIApplicationSupportsMultipleScenes: false,
    UISceneConfigurations: {
      UIWindowSceneSessionRoleApplication: [
        { UISceneDelegateClassName: '$(PRODUCT_MODULE_NAME).ComradiaSceneDelegate' },
      ],
    },
  });
});
