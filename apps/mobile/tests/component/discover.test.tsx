import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as Reanimated from 'react-native-reanimated';
import DiscoverScreen from '@/app/(tabs)/discover';
import { useSessionStore } from '@/features/auth/session-store';
import { useDiscoveryStore } from '@/features/discovery/discovery-store';
import { enUS } from '@/localization/en-US';
import { matchIdFor } from '@/services/backend/shared';
import { TEST_PROFILE, TEST_USER, fakeBackend } from './mocks/backend';
import type { DiscoveryProfile } from '@/features/profile/profile-schema';
import type { LikeResult } from '@/services/backend/types';

/** The portrait's image and initial are hidden from screen readers; its root carries the name. */
const HIDDEN = { includeHiddenElements: true };

const mockPush = jest.fn();
let mockIsFocused = true;
jest.mock('expo-router', () => ({
  useFocusEffect: (effect: () => void) =>
    jest.requireActual<typeof import('react')>('react').useEffect(effect, [effect]),
  useRouter: () => ({ back: jest.fn(), navigate: jest.fn(), push: mockPush, replace: jest.fn() }),
}));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useIsFocused: () => mockIsFocused,
}));
jest.mock('@/localization/get-device-locale', () => ({ getDeviceLocale: () => 'en-US' }));

beforeEach(() => {
  mockIsFocused = true;
});

const MAYA: DiscoveryProfile = {
  id: 'p-maya',
  displayName: 'Maya',
  age: 28,
  vibe: 'outdoorsy',
  lookingFor: 'everyone',
  unionMember: true,
  union: 'apeoesp',
  values: ['climate_outdoors', 'public_transit', 'tenant_rights'],
  promptId: 'perfect_sunday',
  promptAnswer: 'Community garden at sunrise, then a long lunch.',
  photoPath: null,
};

const LUCAS: DiscoveryProfile = {
  id: 'p-lucas',
  displayName: 'Lucas',
  age: 31,
  vibe: 'bookworm',
  lookingFor: 'women',
  unionMember: true,
  union: 'seesp',
  values: ['bookshops_coffee', 'indie_film_music', 'cycling'],
  promptId: 'hill_to_die_on',
  promptAnswer: 'Public libraries are the best thing a city does.',
  photoPath: null,
};

const VAL: DiscoveryProfile = {
  id: 'p-val',
  displayName: 'Val',
  age: 26,
  vibe: 'creative',
  lookingFor: 'everyone',
  unionMember: false,
  union: null,
  values: ['volunteering', 'community_gardens', 'pets_parks', 'food_markets'],
  promptId: 'together_we_could',
  promptAnswer: 'Run a bike-to-work convoy.',
  photoPath: null,
};

function signIn() {
  useSessionStore.setState({ status: 'ready', user: TEST_USER, profile: TEST_PROFILE });
}

function seedDeck(...people: DiscoveryProfile[]) {
  for (const person of people) fakeBackend.state.profiles.set(person.id, person);
}

