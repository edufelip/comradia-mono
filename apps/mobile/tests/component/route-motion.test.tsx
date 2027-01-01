import { act, render, screen } from '@testing-library/react-native';
import { Platform, Text, TextInput } from 'react-native';
import { useContext } from 'react';
import * as Reanimated from 'react-native-reanimated';
import {
  slideOrigin,
  WebSlideSettled,
  useStackMotion,
  tabContent,
} from '@/components/ds/motion/RouteMotion';
import { DsStateFade, MotionFocus } from '@/components/ds/motion/DsStateFade';

const mockAnimate = jest.fn();
jest.mock('react-native/Libraries/Components/View/View', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  return {
    __esModule: true,
    default: React.forwardRef((props: { children?: React.ReactNode }, ref) => {
      React.useImperativeHandle(ref, () => ({ animate: mockAnimate }));
      return React.createElement('View', props);
    }),
  };
});
let mockFocused = true;
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useIsFocused: () => mockFocused,
}));

const route = (name: string, index = 0) => ({ name, index, key: name + index });
const os = Platform.OS;
afterEach(() => {
  mockFocused = true;
  Platform.OS = os;
  jest.restoreAllMocks();
});

it('uses stack direction for pushes and replacements, including the modal return', () => {
  const home = route('(tabs)');
  const safety = route('safety/[uid]', 1);
  expect(slideOrigin(null, home)).toBeNull();
  expect(slideOrigin(home, home)).toBeNull();
  expect(slideOrigin(route('index'), home)).toBeNull();
  expect(slideOrigin(route('(onboarding)'), home)).toBeNull();
  expect(slideOrigin(route('(auth)'), route('(onboarding)'))).toBeNull();
  expect(slideOrigin(home, route('(auth)'))).toBeNull();
  expect(slideOrigin(home, safety)).toMatch(/^translateY\(\d/);
  expect(slideOrigin(safety, home)).toMatch(/^translateY\(-/);
  expect(slideOrigin(route('match/[id]', 1), route('chat/[id]', 1))).toMatch(/^translateX\(\d/);
  expect(slideOrigin(route('register'), route('welcome'))).toMatch(/^translateX\(-/);
  expect(slideOrigin(route('starter'), route('values'))).toMatch(/^translateX\(-/);
  expect(slideOrigin(route('blocked'), home)).toMatch(/^translateX\(-/);
});

function Child() {
  const settled = useContext(WebSlideSettled);
  return <Text>{settled ? 'settled' : 'moving'}</Text>;
}
function Stack({ name, index }: { name: string; index: number }) {
  const layout = useStackMotion();
  return layout({
    children: <Child />,
    route: route(name, index),
    navigation: { getState: () => ({ index }) },
  });
}

it('finishes the web transition and cancels interrupted motion without retaining old content', async () => {
  Platform.OS = 'web';
  const motion = { onfinish: null as null | (() => void), cancel: jest.fn() };
  const animate = mockAnimate.mockReturnValue(motion);
  const view = await render(<Stack name="welcome" index={0} />);
  expect(screen.getByText('settled')).toBeOnTheScreen();
  expect(animate).not.toHaveBeenCalled();
  await view.rerender(<Stack name="register" index={1} />);
  expect(screen.getByText('moving')).toBeOnTheScreen();
  expect(animate).toHaveBeenCalledTimes(1);
  await act(() => motion.onfinish?.());
  expect(screen.getByText('settled')).toBeOnTheScreen();
  await view.rerender(<Stack name="welcome" index={0} />);
  expect(screen.getByText('moving')).toBeOnTheScreen();
  mockFocused = false;
  await view.rerender(<Stack name="welcome" index={0} />);
  expect(motion.cancel).toHaveBeenCalled();
  expect(motion.onfinish).toBeNull();
  mockFocused = true;
  jest.spyOn(Reanimated, 'useReducedMotion').mockReturnValue(true);
  await view.rerender(<Stack name="register" index={1} />);
  expect(screen.getByText('settled')).toBeOnTheScreen();
  expect(animate).toHaveBeenCalledTimes(2);
});

it('fades a changed state once, keeping the input mounted and suppressing hidden tab updates', async () => {
  const timing = jest.spyOn(Reanimated, 'withTiming');
  const item = (value: number) =>
    tabContent({
      children: (
        <DsStateFade stateKey={value}>
          <TextInput testID="input" />
        </DsStateFade>
      ),
    });
  const view = await render(item(0));
  const field = screen.getByTestId('input');
  await view.rerender(item(1));
  expect(timing).toHaveBeenCalledWith(1, expect.objectContaining({ duration: 120 }));
  expect(screen.getByTestId('input')).toBe(field);
  await view.rerender(item(1));
  mockFocused = false;
  await view.rerender(item(2));
  mockFocused = true;
  await view.rerender(item(2));
  expect(timing).toHaveBeenCalledTimes(1);
  await view.rerender(
    <MotionFocus.Provider value={false}>
      <DsStateFade enter>
        <Child />
      </DsStateFade>
    </MotionFocus.Provider>,
  );
  expect(timing).toHaveBeenCalledTimes(1);
});
