import { useIsFocused } from '@react-navigation/native';
import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  createContext,
  type ReactNode,
  type RefObject,
} from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { DS_MOTION } from '@/constants/motion';
import { MotionFocus } from './DsStateFade';

type Position = { index: number; key: string; name: string };
type SceneProps = {
  children: ReactNode;
  route: { key: string; name: string };
  navigation: { getState(): { index: number } };
};
const modal = (name: string) => ['match/[id]', 'safety/[uid]', 'conquista/[id]'].includes(name);

export function slideOrigin(previous: Position | null, current: Position) {
  if (
    !previous ||
    previous.key === current.key ||
    previous.name === 'index' ||
    current.name === 'index' ||
    // Session changes already fade at the root. These are not history pops.
    [previous.name, current.name].some((name) => name === '(auth)' || name === '(onboarding)')
  )
    return null;
  const order = ['welcome', 'register', 'verify-phone', 'vibe', 'values', 'starter'];
  const replaceBack =
    previous.index === current.index &&
    (current.name === '(tabs)' ||
      (order.includes(current.name) && order.indexOf(previous.name) > order.indexOf(current.name)));
  const returning = previous.index > current.index || replaceBack;
  if (returning && modal(previous.name)) return 'translateY(-7%)';
  if (modal(current.name)) return 'translateY(15%)';
  return returning ? 'translateX(-12%)' : 'translateX(16%)';
}

export const WebSlideSettled = createContext(true);

/** One history per navigator. Native stacks own their transitions. On web animate only the
 * receiving screen, so a popped route never keeps its inputs or private content mounted. */
export function useStackMotion() {
  const previous = useRef<Position | null>(null);
  return useCallback(
    ({ children, navigation, route }: SceneProps) => (
      <RouteStage previous={previous} route={route} navigation={navigation}>
        {children}
      </RouteStage>
    ),
    [],
  );
}

export function tabContent({ children }: { children: ReactNode }) {
  return <FocusedContent>{children}</FocusedContent>;
}

function FocusedContent({ children }: { children: ReactNode }) {
  const focused = useIsFocused();
  return <MotionFocus.Provider value={focused}>{children}</MotionFocus.Provider>;
}

function RouteStage({
  children,
  navigation,
  route,
  previous,
}: SceneProps & { previous: RefObject<Position | null> }) {
  const focused = useIsFocused();
  const reduce = useReducedMotion();
  const view = useRef<View>(null);
  const [settled, setSettled] = useState(Platform.OS !== 'web' || reduce);
  useLayoutEffect(() => {
    if (Platform.OS !== 'web' || !focused) return;
    const current = { key: route.key, name: route.name, index: navigation.getState().index };
    const from = slideOrigin(previous.current, current);
    previous.current = current;
    const element = view.current as unknown as HTMLElement | null;
    if (!from || reduce || !element?.animate) {
      setSettled(true);
      return;
    }
    setSettled(false);
    const motion = element.animate([{ transform: from }, { transform: 'translate(0, 0)' }], {
      duration: DS_MOTION.duration.standard,
      easing: 'cubic-bezier(' + DS_MOTION.easing.easeOut.join(',') + ')',
    });
    motion.onfinish = () => setSettled(true);
    return () => {
      motion.onfinish = null;
      motion.cancel();
    };
  }, [focused, navigation, previous, reduce, route.key, route.name]);

  return (
    <MotionFocus.Provider value={focused}>
      <WebSlideSettled.Provider value={settled}>
        {Platform.OS === 'web' ? (
          <View style={styles.clip}>
            <View ref={view} style={styles.fill} testID={'route-' + route.name}>
              {children}
            </View>
          </View>
        ) : (
          children
        )}
      </WebSlideSettled.Provider>
    </MotionFocus.Provider>
  );
}
const styles = StyleSheet.create({ fill: { flex: 1 }, clip: { flex: 1, overflow: 'hidden' } });