describe('DiscoverScreen', () => {
  it('resets another account’s filters without applying the previous account’s draft', async () => {
    signIn();
    seedDeck(MAYA, LUCAS);
    await render(<DiscoverScreen />);
    await screen.findByText('Maya, 28');
    await fireEvent.press(screen.getByTestId('discover-filters-open'));
    await fireEvent.press(screen.getByTestId('discover-filter-vibe-bookworm'));
    await fireEvent.press(screen.getByTestId('discover-filters-apply'));
    expect(screen.getByText('Lucas, 31')).toBeOnTheScreen();
    await act(() => useSessionStore.setState({ user: { ...TEST_USER, uid: 'another-qa-user' } }));
    expect(await screen.findByText('Maya, 28')).toBeOnTheScreen();
    await act(() => useSessionStore.setState({ user: TEST_USER }));
    expect(await screen.findByText('Maya, 28')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('discover-filters-open'));
    expect(screen.getByTestId('discover-filter-min-age')).toHaveProp('value', '18');
    expect(screen.getByTestId('discover-filter-vibe-any')).toHaveProp(
      'accessibilityState',
      expect.objectContaining({ selected: true }),
    );
  });

  it('filters visible people without passing hidden candidates and resets the page', async () => {
    signIn();
    seedDeck(MAYA, LUCAS);
    await render(<DiscoverScreen />);
    await screen.findByText('Maya, 28');
    await fireEvent.press(screen.getByTestId('discover-filters-open'));
    await fireEvent.press(screen.getByTestId('discover-filter-vibe-bookworm'));
    await fireEvent.press(screen.getByTestId('discover-filters-apply'));
    expect(screen.getByText('Lucas, 31')).toBeOnTheScreen();
    expect(fakeBackend.callsTo('recordSwipe')).toHaveLength(0);
    await fireEvent.press(screen.getByTestId('discover-pass'));
    expect(await screen.findByText(enUS['discover.filters.empty_title'])).toBeOnTheScreen();
    expect(screen.queryByText(enUS['discover.empty.title'])).not.toBeOnTheScreen();
    expect(fakeBackend.callsTo('recordSwipe').map((call) => call.args[1])).toEqual([LUCAS.id]);
    await fireEvent.press(screen.getByRole('button', { name: 'Clear filters' }));
    expect(await screen.findByText('Maya, 28')).toBeOnTheScreen();
  });

  it('validates age bounds and cancels unapplied filter edits', async () => {
    signIn();
    seedDeck(MAYA, LUCAS);
    await render(<DiscoverScreen />);
    await screen.findByText('Maya, 28');
    await fireEvent.press(screen.getByTestId('discover-filters-open'));
    expect(screen.queryByTestId('discover-like')).toBeNull();
    await fireEvent.changeText(screen.getByTestId('discover-filter-min-age'), '40');
    await fireEvent.changeText(screen.getByTestId('discover-filter-max-age'), '20');
    await fireEvent.press(screen.getByTestId('discover-filters-apply'));
    expect(screen.getByTestId('discover-filters-error')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('discover-filters-cancel'));
    expect(screen.getByText('Maya, 28')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('discover-filters-open'));
    expect(screen.getByTestId('discover-filter-min-age')).toHaveProp('value', '18');
    await fireEvent.changeText(screen.getByTestId('discover-filter-min-age'), '30');
    await fireEvent.press(screen.getByTestId('discover-filters-apply'));
    expect(screen.getByText('Lucas, 31')).toBeOnTheScreen();
  });

  it('keeps a filtered-out candidate when a visible swipe write fails', async () => {
    signIn();
    seedDeck(MAYA, LUCAS);
    await render(<DiscoverScreen />);
    await screen.findByText('Maya, 28');
    await fireEvent.press(screen.getByTestId('discover-filters-open'));
    await fireEvent.press(screen.getByTestId('discover-filter-vibe-bookworm'));
    await fireEvent.press(screen.getByTestId('discover-filters-apply'));
    fakeBackend.state.failNext.set('recordSwipe', 'network');
    await fireEvent.press(screen.getByTestId('discover-pass'));
    expect(await screen.findByText('Lucas, 31')).toBeOnTheScreen();
    expect(useDiscoveryStore.getState().candidates.map((person) => person.id)).toContain(MAYA.id);
    expect(useDiscoveryStore.getState().candidates.map((person) => person.id)).toContain(LUCAS.id);
  });

  it('shows a loading line while the deck is on its way', async () => {
    signIn();
    jest.spyOn(fakeBackend.backend, 'listDiscovery').mockReturnValue(new Promise(() => undefined));

    await render(<DiscoverScreen />);

    expect(screen.getByText(enUS['discover.loading'])).toBeOnTheScreen();
    expect(screen.queryByTestId('discover-like')).not.toBeOnTheScreen();
  });

  it('reports a failed load and recovers through Retry', async () => {
    signIn();
    seedDeck(MAYA);
    fakeBackend.state.failNext.set('listDiscovery', 'network');

    await render(<DiscoverScreen />);

    expect(await screen.findByText(enUS['discover.error'])).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('Maya, 28')).toBeOnTheScreen();
    expect(fakeBackend.callsTo('listDiscovery')).toHaveLength(2);
    expect(fakeBackend.callsTo('listDiscovery')[1].args).toEqual([TEST_USER.uid]);
  });

  it('explains an empty deck and reloads it with Refresh', async () => {
    signIn();

    await render(<DiscoverScreen />);

    expect(await screen.findByText(enUS['discover.empty.title'])).toBeOnTheScreen();
    expect(
      screen.getByText('Refresh to look for new profiles. Your likes and passes stay saved.'),
    ).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'Refresh' }));

    await waitFor(() => expect(fakeBackend.callsTo('listDiscovery')).toHaveLength(2));
    expect(screen.getByText(enUS['discover.empty.title'])).toBeOnTheScreen();
    expect(screen.queryByTestId('discover-like')).not.toBeOnTheScreen();
  });

  it('refreshes with only new profiles and keeps prior likes and passes', async () => {
    signIn();
    seedDeck(MAYA, LUCAS);
    await render(<DiscoverScreen />);

    expect(await screen.findByText('Maya, 28')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Like' }));
    expect(await screen.findByText('Lucas, 31')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Pass' }));
    expect(await screen.findByText(enUS['discover.empty.title'])).toBeOnTheScreen();

    seedDeck(VAL);
    await fireEvent.press(screen.getByRole('button', { name: 'Refresh' }));

    expect(await screen.findByText('Val, 26')).toBeOnTheScreen();
    expect(useDiscoveryStore.getState().candidates.map((person) => person.id)).toEqual([VAL.id]);
    expect(fakeBackend.state.swipes).toEqual([
      { uid: TEST_USER.uid, targetId: MAYA.id, direction: 'like' },
      { uid: TEST_USER.uid, targetId: LUCAS.id, direction: 'pass' },
    ]);
  });

  it('draws the top card with name, age, vibe, union, values and prompt', async () => {
    signIn();
    seedDeck(MAYA, LUCAS);

    await render(<DiscoverScreen />);

    expect(await screen.findByText('Maya, 28')).toBeOnTheScreen();
    expect(screen.getByText('Outdoorsy')).toBeOnTheScreen();
    expect(screen.getByText('Union Member · APEOESP · Teachers')).toBeOnTheScreen();
    expect(screen.getByText(enUS['discover.values_label'])).toBeOnTheScreen();
    expect(screen.getByText('Climate & outdoors')).toBeOnTheScreen();
    expect(screen.getByText('Public transit')).toBeOnTheScreen();
    expect(screen.getByText('Tenant rights')).toBeOnTheScreen();
    expect(screen.getByText('My perfect Sunday is…')).toBeOnTheScreen();
    expect(screen.getByText('Community garden at sunrise, then a long lunch.')).toBeOnTheScreen();
    expect(screen.getByTestId('discover-pass')).toHaveAccessibleName('Pass');
    expect(screen.getByTestId('discover-like')).toHaveAccessibleName('Like');
  });

  it('hides the union badge for someone who is not a union member', async () => {
    signIn();
    seedDeck(VAL);

    await render(<DiscoverScreen />);

    expect(await screen.findByText('Val, 26')).toBeOnTheScreen();
    expect(screen.queryByText(enUS['discover.union_badge'])).not.toBeOnTheScreen();
  });

  it('records a like, advances the deck and opens no modal without a like back', async () => {
    signIn();
    seedDeck(MAYA, LUCAS);

    await render(<DiscoverScreen />);
    await fireEvent.press(await screen.findByTestId('discover-like'));

    expect(await screen.findByText('Lucas, 31')).toBeOnTheScreen();
    expect(screen.queryByText('Maya, 28')).not.toBeOnTheScreen();
    expect(mockPush).not.toHaveBeenCalled();
    expect(fakeBackend.callsTo('recordSwipe')).toEqual([]);
    expect(fakeBackend.callsTo('like')).toEqual([
      { method: 'like', args: [TEST_USER.uid, 'p-maya'] },
    ]);
  });

  it('keeps the swiped profile in place until the backend confirms the action', async () => {
    signIn();
    seedDeck(MAYA, LUCAS);
    const timing = jest.spyOn(Reanimated, 'withTiming');
    let finishLike: ((result: { matched: false }) => void) | undefined;
    jest.spyOn(fakeBackend.backend, 'like').mockImplementation(
      () =>
        new Promise((resolve) => {
          finishLike = resolve;
        }),
    );

    await render(<DiscoverScreen />);
    await fireEvent.press(await screen.findByTestId('discover-like'));

    expect(screen.getByText('Maya, 28')).toBeOnTheScreen();
    expect(screen.queryByText('Lucas, 31')).not.toBeOnTheScreen();
    expect(timing).not.toHaveBeenCalledWith(1, expect.objectContaining({ duration: 220 }));

    await act(async () => finishLike?.({ matched: false }));

    expect(await screen.findByText('Lucas, 31')).toBeOnTheScreen();
    expect(screen.queryByText('Maya, 28')).not.toBeOnTheScreen();
    expect(timing).toHaveBeenCalledWith(1, expect.objectContaining({ duration: 220 }));
  });

  it('ignores a second like tap while the first request is pending', async () => {
    signIn();
    seedDeck(MAYA, LUCAS);
    const writeLike = jest
      .spyOn(fakeBackend.backend, 'like')
      .mockReturnValue(new Promise(() => undefined));
    await render(<DiscoverScreen />);
    const likeButton = await screen.findByTestId('discover-like');

    await fireEvent.press(likeButton);
    await fireEvent.press(likeButton);

    expect(writeLike).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Maya, 28')).toBeOnTheScreen();
  });

  it('does not navigate to an old match after leaving Discover while the like is pending', async () => {
    signIn();
    seedDeck(MAYA, LUCAS);
    let finishLike: ((result: LikeResult) => void) | undefined;
    jest.spyOn(fakeBackend.backend, 'like').mockImplementation(
      () =>
        new Promise((resolve) => {
          finishLike = resolve;
        }),
    );
    const view = await render(<DiscoverScreen />);
    await fireEvent.press(await screen.findByTestId('discover-like'));

    mockIsFocused = false;
    await view.rerender(<DiscoverScreen />);
    await act(async () => finishLike?.({ matched: true, matchId: 'old-match' }));

    expect(mockPush).not.toHaveBeenCalled();
  });

  it('does not navigate to a match for the previous account after switching users', async () => {
    signIn();
    seedDeck(MAYA, LUCAS);
    let finishLike: ((result: LikeResult) => void) | undefined;
    jest.spyOn(fakeBackend.backend, 'like').mockImplementation(
      () =>
        new Promise((resolve) => {
          finishLike = resolve;
        }),
    );
    await render(<DiscoverScreen />);
    await fireEvent.press(await screen.findByTestId('discover-like'));

    await act(async () => {
      useSessionStore.setState({
        status: 'ready',
        user: { ...TEST_USER, uid: 'another-user' },
        profile: { ...TEST_PROFILE, displayName: 'Bea' },
      });
    });
    await act(async () => finishLike?.({ matched: true, matchId: 'old-match' }));

    expect(mockPush).not.toHaveBeenCalled();
  });

  it('does not navigate to a pending match after Discover unmounts', async () => {
    signIn();
    seedDeck(MAYA, LUCAS);
    let finishLike: ((result: LikeResult) => void) | undefined;
    jest.spyOn(fakeBackend.backend, 'like').mockImplementation(
      () =>
        new Promise((resolve) => {
          finishLike = resolve;
        }),
    );
    const view = await render(<DiscoverScreen />);
    await fireEvent.press(await screen.findByTestId('discover-like'));

    await view.unmount();
    await act(async () => finishLike?.({ matched: true, matchId: 'old-match' }));

    expect(mockPush).not.toHaveBeenCalled();
  });

  it('advances without motion when reduced motion is enabled', async () => {
    signIn();
    seedDeck(MAYA, LUCAS);
    const timing = jest.spyOn(Reanimated, 'withTiming');
    jest.spyOn(Reanimated, 'useReducedMotion').mockReturnValue(true);

    await render(<DiscoverScreen />);
    await fireEvent.press(await screen.findByTestId('discover-pass'));

    expect(await screen.findByText('Lucas, 31')).toBeOnTheScreen();
    expect(timing).not.toHaveBeenCalled();
  });

  it('opens the match modal when the like is mutual', async () => {
    signIn();
    seedDeck(MAYA, LUCAS);
    // The other person liked first, so this like is the second half of a match.
    fakeBackend.likeFrom(MAYA.id, TEST_USER.uid);

    await render(<DiscoverScreen />);
    await fireEvent.press(await screen.findByTestId('discover-like'));

    await waitFor(() =>
      expect(mockPush).toHaveBeenCalledWith(
        `/match/${matchIdFor(TEST_USER.uid, MAYA.id)}?celebrate=1`,
      ),
    );
    expect(await screen.findByText('Lucas, 31')).toBeOnTheScreen();
  });

  it('records a pass without creating a match', async () => {
    signIn();
    seedDeck(MAYA, LUCAS);

    await render(<DiscoverScreen />);
    await fireEvent.press(await screen.findByTestId('discover-pass'));

    expect(await screen.findByText('Lucas, 31')).toBeOnTheScreen();
    expect(mockPush).not.toHaveBeenCalled();
    expect(fakeBackend.callsTo('recordSwipe')).toEqual([
      { method: 'recordSwipe', args: [TEST_USER.uid, 'p-maya', 'pass'] },
    ]);
    expect(fakeBackend.callsTo('like')).toEqual([]);
  });

  it('puts the card back on top when the like cannot be saved', async () => {
    signIn();
    seedDeck(MAYA, LUCAS);
    const timing = jest.spyOn(Reanimated, 'withTiming');
    fakeBackend.state.failNext.set('like', 'network');

    await render(<DiscoverScreen />);
    await fireEvent.press(await screen.findByTestId('discover-like'));

    expect(await screen.findByRole('alert')).toHaveTextContent(enUS['discover.choice_error']);
    expect(screen.getByText('Maya, 28')).toBeOnTheScreen();
    expect(useDiscoveryStore.getState().candidates[0].id).toBe('p-maya');
    expect(mockPush).not.toHaveBeenCalled();
    expect(fakeBackend.callsTo('like')).toHaveLength(1);
    expect(timing).not.toHaveBeenCalledWith(1, expect.objectContaining({ duration: 220 }));
    await fireEvent.press(screen.getByTestId('discover-like'));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('puts the card back on top when the pass cannot be saved', async () => {
    signIn();
    seedDeck(MAYA, LUCAS);
    fakeBackend.state.failNext.set('recordSwipe', 'network');

    await render(<DiscoverScreen />);
    await fireEvent.press(await screen.findByTestId('discover-pass'));

    expect(await screen.findByRole('alert')).toHaveTextContent(enUS['discover.choice_error']);
    expect(screen.getByText('Maya, 28')).toBeOnTheScreen();
    expect(fakeBackend.callsTo('recordSwipe')).toHaveLength(1);
  });

  it('never shows the signed-in user in their own deck', async () => {
    signIn();
    seedDeck(MAYA);
    fakeBackend.state.profiles.set(TEST_USER.uid, TEST_PROFILE);

    await render(<DiscoverScreen />);

    expect(await screen.findByText('Maya, 28')).toBeOnTheScreen();
    expect(screen.queryByText('Ana, 29')).not.toBeOnTheScreen();
  });

  it('leaves out everyone I blocked or who blocked me', async () => {
    signIn();
    seedDeck(MAYA, LUCAS);
    fakeBackend.state.blocked.add(MAYA.id);

    await render(<DiscoverScreen />);

    expect(await screen.findByText('Lucas, 31')).toBeOnTheScreen();
    expect(screen.queryByText('Maya, 28')).not.toBeOnTheScreen();
    expect(fakeBackend.callsTo('listBlockedUids')).toContainEqual({
      method: 'listBlockedUids',
      args: [TEST_USER.uid],
    });
  });

  it('removes the visible card immediately on a remote block', async () => {
    signIn();
    seedDeck(MAYA, LUCAS);
    await render(<DiscoverScreen />);
    await screen.findByText('Maya, 28');
    const timing = jest.spyOn(Reanimated, 'withTiming');
    fakeBackend.state.blocked.add(MAYA.id);
    await act(() => fakeBackend.notifyBlocks());
    expect(timing).toHaveBeenCalledWith(1, expect.objectContaining({ duration: 120 }));
    expect(screen.getByText('Lucas, 31')).toBeOnTheScreen();
    expect(screen.queryByText('Maya, 28')).toBeNull();
  });

  it('opens the safety sheet to report the person on the card', async () => {
    signIn();
    seedDeck(MAYA);

    await render(<DiscoverScreen />);

    const report = await screen.findByTestId('discover-report');
    expect(report).toHaveAccessibleName('Report Maya');

    await fireEvent.press(report);

    expect(mockPush).toHaveBeenCalledWith('/safety/p-maya?context=profile');
  });

  it('shows the portrait of the person on top of the card', async () => {
    signIn();
    seedDeck({ ...MAYA, photoPath: 'photos/p-maya/a.jpg' });

    await render(<DiscoverScreen />);

    // expo-image hands its native view the source as a list of uri objects.
    expect(await screen.findByTestId('discover-photo-image', HIDDEN)).toHaveProp('source', [
      { uri: 'https://photos.test/photos/p-maya/a.jpg' },
    ]);
  });

  it('shows the initial instead of a photo when the person has none', async () => {
    signIn();
    seedDeck(MAYA);

    await render(<DiscoverScreen />);

    expect(await screen.findByText('Maya, 28')).toBeOnTheScreen();
    expect(screen.queryByTestId('discover-photo-image', HIDDEN)).not.toBeOnTheScreen();
    expect(screen.getByText('M', HIDDEN)).toBeOnTheScreen();
  });
});
