const { withAppDelegate } = require('expo/config-plugins');

// Reuse the single Expo window so Firebase setup and the React factory stay in their original order.
/** @param {string} source */
function addScene(source) {
  if (source.includes('class ComradiaSceneDelegate:')) return source;
  if (
    !source.includes('class AppDelegate: ExpoAppDelegate') ||
    !source.includes('var window: UIWindow?')
  ) {
    throw new Error('Review the Expo AppDelegate template before installing the iOS scene');
  }
  return (
    source +
    `
class ComradiaSceneDelegate: UIResponder, UIWindowSceneDelegate {
  var window: UIWindow?

  func scene(_ scene: UIScene, willConnectTo session: UISceneSession,
             options connectionOptions: UIScene.ConnectionOptions) {
    guard let windowScene = scene as? UIWindowScene,
          let app = UIApplication.shared.delegate as? AppDelegate,
          let window = app.window else { return }
    self.window = window
    window.windowScene = windowScene
    window.frame = windowScene.coordinateSpace.bounds
    window.makeKeyAndVisible()
    self.scene(scene, openURLContexts: connectionOptions.urlContexts)
    for activity in connectionOptions.userActivities {
      self.scene(scene, continue: activity)
    }
  }

  func scene(_ scene: UIScene, openURLContexts contexts: Set<UIOpenURLContext>) {
    guard let app = UIApplication.shared.delegate as? AppDelegate else { return }
    for context in contexts {
      var options: [UIApplication.OpenURLOptionsKey: Any] = [.openInPlace: context.options.openInPlace]
      options[.sourceApplication] = context.options.sourceApplication
      options[.annotation] = context.options.annotation
      _ = app.application(UIApplication.shared, open: context.url, options: options)
    }
  }

  func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
    guard let app = UIApplication.shared.delegate as? AppDelegate else { return }
    _ = app.application(UIApplication.shared, continue: userActivity, restorationHandler: { _ in })
  }
}
`
  );
}

module.exports = (config) =>
  withAppDelegate(config, (mod) => {
    mod.modResults.contents = addScene(mod.modResults.contents);
    return mod;
  });
module.exports.addScene = addScene;
