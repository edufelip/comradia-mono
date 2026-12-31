import { existsSync, readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { ConfigContext, ExpoConfig } from 'expo/config';
import {
  AndroidConfig,
  withAndroidManifest,
  withDangerousMod,
  type ConfigPlugin,
} from 'expo/config-plugins';

// Expo's config loader only resolves local TypeScript imports with the extension; tsc objects to it.
// @ts-expect-error TS5097
import { getDsTheme } from './constants/design-system.ts';
// @ts-expect-error TS5097
import { legalUrls } from './constants/legal.ts';

type AndroidManifest = Parameters<typeof AndroidConfig.Manifest.getMainApplicationOrThrow>[0];

const networkResource = 'comradia_emulator_network';

// The offline dev APK uses the release manifest, which blocks Firebase's local HTTP endpoints.
export function emulatorNetworkPolicy(variant: 'dev' | 'prod', host?: string) {
  if (variant !== 'dev' || host?.trim() !== '10.0.2.2') return null;
  return `<network-security-config>
  <base-config cleartextTrafficPermitted="false" />
  <domain-config cleartextTrafficPermitted="true">
    <domain includeSubdomains="false">10.0.2.2</domain>
  </domain-config>
</network-security-config>
`;
}

const withEmulatorNetwork: ConfigPlugin<'dev' | 'prod'> = (config, variant) => {
  const policy = emulatorNetworkPolicy(variant, process.env.EXPO_PUBLIC_FIREBASE_EMULATOR_HOST);
  const resource = '@xml/' + networkResource;
  config = withAndroidManifest(config, (mod) => {
    const attrs = AndroidConfig.Manifest.getMainApplicationOrThrow(mod.modResults).$;
    // An incremental prebuild may still have the emulator override from the previous variant.
    if (policy) attrs['android:networkSecurityConfig'] = resource;
    else if (attrs['android:networkSecurityConfig'] === resource)
      delete attrs['android:networkSecurityConfig'];
    return mod;
  });
  if (!policy) return config;
  return withDangerousMod(config, [
    'android',
    async (mod) => {
      const dir = join(mod.modRequest.platformProjectRoot, 'app/src/main/res/xml');
      await mkdir(dir, { recursive: true });
      await writeFile(join(dir, networkResource + '.xml'), policy);
      return mod;
    },
  ]);
};

/** Expo owns the tint; explicitly prefer it over Firebase Messaging's library default. */
export function applyNotificationColorOverride(manifest: AndroidManifest): AndroidManifest {
  const app = AndroidConfig.Manifest.getMainApplicationOrThrow(manifest);
  for (const metadata of app['meta-data'] ?? []) {
    if (
      metadata.$['android:name'] !== 'com.google.firebase.messaging.default_notification_color' ||
      !metadata.$['android:resource']
    )
      continue;
    AndroidConfig.Manifest.ensureToolsAvailable(manifest);
    const attributes: Record<string, string | undefined> = metadata.$;
    const overrides = new Set(
      (attributes['tools:replace'] ?? '')
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean),
    );
    overrides.add('android:resource');
    attributes['tools:replace'] = [...overrides].join(',');
  }
  return manifest;
}

const withNotificationColorOverride: ConfigPlugin = (config) =>
  withAndroidManifest(config, (mod) => {
    mod.modResults = applyNotificationColorOverride(mod.modResults);
    return mod;
  });

// Firebase native config files, one pair per Firebase project (docs/architecture.md, "Environments").
// Not committed (they hold the app's API key); fetch them as that section says. Missing files are skipped.
function firebaseFiles(variant: 'dev' | 'prod') {
  const dir = join(__dirname, 'firebase', variant);
  const ios = join(dir, 'GoogleService-Info.plist');
  const android = join(dir, 'google-services.json');
  return {
    ios: existsSync(ios) ? `./firebase/${variant}/GoogleService-Info.plist` : undefined,
    android: existsSync(android) ? `./firebase/${variant}/google-services.json` : undefined,
  };
}

