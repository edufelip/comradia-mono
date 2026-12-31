import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as Reanimated from 'react-native-reanimated';
import ProfileScreen from '@/app/(tabs)/profile';
import { useSessionStore } from '@/features/auth/session-store';
import { pickPhoto } from '@/features/profile/pick-photo';
import { enUS } from '@/localization/en-US';
import { TEST_PROFILE, TEST_USER, fakeBackend } from './mocks/backend';
import type * as Legal from '@/constants/legal';
import type { PublicProfile } from '@/features/profile/profile-schema';
import type * as ReactNative from 'react-native';

/** The portrait's image and initial are hidden from screen readers; its root carries the name. */
const HIDDEN = { includeHiddenElements: true };
let mockIsFocused = true;

jest.mock('@/localization/get-device-locale', () => ({ getDeviceLocale: () => 'en-US' }));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useIsFocused: () => mockIsFocused,
}));
jest.mock('@/features/profile/pick-photo', () => ({ pickPhoto: jest.fn() }));
const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  Link: jest.requireActual<typeof ReactNative>('react-native').Text,
  useRouter: () => ({ push: mockPush, navigate: jest.fn() }),
}));
jest.mock('@/constants/legal', () => ({ LEGAL_URLS: null }));
const notificationApi = jest.requireMock('@/features/notifications/notifications');

function signIn(profile: PublicProfile | null = TEST_PROFILE) {
  useSessionStore.setState({ status: 'ready', user: TEST_USER, profile });
}

