import { Stack } from 'expo-router';
import { useReducedMotion } from 'react-native-reanimated';
import { useStackMotion } from '@/components/ds/motion/RouteMotion';
import { DS_MOTION } from '@/constants/motion';

export default function OnboardingLayout() {
  const screenLayout = useStackMotion();
  const reduceMotion = useReducedMotion();

  return (
    <Stack
      screenLayout={screenLayout}
      screenOptions={{
        animation: reduceMotion ? 'none' : 'slide_from_right',
        animationTypeForReplace: 'pop',
        animationDuration: DS_MOTION.duration.standard,
        headerShown: false,
      }}
    >
      <Stack.Screen name="vibe" />
      <Stack.Screen name="values" />
      <Stack.Screen name="starter" />
    </Stack>
  );
}
