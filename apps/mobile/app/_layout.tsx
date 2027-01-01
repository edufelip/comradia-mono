import { Geist_400Regular, Geist_500Medium, Geist_700Bold } from '@expo-google-fonts/geist';
import { GeistMono_500Medium } from '@expo-google-fonts/geist-mono';
import { DarkTheme, DefaultTheme, ThemeProvider } from '@react-navigation/native';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import Head from 'expo-router/head';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { DsStateFade } from '@/components/ds/motion/DsStateFade';
import { useStackMotion } from '@/components/ds/motion/RouteMotion';
import { getDsTheme } from '@/constants/design-system';
import { DS_MOTION } from '@/constants/motion';
import { PilotAccessView } from '@/features/auth/pilot-access-view';
import { SessionErrorView } from '@/features/auth/session-error-view';
import { useSessionStore } from '@/features/auth/session-store';
import { useSessionSync } from '@/features/auth/use-session-sync';
import { CelebrationBridge } from '@/features/gamification/CelebrationBridge';
import { GamificationProvider } from '@/features/gamification/provider';
import { PushNotificationBridge } from '@/features/notifications/PushNotificationBridge';
import { RatingSessionBridge } from '@/features/store-rating/RatingBanner';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { LocaleProvider } from '@/localization/locale-context';

export default function RootLayout() {
  return (
    <LocaleProvider>
      {Platform.OS === 'web' && (
        <Head>
          <title>Comradia</title>
        </Head>
      )}
      <GamificationProvider>
        <RootLayoutContent />
      </GamificationProvider>
    </LocaleProvider>
  );
}

function RootLayoutContent() {
  const screenLayout = useStackMotion();
  const reduceMotion = useReducedMotion();
  const colorScheme = useColorScheme();
  const scheme = colorScheme === 'dark' ? 'dark' : 'light';
  const ds = getDsTheme(scheme);
  const [fontsLoaded, fontError] = useFonts({
    Geist_400Regular,
    Geist_500Medium,
    Geist_700Bold,
    GeistMono_500Medium,
  });
  const [fontLoadTimedOut, setFontLoadTimedOut] = useState(false);
  useSessionSync();
  const status = useSessionStore((s) => s.status);

  useEffect(() => {
    if (fontsLoaded || fontError) return;
    const timer = setTimeout(() => setFontLoadTimedOut(true), 4000);
    return () => clearTimeout(timer);
  }, [fontsLoaded, fontError]);

  if ((!fontsLoaded && !fontError && !fontLoadTimedOut) || status === 'loading') {
    return (
      <DsStateFade
        enter
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: ds.color.canvas,
        }}
      >
        <ActivityIndicator color={ds.color.accentPrimary} testID="session-loading" />
      </DsStateFade>
    );
  }

  if (status === 'restricted') {
    return (
      <>
        <DsStateFade enter style={{ flex: 1 }}>
          <PilotAccessView />
        </DsStateFade>
        <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      </>
    );
  }

  const navTheme = {
    ...(scheme === 'dark' ? DarkTheme : DefaultTheme),
    colors: {
      ...(scheme === 'dark' ? DarkTheme.colors : DefaultTheme.colors),
      primary: ds.color.accentPrimary,
      background: ds.color.canvas,
      card: ds.color.surface,
      text: ds.color.textPrimary,
      border: ds.color.border,
      notification: ds.color.accentPrimary,
    },
  };

  return (
    <ThemeProvider value={navTheme}>
      {status === 'error' ? (
        <DsStateFade enter style={{ flex: 1 }}>
          <SessionErrorView />
        </DsStateFade>
      ) : (
        // Exactly one group is reachable per session state; flipping the state moves the
        // user to that group's first screen (docs/architecture.md, "Routing").
        <DsStateFade style={{ flex: 1 }} enter stateKey={status}>
          <Stack
            screenLayout={screenLayout}
            screenOptions={{
              headerShown: false,
              animation: reduceMotion ? 'none' : 'slide_from_right',
              animationDuration: DS_MOTION.duration.standard,
            }}
          >
            <Stack.Screen name="index" />
            <Stack.Protected guard={status === 'signedOut'}>
              <Stack.Screen name="(auth)" />
            </Stack.Protected>
            <Stack.Protected guard={status === 'needsOnboarding'}>
              <Stack.Screen name="(onboarding)" />
            </Stack.Protected>
            <Stack.Protected guard={status === 'ready'}>
              <Stack.Screen name="(tabs)" options={{ animationTypeForReplace: 'pop' }} />
              <Stack.Screen
                name="match/[id]"
                options={{
                  presentation: 'modal',
                  animation: reduceMotion ? 'none' : 'slide_from_bottom',
                }}
              />
              <Stack.Screen name="chat/[id]" />
              <Stack.Screen name="cravos" />
              <Stack.Screen
                name="conquista/[id]"
                options={{
                  presentation: 'fullScreenModal',
                  animation: reduceMotion ? 'none' : 'slide_from_bottom',
                }}
              />
              <Stack.Screen name="blocked" />
              <Stack.Screen
                name="safety/[uid]"
                options={{
                  presentation: 'modal',
                  animation: reduceMotion ? 'none' : 'slide_from_bottom',
                }}
              />
            </Stack.Protected>
          </Stack>
        </DsStateFade>
      )}
      <RatingSessionBridge />
      <CelebrationBridge />
      <PushNotificationBridge />
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
    </ThemeProvider>
  );
}
