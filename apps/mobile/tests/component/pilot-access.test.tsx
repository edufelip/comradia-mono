import { within } from '@testing-library/react-native';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { useSessionStore } from '@/features/auth/session-store';
import { pauseNotificationSession } from '@/features/notifications/notifications';
import { enUS } from '@/localization/en-US';
import { backend } from '@/services/backend';
import { TEST_USER } from './mocks/backend';

jest.mock('expo-font', () => ({
  ...jest.requireActual('expo-font'),
  useFonts: () => [true, null],
}));
jest.mock('@/features/auth/use-session-sync', () => ({ useSessionSync: jest.fn() }));
jest.mock('@/localization/get-device-locale', () => ({ getDeviceLocale: () => 'en-US' }));
jest.mock('@/constants/legal', () => ({
  LEGAL_URLS: {
    terms: 'https://example.org/terms',
    privacy: 'https://example.org/privacy',
    support: 'https://example.org/support',
  },
}));
jest.mock('@/services/backend', () => ({
  backend: { signOut: jest.fn(), deleteRestrictedAccount: jest.fn() },
}));

const remove = jest.mocked(backend.deleteRestrictedAccount);
const signOut = jest.mocked(backend.signOut);
const press = (id: string) => fireEvent.press(screen.getByTestId('pilot-' + id));

beforeEach(async () => {
  remove.mockReset().mockResolvedValue(undefined);
  signOut.mockReset().mockResolvedValue(undefined);
  useSessionStore.setState({ status: 'restricted', user: TEST_USER });
  await renderRouter('app', { initialUrl: '/discover' });
});

it('replaces member deep links with invitation guidance and support', async () => {
  expect(pauseNotificationSession).toHaveBeenCalled();
  expect(screen.getByTestId('pilot-restricted')).toBeOnTheScreen();
  expect(screen.getByRole('header', { name: enUS['pilot.title'] })).toBeOnTheScreen();
  expect(screen.getByText(enUS['pilot.body'])).toBeOnTheScreen();
  expect(screen.getByText(enUS['pilot.switch'])).toBeOnTheScreen();
  expect(screen.getByTestId('pilot-support')).toBeOnTheScreen();
  expect(screen.queryByTestId('discover-screen')).toBeNull();
  signOut.mockRejectedValueOnce(new Error());
  await press('sign-out');
  expect(await screen.findByText(enUS['profile.sign_out.error'])).toBeOnTheScreen();
  await press('sign-out');
  expect(signOut).toHaveBeenCalledTimes(2);
  expect(screen.getByTestId('pilot-delete')).toBeDisabled();
});

it('requires confirmation, allows cancellation and locks actions during deletion', async () => {
  const actions = within(screen.getByTestId('pilot-delete-motion'));
  await press('delete');
  expect(actions.getByTestId('pilot-delete-confirm')).toBeEnabled();
  await press('delete-cancel');
  expect(actions.getByTestId('pilot-delete')).toBeEnabled();
  expect(remove).not.toHaveBeenCalled();
  await press('delete');
  remove.mockReturnValueOnce(new Promise(() => {}));
  await press('delete-confirm');
  expect(remove).toHaveBeenCalledTimes(1);
  expect(remove).toHaveBeenCalledWith(TEST_USER.uid);
  for (const id of ['delete-confirm', 'delete-cancel', 'sign-out'])
    expect(screen.getByTestId('pilot-' + id)).toBeDisabled();
});

it.each([
  ['auth/requires-recent-login', 'profile.delete.reauth'],
  ['auth/network-request-failed', 'profile.delete.error'],
] as const)('recovers from %s', async (code, key) => {
  remove.mockRejectedValueOnce({ code });
  await press('delete');
  await press('delete-confirm');
  expect(await screen.findByText(enUS[key])).toBeOnTheScreen();
  expect(screen.getByTestId('pilot-sign-out')).toBeEnabled();
  expect(screen.queryByTestId('pilot-delete-confirm')).toBeNull();
});

it('discards confirmation when the account changes', async () => {
  await press('delete');
  await act(async () => {
    useSessionStore.setState({ user: { ...TEST_USER, uid: 'another' } });
  });
  expect(screen.queryByTestId('pilot-delete-confirm')).toBeNull();
  expect(remove).not.toHaveBeenCalled();
});