describe('ProfileScreen', () => {
  beforeEach(() => {
    mockIsFocused = true;
  });

  it('links to the configured terms, privacy policy and support by accessible name', async () => {
    signIn();
    const legal = jest.requireMock<{ LEGAL_URLS: typeof Legal.LEGAL_URLS }>('@/constants/legal');
    legal.LEGAL_URLS = {
      terms: 'https://pilot.example/terms',
      privacy: 'https://pilot.example/privacy',
      support: 'https://pilot.example/support',
    };
    try {
      await render(<ProfileScreen />);
      for (const [key, name] of [
        ['terms', enUS['auth.terms_link']],
        ['privacy', enUS['onboarding.consent.privacy_link']],
        ['support', enUS['auth.support_link']],
      ] as const) {
        expect(screen.getByRole('link', { name })).toHaveProp('href', legal.LEGAL_URLS[key]);
      }
    } finally {
      legal.LEGAL_URLS = null;
    }
  });

  it('shows the legal fallback without external links when no origin is configured', async () => {
    signIn();
    await render(<ProfileScreen />);
    expect(screen.getByText(enUS['auth.legal_unavailable'])).toBeOnTheScreen();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('opens Blocked people from a row above the delete account control', async () => {
    signIn();
    await render(<ProfileScreen />);

    expect(screen.getByTestId('profile-blocked')).toHaveTextContent(enUS['profile.blocked']);
    await fireEvent.press(screen.getByTestId('profile-blocked'));

    expect(mockPush).toHaveBeenCalledWith('/blocked');
  });

  it('shows the signed-in user own card', async () => {
    signIn();

    await render(<ProfileScreen />);

    expect(screen.getByText(enUS['profile.title'])).toBeOnTheScreen();
    expect(screen.getByText(enUS['profile.subtitle'])).toBeOnTheScreen();
    expect(screen.getByText('Ana, 29')).toBeOnTheScreen();
    expect(screen.getByText('Bookworm')).toBeOnTheScreen();
    expect(screen.getByText('Union Member · APEOESP · Teachers')).toBeOnTheScreen();
    expect(screen.getByText(enUS['discover.values_label'])).toBeOnTheScreen();
    expect(screen.getByText('Bookshops & coffee')).toBeOnTheScreen();
    expect(screen.getByText('Tenant rights')).toBeOnTheScreen();
    expect(screen.getByText('Cycling')).toBeOnTheScreen();
    expect(screen.getByText('My perfect Sunday is…')).toBeOnTheScreen();
    expect(screen.getByText('Feira, then a long lunch.')).toBeOnTheScreen();
  });

  it('signs out through the backend when the button is pressed', async () => {
    signIn();

    await render(<ProfileScreen />);
    await fireEvent.press(screen.getByTestId('profile-sign-out'));

    await waitFor(() => expect(fakeBackend.callsTo('signOut')).toHaveLength(1));
    expect(screen.getByTestId('profile-sign-out')).toHaveAccessibleName(enUS['profile.sign_out']);
  });

  it('reports a sign-out that did not go through and stays signed in', async () => {
    signIn();
    fakeBackend.state.failNext.set('signOut', 'network');

    await render(<ProfileScreen />);
    await fireEvent.press(screen.getByTestId('profile-sign-out'));

    expect(await screen.findByRole('alert')).toHaveTextContent(enUS['profile.sign_out.error']);
    expect(fakeBackend.callsTo('signOut')).toHaveLength(1);
    expect(useSessionStore.getState().user?.uid).toBe(TEST_USER.uid);
    expect(screen.getByTestId('profile-sign-out')).toBeEnabled();
  });

  it('clears the error when the sign-out retry succeeds', async () => {
    signIn();
    fakeBackend.state.failNext.set('signOut', 'network');

    await render(<ProfileScreen />);
    await fireEvent.press(screen.getByTestId('profile-sign-out'));
    expect(await screen.findByRole('alert')).toHaveTextContent(enUS['profile.sign_out.error']);

    await fireEvent.press(screen.getByTestId('profile-sign-out'));

    await waitFor(() => expect(fakeBackend.callsTo('signOut')).toHaveLength(2));
    await waitFor(() => expect(screen.queryByText(enUS['profile.sign_out.error'])).toBeNull());
  });

  it('keeps Sign out available while the profile is still missing', async () => {
    signIn(null);

    await render(<ProfileScreen />);

    expect(screen.queryByText('Ana, 29')).not.toBeOnTheScreen();
    expect(screen.getByTestId('profile-sign-out')).toBeOnTheScreen();
  });

  it('does not request notification permission until the Profile opt-in is tapped', async () => {
    signIn();
    notificationApi.getNotificationSettings
      .mockResolvedValueOnce('disabled')
      .mockResolvedValueOnce('enabled');

    await render(<ProfileScreen />);

    expect(await screen.findByText(enUS['notifications.status.disabled'])).toBeOnTheScreen();
    expect(notificationApi.enableNotifications).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId('notifications-enable'));

    await waitFor(() =>
      expect(notificationApi.enableNotifications).toHaveBeenCalledWith(TEST_USER.uid),
    );
    expect(await screen.findByText(enUS['notifications.status.enabled'])).toBeOnTheScreen();
  });

  it('hides the union badge when the user is not a member', async () => {
    signIn({ ...TEST_PROFILE, unionMember: false, union: null });

    await render(<ProfileScreen />);

    expect(screen.getByText('Ana, 29')).toBeOnTheScreen();
    expect(screen.queryByText(enUS['discover.union_badge'])).not.toBeOnTheScreen();
  });

  describe('deleting the account', () => {
    async function openPanel() {
      await render(<ProfileScreen />);
      await fireEvent.press(screen.getByTestId('profile-delete-account'));
    }

    async function confirmDelete() {
      await fireEvent.press(await screen.findByTestId('profile-delete-confirm'));
    }

    it('reveals the delete confirmation only after the action', async () => {
      signIn();
      await render(<ProfileScreen />);

      expect(screen.queryByTestId('profile-delete-motion')).not.toBeOnTheScreen();
      await fireEvent.press(screen.getByTestId('profile-delete-account'));

      expect(screen.getByTestId('profile-delete-motion')).toBeOnTheScreen();
      expect(screen.getByTestId('profile-delete-panel')).toBeOnTheScreen();
    });

    it('opens the delete confirmation without motion when reduced motion is enabled', async () => {
      signIn();
      jest.spyOn(Reanimated, 'useReducedMotion').mockReturnValue(true);
      const timing = jest.spyOn(Reanimated, 'withTiming');

      await render(<ProfileScreen />);
      await fireEvent.press(screen.getByTestId('profile-delete-account'));

      expect(screen.getByTestId('profile-delete-motion')).toBeOnTheScreen();
      expect(timing).not.toHaveBeenCalled();
    });

    it('asks first, with the consequences spelled out, and deletes nothing on cancel', async () => {
      signIn();
      await openPanel();

      expect(screen.getByTestId('profile-delete-panel')).toBeOnTheScreen();
      expect(screen.getByText(enUS['profile.delete.title'])).toBeOnTheScreen();
      expect(screen.getByText(enUS['profile.delete.body'])).toBeOnTheScreen();

      await fireEvent.press(screen.getByTestId('profile-delete-cancel'));

      expect(screen.queryByTestId('profile-delete-panel')).not.toBeOnTheScreen();
      expect(screen.getByTestId('profile-delete-account')).toBeOnTheScreen();
      expect(fakeBackend.callsTo('deleteAccount')).toEqual([]);
      expect(fakeBackend.callsTo('lastSignInAt')).toEqual([]);
    });

    it('deletes everything on a fresh sign-in and lets the session end', async () => {
      signIn();
      await openPanel();

      await confirmDelete();

      await waitFor(() =>
        expect(fakeBackend.callsTo('deleteAccount')).toEqual([
          { method: 'deleteAccount', args: [TEST_USER.uid] },
        ]),
      );
      expect(screen.queryByTestId('profile-delete-error')).not.toBeOnTheScreen();
      expect(screen.queryByTestId('profile-delete-reauth')).not.toBeOnTheScreen();
    });

    it('asks for a fresh sign-in instead of deleting with an old one', async () => {
      signIn();
      // Firebase refuses a deletion after five minutes without a sign-in.
      jest.spyOn(fakeBackend.backend, 'lastSignInAt').mockReturnValue(Date.now() - 6 * 60 * 1000);
      await openPanel();

      await confirmDelete();

      expect(await screen.findByTestId('profile-delete-reauth')).toBeOnTheScreen();
      expect(screen.getByText(enUS['profile.delete.reauth'])).toBeOnTheScreen();
      expect(fakeBackend.callsTo('deleteAccount')).toEqual([]);
      // Sign out stays available, which is exactly what the copy asks for.
      expect(screen.getByTestId('profile-sign-out')).toBeEnabled();
    });

    it('asks for a fresh sign-in when the sign-in time is unknown', async () => {
      signIn();
      jest.spyOn(fakeBackend.backend, 'lastSignInAt').mockReturnValue(null);
      await openPanel();

      await confirmDelete();

      expect(await screen.findByTestId('profile-delete-reauth')).toBeOnTheScreen();
      expect(fakeBackend.callsTo('deleteAccount')).toEqual([]);
    });

    it('reports a deletion that did not go through', async () => {
      signIn();
      fakeBackend.state.failNext.set('deleteAccount', 'network');
      await openPanel();

      await confirmDelete();

      expect(await screen.findByTestId('profile-delete-error')).toBeOnTheScreen();
      expect(screen.getByTestId('profile-delete-error-motion')).toBeOnTheScreen();
      expect(screen.getByText(enUS['profile.delete.error'])).toBeOnTheScreen();
      expect(fakeBackend.callsTo('deleteAccount')).toHaveLength(1);
      expect(screen.queryByTestId('profile-delete-reauth')).not.toBeOnTheScreen();
    });

    it('turns a stale session into the re-auth message', async () => {
      signIn();
      fakeBackend.state.failNext.set('deleteAccount', 'requires_recent_login');
      await openPanel();

      await confirmDelete();

      expect(await screen.findByTestId('profile-delete-error')).toBeOnTheScreen();
      expect(screen.getByTestId('profile-delete-reauth')).toBeOnTheScreen();
      expect(fakeBackend.callsTo('deleteAccount')).toHaveLength(1);
    });
  });

  describe('profile photo', () => {
    const PHOTO = 'photos/test-user/mine.jpg';

    // The backend holds the stored profile too: setProfilePhoto needs it to exist.
    function seedMine(photoPath: string | null) {
      const mine = { ...TEST_PROFILE, photoPath };
      fakeBackend.state.profiles.set(TEST_USER.uid, mine);
      signIn(mine);
    }

    beforeEach(() => {
      jest.mocked(pickPhoto).mockReset();
    });

    it('shows my photo when I have one', async () => {
      seedMine(PHOTO);

      await render(<ProfileScreen />);

      expect(await screen.findByTestId('profile-photo-image', HIDDEN)).toHaveProp('source', [
        { uri: `https://photos.test/${PHOTO}` },
      ]);
      expect(screen.getByTestId('profile-photo-change')).toHaveAccessibleName(enUS['photo.change']);
      expect(screen.getByTestId('profile-photo-remove')).toBeOnTheScreen();
    });

    it('shows my initial and an Add photo button when I have none', async () => {
      seedMine(null);

      await render(<ProfileScreen />);

      expect(screen.getByText('A', HIDDEN)).toBeOnTheScreen();
      expect(screen.queryByTestId('profile-photo-image', HIDDEN)).not.toBeOnTheScreen();
      expect(screen.getByTestId('profile-photo-change')).toHaveAccessibleName(enUS['photo.add']);
      expect(screen.queryByTestId('profile-photo-remove')).not.toBeOnTheScreen();
    });

    it('adds a picked photo to my card', async () => {
      seedMine(null);
      jest.mocked(pickPhoto).mockResolvedValueOnce('file:///tmp/me.jpg');

      await render(<ProfileScreen />);
      await fireEvent.press(screen.getByTestId('profile-photo-change'));

      await waitFor(() =>
        expect(fakeBackend.callsTo('setProfilePhoto')).toEqual([
          { method: 'setProfilePhoto', args: [TEST_USER.uid, 'file:///tmp/me.jpg'] },
        ]),
      );
      const saved = useSessionStore.getState().profile?.photoPath;
      expect(saved).toMatch(/^photos\/test-user\//);
      expect(await screen.findByTestId('profile-photo-image', HIDDEN)).toHaveProp('source', [
        { uri: `https://photos.test/${saved}` },
      ]);
      expect(screen.getByTestId('profile-photo-change')).toHaveAccessibleName(enUS['photo.change']);
      expect(screen.queryByTestId('profile-photo-saving')).not.toBeOnTheScreen();
    });

    it('does nothing when the picker is cancelled', async () => {
      seedMine(null);
      jest.mocked(pickPhoto).mockResolvedValueOnce(null);

      await render(<ProfileScreen />);
      await fireEvent.press(screen.getByTestId('profile-photo-change'));

      await waitFor(() => expect(pickPhoto).toHaveBeenCalledTimes(1));
      expect(fakeBackend.callsTo('setProfilePhoto')).toEqual([]);
      expect(useSessionStore.getState().profile?.photoPath).toBeNull();
      expect(screen.getByTestId('profile-photo-change')).toHaveAccessibleName(enUS['photo.add']);
    });

    it('shows a caption and disables both controls while the photo saves', async () => {
      seedMine(PHOTO);
      jest
        .spyOn(fakeBackend.backend, 'setProfilePhoto')
        .mockReturnValue(new Promise(() => undefined));
      jest.mocked(pickPhoto).mockResolvedValueOnce('file:///tmp/me.jpg');

      await render(<ProfileScreen />);
      await fireEvent.press(screen.getByTestId('profile-photo-change'));

      expect(await screen.findByTestId('profile-photo-saving')).toHaveTextContent(
        enUS['photo.saving'],
      );
      expect(screen.getByTestId('profile-photo-change')).toBeDisabled();
      expect(screen.getByTestId('profile-photo-remove')).toBeDisabled();
    });

    it('does not apply a delayed photo upload to another account', async () => {
      seedMine(PHOTO);
      let finish!: (path: string) => void;
      jest.spyOn(fakeBackend.backend, 'setProfilePhoto').mockReturnValueOnce(
        new Promise((resolve) => {
          finish = resolve;
        }),
      );
      jest.mocked(pickPhoto).mockResolvedValueOnce('file:///tmp/me.jpg');
      await render(<ProfileScreen />);
      await fireEvent.press(screen.getByTestId('profile-photo-change'));
      const other = { ...TEST_PROFILE, displayName: 'Other', photoPath: null };
      await act(() => {
        useSessionStore.setState({ user: { ...TEST_USER, uid: 'other' }, profile: other });
      });
      await act(() => {
        finish('old-account.jpg');
      });
      expect(useSessionStore.getState().profile).toEqual(other);
    });

    it('removes my photo and brings the initial back', async () => {
      seedMine(PHOTO);

      await render(<ProfileScreen />);
      await fireEvent.press(await screen.findByTestId('profile-photo-remove'));

      await waitFor(() =>
        expect(fakeBackend.callsTo('setProfilePhoto')).toEqual([
          { method: 'setProfilePhoto', args: [TEST_USER.uid, null] },
        ]),
      );
      expect(await screen.findByText('A', HIDDEN)).toBeOnTheScreen();
      expect(screen.queryByTestId('profile-photo-image', HIDDEN)).not.toBeOnTheScreen();
      expect(useSessionStore.getState().profile?.photoPath).toBeNull();
      expect(screen.getByTestId('profile-photo-change')).toHaveAccessibleName(enUS['photo.add']);
    });

    it('keeps the old photo and shows an error when the save fails', async () => {
      seedMine(PHOTO);
      fakeBackend.state.failNext.set('setProfilePhoto', 'network');
      jest.mocked(pickPhoto).mockResolvedValueOnce('file:///tmp/me.jpg');

      await render(<ProfileScreen />);
      await fireEvent.press(screen.getByTestId('profile-photo-change'));

      expect(await screen.findByTestId('profile-photo-error')).toHaveTextContent(
        enUS['photo.error'],
      );
      expect(screen.getByTestId('profile-photo-error-motion')).toBeOnTheScreen();
      expect(screen.getByTestId('profile-photo-error')).toHaveProp('accessibilityRole', 'alert');
      expect(screen.getByTestId('profile-photo-image', HIDDEN)).toHaveProp('source', [
        { uri: `https://photos.test/${PHOTO}` },
      ]);
      expect(useSessionStore.getState().profile?.photoPath).toBe(PHOTO);
    });

    it('shows the same error when the picker fails', async () => {
      seedMine(null);
      jest.mocked(pickPhoto).mockRejectedValueOnce(new Error('picker'));

      await render(<ProfileScreen />);
      await fireEvent.press(screen.getByTestId('profile-photo-change'));

      expect(await screen.findByTestId('profile-photo-error')).toBeOnTheScreen();
      expect(fakeBackend.callsTo('setProfilePhoto')).toEqual([]);
    });

    it('clears the error on the next attempt', async () => {
      seedMine(PHOTO);
      fakeBackend.state.failNext.set('setProfilePhoto', 'network');
      jest
        .mocked(pickPhoto)
        .mockResolvedValueOnce('file:///tmp/me.jpg')
        .mockResolvedValueOnce(null);

      await render(<ProfileScreen />);
      await fireEvent.press(screen.getByTestId('profile-photo-change'));
      expect(await screen.findByTestId('profile-photo-error')).toBeOnTheScreen();

      await fireEvent.press(screen.getByTestId('profile-photo-change'));

      await waitFor(() =>
        expect(screen.queryByTestId('profile-photo-error')).not.toBeOnTheScreen(),
      );
    });

    it('keeps a photo error static if the save finishes while Profile is hidden', async () => {
      seedMine(PHOTO);
      jest.mocked(pickPhoto).mockResolvedValueOnce('file:///tmp/me.jpg');
      let rejectSave: (reason: Error) => void = () => undefined;
      const setProfilePhoto = jest.spyOn(fakeBackend.backend, 'setProfilePhoto').mockImplementation(
        () =>
          new Promise((_resolve, reject) => {
            rejectSave = reject;
          }),
      );

      const view = await render(<ProfileScreen />);
      await fireEvent.press(screen.getByTestId('profile-photo-change'));
      await waitFor(() => expect(setProfilePhoto).toHaveBeenCalled());

      mockIsFocused = false;
      await view.rerender(<ProfileScreen />);
      await act(() => rejectSave(new Error('network')));

      expect(await screen.findByTestId('profile-photo-error')).toBeOnTheScreen();
      expect(screen.queryByTestId('profile-photo-error-motion')).not.toBeOnTheScreen();

      mockIsFocused = true;
      await view.rerender(<ProfileScreen />);
      expect(screen.queryByTestId('profile-photo-error-motion')).not.toBeOnTheScreen();
    });
  });
});

describe('profile editing', () => {
  it('saves edits and preserves age and photo; cancel discards the draft', async () => {
    signIn();
    fakeBackend.state.profiles.set(TEST_USER.uid, TEST_PROFILE);
    await render(<ProfileScreen />);
    await fireEvent.press(screen.getByTestId('profile-edit'));
    await fireEvent.changeText(screen.getByTestId('profile-edit-name'), '  Rosa  ');
    await fireEvent.press(screen.getByTestId('profile-edit-cancel'));
    expect(fakeBackend.callsTo('updateProfile')).toHaveLength(0);
    await fireEvent.press(screen.getByTestId('profile-edit'));
    expect(screen.getByTestId('profile-edit-name')).toHaveProp('value', 'Ana');
    await fireEvent.changeText(screen.getByTestId('profile-edit-name'), '  Rosa  ');
    await fireEvent.press(screen.getByTestId('profile-edit-vibe-creative'));
    await fireEvent.press(screen.getByTestId('profile-edit-looking-men'));
    await fireEvent.press(screen.getByTestId('profile-edit-union-none'));
    await fireEvent.changeText(screen.getByTestId('profile-edit-answer'), '  A shared garden.  ');
    await fireEvent.press(screen.getByTestId('profile-edit-save'));
    await waitFor(() => expect(screen.queryByTestId('profile-editor')).not.toBeOnTheScreen());
    expect(useSessionStore.getState().profile).toEqual({
      ...TEST_PROFILE,
      displayName: 'Rosa',
      vibe: 'creative',
      lookingFor: 'men',
      unionMember: false,
      union: null,
      promptAnswer: 'A shared garden.',
    });
    expect(fakeBackend.callsTo('updateProfile')).toHaveLength(1);
  });

  it('validates before writing and retains the draft after a failed save', async () => {
    signIn();
    fakeBackend.state.profiles.set(TEST_USER.uid, TEST_PROFILE);
    await render(<ProfileScreen />);
    await fireEvent.press(screen.getByTestId('profile-edit'));
    await fireEvent.changeText(screen.getByTestId('profile-edit-name'), ' ');
    await fireEvent.press(screen.getByTestId('profile-edit-save'));
    expect(screen.getByTestId('profile-edit-error')).toBeOnTheScreen();
    expect(fakeBackend.callsTo('updateProfile')).toHaveLength(0);
    await fireEvent.changeText(screen.getByTestId('profile-edit-name'), 'Rosa');
    fakeBackend.state.failNext.set('updateProfile', 'network');
    await fireEvent.press(screen.getByTestId('profile-edit-save'));
    expect(await screen.findByTestId('profile-edit-error')).toBeOnTheScreen();
    expect(screen.getByTestId('profile-edit-name')).toHaveProp('value', 'Rosa');
    expect(useSessionStore.getState().profile?.displayName).toBe('Ana');
    await fireEvent.press(screen.getByTestId('profile-edit-save'));
    await waitFor(() => expect(useSessionStore.getState().profile?.displayName).toBe('Rosa'));
  });
});

it('edits values, prompt and union selection, enforcing 3–5 values', async () => {
  signIn();
  fakeBackend.state.profiles.set(TEST_USER.uid, TEST_PROFILE);
  await render(<ProfileScreen />);
  await fireEvent.press(screen.getByTestId('profile-edit'));
  await fireEvent.press(screen.getByTestId('profile-edit-value-cycling'));
  await fireEvent.press(screen.getByTestId('profile-edit-save'));
  expect(screen.getByTestId('profile-edit-error')).toBeOnTheScreen();
  for (const value of ['climate_outdoors', 'public_transit', 'pets_parks', 'food_markets'])
    await fireEvent.press(screen.getByTestId(`profile-edit-value-${value}`));
  await fireEvent.press(screen.getByTestId('profile-edit-union-app_workers'));
  await fireEvent.press(screen.getByTestId('profile-edit-prompt-together_we_could'));
  await fireEvent.press(screen.getByTestId('profile-edit-save'));
  await waitFor(() => expect(useSessionStore.getState().profile?.union).toBe('app_workers'));
  expect(useSessionStore.getState().profile?.values).toHaveLength(5);
  expect(useSessionStore.getState().profile?.promptId).toBe('together_we_could');
});

it('fences a pending profile save after the signed-in account changes', async () => {
  signIn();
  let finish!: () => void;
  jest.spyOn(fakeBackend.backend, 'updateProfile').mockImplementation(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  await render(<ProfileScreen />);
  await fireEvent.press(screen.getByTestId('profile-edit'));
  await fireEvent.changeText(screen.getByTestId('profile-edit-name'), 'Rosa');
  await fireEvent.press(screen.getByTestId('profile-edit-save'));
  expect(screen.getByTestId('profile-edit-cancel')).toBeDisabled();
  expect(screen.getByTestId('profile-photo-change')).toBeDisabled();
  await fireEvent.press(screen.getByTestId('profile-edit-save'));
  expect(fakeBackend.backend.updateProfile).toHaveBeenCalledTimes(1);
  await act(() => {
    useSessionStore.setState({
      user: { ...TEST_USER, uid: 'other' },
      profile: { ...TEST_PROFILE, displayName: 'Other' },
    });
  });
  await act(async () => {
    finish();
  });
  expect(useSessionStore.getState().profile?.displayName).toBe('Other');
  expect(screen.queryByTestId('profile-editor')).not.toBeOnTheScreen();
});
