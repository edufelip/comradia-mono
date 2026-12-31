import { createContext, useContext, useLayoutEffect, useRef, type ReactNode } from 'react';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { DS_MOTION } from '@/constants/motion';
import type { StyleProp, ViewStyle } from 'react-native';

export type StateKey = string | number | boolean | null | undefined;
export const MotionFocus = createContext(true);
const ease = Easing.bezier(...DS_MOTION.easing.easeOut);

/** Update content in place. Never retain the outgoing view, remount inputs or delay actions. */
export function useStateOpacity(stateKey: StateKey, active = true, enter = false) {
  const focused = useContext(MotionFocus);
  const reduced = useReducedMotion();
  const enabled = focused && active && !reduced;
  const last = useRef({ key: stateKey, mounted: false, enabled });
  const opacity = useSharedValue(enabled && enter ? 0.62 : 1);
  useLayoutEffect(() => {
    const prior = last.current;
    const changed = prior.mounted ? prior.enabled && !Object.is(prior.key, stateKey) : enter;
    last.current = { key: stateKey, mounted: true, enabled };
    if (enabled && changed) {
      opacity.value = 0.62;
      opacity.value = withTiming(1, { duration: DS_MOTION.duration.fast, easing: ease });
    } else {
      opacity.value = 1;
    }
    return () => cancelAnimation(opacity);
  }, [enabled, enter, opacity, stateKey]);
  return opacity;
}

export function DsStateFade({
  children,
  stateKey,
  testID,
  style,
  active,
  enter,
}: {
  children: ReactNode;
  stateKey?: StateKey;
  active?: boolean;
  enter?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const opacity = useStateOpacity(stateKey, active, enter);
  const fade = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return (
    <Animated.View testID={testID} style={[style, fade]}>
      {children}
    </Animated.View>
  );
}