// Bundle the review copy from the same sources as the legal team. No network access needed.
function legalDrafts(language: 'en' | 'pt-BR') {
  const read = (name: string) =>
    readFileSync(join(__dirname, '../../docs/legal', name + '.' + language + '.md'), 'utf8')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/\*\*|`/g, '')
      .replace(/^\|[- |]+\|$/gm, '')
      .replace(/^\| (.+) \|$/gm, (_, row: string) => row.split(' | ').join(' — '))
      .replace(/^(?:> |#{1,3} )/gm, '')
      .trim();
  return { terms: read('terms'), privacy: read('privacy-policy') };
}

const light = getDsTheme('light').color;
const dark = getDsTheme('dark').color;

/**
 * Native colors come from the design-system tokens (docs/design-system.md), so the splash screen
 * hands over to the first screen without a color jump: canvas in each scheme, and the soft accent
 * behind the Android adaptive icon.
 */
export function withDesignSystemColors(config: Partial<ExpoConfig>): Partial<ExpoConfig> {
  return {
    ...config,
    android: {
      ...config.android,
      adaptiveIcon: {
        ...config.android?.adaptiveIcon,
        backgroundColor: light.accentPrimarySoft,
      },
    },
    plugins: (config.plugins ?? []).map((plugin) =>
      Array.isArray(plugin) && plugin[0] === 'expo-splash-screen'
        ? [
            plugin[0],
            {
              ...(plugin[1] as Record<string, unknown>),
              backgroundColor: light.canvas,
              dark: { backgroundColor: dark.canvas },
            },
          ]
        : plugin,
    ),
  };
}

export default ({ config: baseConfig }: ConfigContext): ExpoConfig => {
  const config = withDesignSystemColors(baseConfig);
  const variant = process.env.APP_VARIANT === 'prod' ? 'prod' : 'dev';
  const isDev = variant === 'dev';
  if (!isDev) {
    // Expo can inline this host into JS even without Android's cleartext override.
    if (process.env.EXPO_PUBLIC_FIREBASE_EMULATOR_HOST?.trim()) {
      throw new Error('Unset EXPO_PUBLIC_FIREBASE_EMULATOR_HOST for production builds.');
    }
    // Drafts are omitted from production. Never ship the unavailable fallback in their place.
    const destinations = legalUrls(process.env.EXPO_PUBLIC_LEGAL_ORIGIN);
    const host = destinations && new URL(destinations.terms).hostname;
    if (
      !host ||
      /(?:^|\.)(?:example\.(?:org|com|net)|example|test|invalid|local|localhost|\d+)$/.test(host)
    ) {
      throw new Error(
        'Set EXPO_PUBLIC_LEGAL_ORIGIN to the verified HTTPS origin serving /terms, /privacy and /support.',
      );
    }
  }
  const files = firebaseFiles(variant);

  const configured = withNotificationColorOverride({
    ...config,
    name: isDev ? 'Comradia (Dev)' : 'Comradia',
    slug: 'comradia',
    scheme: 'comradia',
    locales: {
      ...config.locales,
      ...Object.fromEntries(
        ['en-US', 'pt-BR', 'es-ES', 'fr-FR', 'de-DE', 'it-IT'].map((locale) => [
          locale,
          `./localization/native/${locale}.json`,
        ]),
      ),
    },
    ios: {
      ...config.ios,
      bundleIdentifier: isDev ? 'com.edufelip.comradia.dev' : 'com.edufelip.comradia',
      usesAppleSignIn: true,
      googleServicesFile: files.ios,
      entitlements: {
        ...config.ios?.entitlements,
        'aps-environment': isDev ? 'development' : 'production',
        // App Attest for App Check on iOS (the RNFB App Check plugin does not add it).
        'com.apple.developer.devicecheck.appattest-environment': isDev
          ? 'development'
          : 'production',
      },
      infoPlist: {
        ...config.ios?.infoPlist,
        UIApplicationSceneManifest: {
          UIApplicationSupportsMultipleScenes: false,
          UISceneConfigurations: {
            UIWindowSceneSessionRoleApplication: [
              { UISceneDelegateClassName: '$(PRODUCT_MODULE_NAME).ComradiaSceneDelegate' },
            ],
          },
        },
        UIBackgroundModes: [
          ...new Set([
            ...((config.ios?.infoPlist?.UIBackgroundModes as string[] | undefined) ?? []),
            'remote-notification',
          ]),
        ],
      },
    },
    android: {
      ...config.android,
      package: isDev ? 'com.edufelip.comradia.dev' : 'com.edufelip.comradia',
      googleServicesFile: files.android,
    },
    plugins: [
      ...(config.plugins ?? []),
      './plugins/with-ios-scene.cjs',
      [
        'expo-localization',
        {
          supportedLocales: {
            ios: ['en-US', 'pt-BR', 'es-ES', 'fr-FR', 'de-DE', 'it-IT'],
            // Android also feeds these to aapt resourceConfigurations, which rejects 'en-US'.
            android: ['en', 'pt', 'es', 'fr', 'de', 'it'],
          },
        },
      ],
      '@react-native-firebase/app',
      '@react-native-firebase/auth',
      '@react-native-firebase/app-check',
      '@react-native-firebase/messaging',
      // Adds the Crashlytics Gradle plugin; without it the Android app crashes at startup
      // ("The Crashlytics build ID is missing") because the package is linked natively.
      '@react-native-firebase/crashlytics',
      [
        'expo-notifications',
        { icon: './assets/images/notification-icon.png', color: light.accentPrimary },
      ],
      // Photo library only: the camera and microphone keys and Android permissions stay out.
      [
        'expo-image-picker',
        {
          photosPermission: 'Comradia opens your photo library so you can pick a profile photo.',
          cameraPermission: false,
          microphonePermission: false,
        },
      ],
      // Reads the iOS URL scheme from GoogleService-Info.plist.
      '@react-native-google-signin/google-signin',
      // @react-native-firebase needs static frameworks on iOS. Its pods import React-Core
      // headers non-modularly, which Xcode 16+ rejects when they are built as frameworks
      // (expo/expo#39607), so they stay plain static libraries.
      [
        'expo-build-properties',
        {
          ios: {
            useFrameworks: 'static',
            forceStaticLinking: [
              'RNFBApp',
              'RNFBAuth',
              'RNFBMessaging',
              'RNFBCrashlytics',
              'RNFBFirestore',
              'RNFBStorage',
              'RNFBAppCheck',
            ],
          },
        },
      ],
    ],
    extra: {
      ...config.extra,
      appVariant: variant,
      legalDrafts: isDev ? { en: legalDrafts('en'), pt: legalDrafts('pt-BR') } : undefined,
      // Resolve only in native build configuration, never inline this token into production JS.
      appCheckDebugToken: isDev ? process.env.EXPO_PUBLIC_APP_CHECK_DEBUG_TOKEN : undefined,
    },
  });
  return withEmulatorNetwork(configured, variant);
};
