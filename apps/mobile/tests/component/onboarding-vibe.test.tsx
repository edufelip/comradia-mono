import { within } from '@testing-library/react-native';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { AccessibilityInfo } from 'react-native';
import ValuesScreen from '@/app/(onboarding)/values';
import VibeScreen from '@/app/(onboarding)/vibe';
import { createEmptyDraft, useOnboardingStore } from '@/features/onboarding/onboarding-store';
import { pickPhoto } from '@/features/profile/pick-photo';
import { enUS } from '@/localization/en-US';

/** The portrait's image and initial are hidden from screen readers; its root carries the name. */
const HIDDEN = { includeHiddenElements: true };

let mockColorScheme: 'light' | 'dark' = 'light';

jest.mock('@/hooks/use-color-scheme', () => ({ useColorScheme: () => mockColorScheme }));
jest.mock('@/localization/get-device-locale', () => ({ getDeviceLocale: () => 'en-US' }));
jest.mock('@/features/profile/pick-photo', () => ({ pickPhoto: jest.fn() }));

const mockPickPhoto = pickPhoto as jest.MockedFunction<typeof pickPhoto>;
const store = () => useOnboardingStore.getState();

beforeEach(() => {
  mockColorScheme = 'light';
  mockPickPhoto.mockReset();
  useOnboardingStore.setState(createEmptyDraft());
});

/**
 * `renderRouter` is built for RNTL 13's synchronous render (see docs/testing.md); keep a
 * plain handle instead of awaiting the thenable, which would drop the routing helpers.
 */
async function renderVibe() {
  const result = renderRouter(
    {
      '(onboarding)/vibe': VibeScreen,
      '(onboarding)/values': ValuesScreen,
    },
    { initialUrl: '/vibe' },
  );
  await result;
  return { getPathname: () => result.getPathname() };
}

/** expo-router renders under a concurrent root: state changes only land inside `act`. */
async function press(testID: string) {
  await act(async () => {
    fireEvent.press(screen.getByTestId(testID));
  });
}

async function type(testID: string, text: string) {
  await act(async () => {
    fireEvent.changeText(screen.getByTestId(testID), text);
  });
}

async function blur(testID: string) {
  await act(async () => {
    fireEvent(screen.getByTestId(testID), 'blur');
  });
}

async function toggleUnion() {
  await press('union-toggle');
}

/** Fills everything S2 needs, leaving the union badge off. */
async function fillValidAnswers() {
  await type('onboarding-name', 'Rosa');
  await type('onboarding-birthday', '14031994');
  await press('vibe-bookworm');
  await press('looking-for-everyone');
}

describe('VibeScreen (S2)', () => {
  it('shows step 1 of 3 with no back button, the title, the lede and five vibe cards', async () => {
    await renderVibe();

    expect(screen.getByTestId('onboarding-progress')).toHaveTextContent('Step 1 of 3');
    expect(screen.queryByTestId('onboarding-back')).not.toBeOnTheScreen();
    expect(screen.getByRole('header', { name: enUS['onboarding.vibe.title'] })).toBeOnTheScreen();
    expect(screen.getByText(enUS['onboarding.vibe.lede'])).toBeOnTheScreen();

    for (const vibe of ['outdoorsy', 'bookworm', 'creative', 'community', 'foodie'] as const) {
      expect(screen.getByTestId(`vibe-${vibe}`)).toBeOnTheScreen();
      expect(screen.getByText(enUS[`onboarding.vibe.${vibe}`])).toBeOnTheScreen();
      expect(screen.getByText(enUS[`onboarding.vibe.${vibe}_desc`])).toBeOnTheScreen();
    }
    expect(screen.getByTestId('vibe-bookworm')).toHaveProp('accessibilityRole', 'radio');
  });

  it('keeps Continue disabled until name, birthday, vibe and looking-for are answered', async () => {
    await renderVibe();
    expect(screen.getByTestId('onboarding-continue')).toBeDisabled();

    await type('onboarding-name', 'Rosa');
    expect(screen.getByTestId('onboarding-continue')).toBeDisabled();

    await type('onboarding-birthday', '14031994');
    expect(screen.getByTestId('onboarding-continue')).toBeDisabled();

    await press('vibe-bookworm');
    expect(screen.getByTestId('onboarding-continue')).toBeDisabled();

    await press('looking-for-everyone');
    expect(screen.getByTestId('onboarding-continue')).toBeEnabled();
  });

  it('selects one vibe and one looking-for at a time', async () => {
    await renderVibe();

    await press('vibe-bookworm');
    expect(screen.getByTestId('vibe-bookworm')).toBeChecked();
    expect(screen.getByTestId('vibe-foodie')).not.toBeChecked();

    await press('vibe-foodie');
    expect(screen.getByTestId('vibe-foodie')).toBeChecked();
    expect(screen.getByTestId('vibe-bookworm')).not.toBeChecked();
    expect(store().vibe).toBe('foodie');

    await press('looking-for-women');
    expect(screen.getByTestId('looking-for-women')).toBeChecked();
    await press('looking-for-everyone');
    expect(screen.getByTestId('looking-for-everyone')).toBeChecked();
    expect(screen.getByTestId('looking-for-women')).not.toBeChecked();
    expect(store().lookingFor).toBe('everyone');
  });

  it('reveals the union chips only for members and forgets the union when the badge goes off', async () => {
    await renderVibe();
    expect(screen.queryByTestId('union-apeoesp')).not.toBeOnTheScreen();

    await toggleUnion();
    expect(screen.getByTestId('union-toggle')).toHaveProp('accessibilityRole', 'switch');
    expect(screen.getByTestId('union-toggle')).toHaveProp(
      'accessibilityLabel',
      enUS['onboarding.union.title'],
    );
    expect(screen.getByTestId('union-toggle')).toBeChecked();
    expect(screen.getByTestId('union-apeoesp')).toBeOnTheScreen();

    await press('union-apeoesp');
    expect(screen.getByTestId('union-apeoesp')).toBeChecked();
    expect(store().union).toBe('apeoesp');

    await toggleUnion();
    expect(screen.getByTestId('union-toggle')).not.toBeChecked();
    expect(screen.queryByTestId('union-apeoesp')).not.toBeOnTheScreen();
    expect(store().unionMember).toBe(false);
    expect(store().union).toBeNull();
  });

  it('announces how to continue only while the badge is on without a union', async () => {
    const announce = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibility')
      .mockImplementation(() => {});
    const hint = 'Choose a union or turn off the badge.';
    const router = await renderVibe();
    await fillValidAnswers();
    expect(screen.queryByText(hint)).not.toBeOnTheScreen();
    expect(screen.getByTestId('onboarding-continue')).toBeEnabled();

    await toggleUnion();
    expect(screen.getByRole('alert')).toHaveTextContent(hint);
    expect(screen.getByText(hint)).toHaveProp('accessibilityLiveRegion', 'polite');
    expect(announce).toHaveBeenCalledWith(hint);
    expect(screen.getByTestId('onboarding-continue')).toBeDisabled();

    await toggleUnion();
    expect(screen.queryByText(hint)).not.toBeOnTheScreen();
    expect(screen.getByTestId('onboarding-continue')).toBeEnabled();

    await toggleUnion();
    await press('union-seesp');
    expect(screen.queryByText(hint)).not.toBeOnTheScreen();
    expect(screen.getByTestId('onboarding-continue')).toBeEnabled();
    await press('onboarding-continue');
    expect(router.getPathname()).toBe('/values');
    await press('onboarding-back');
    expect(router.getPathname()).toBe('/vibe');
    expect(screen.getByTestId('union-seesp')).toBeChecked();
    expect(screen.getByTestId('onboarding-continue')).toBeEnabled();
    expect(screen.queryByText(hint)).not.toBeOnTheScreen();
    expect(announce).toHaveBeenCalledTimes(2);
  });

  it('masks the birthday as DD/MM/YYYY while it is typed', async () => {
    await renderVibe();

    await type('onboarding-birthday', '14031994');

    expect(screen.getByTestId('onboarding-birthday')).toHaveProp('value', '14/03/1994');
    expect(store().birthDateInput).toBe('14/03/1994');
  });

  it('explains an under-18 birthday once the field is left', async () => {
    await renderVibe();

    await type('onboarding-name', 'Rosa');
    await type('onboarding-birthday', '01/01/2020');
    expect(screen.queryByText(enUS['onboarding.error.too_young'])).not.toBeOnTheScreen();

    await blur('onboarding-birthday');

    expect(screen.getByText(enUS['onboarding.error.too_young'])).toBeOnTheScreen();
    expect(screen.getByTestId('onboarding-continue')).toBeDisabled();
  });

  it('explains a birthday that is not a real date', async () => {
    await renderVibe();

    await type('onboarding-name', 'Rosa');
    await type('onboarding-birthday', '31042000');
    await blur('onboarding-birthday');

    expect(screen.getByText(enUS['onboarding.error.birth_date_invalid'])).toBeOnTheScreen();
  });

  it('asks for a first name once an empty field is left', async () => {
    await renderVibe();

    await blur('onboarding-name');

    expect(screen.getByText(enUS['onboarding.error.name_required'])).toBeOnTheScreen();
  });

  it('shows the birthday hint while the date is still valid', async () => {
    await renderVibe();

    expect(screen.getByText(enUS['onboarding.basics.birthday_hint'])).toBeOnTheScreen();
  });

  it('goes to the values step with the finished answers', async () => {
    const router = await renderVibe();
    await fillValidAnswers();

    await press('onboarding-continue');

    expect(router.getPathname()).toBe('/values');
    expect(store().vibe).toBe('bookworm');
  });

  it('shows the picked photo and turns the button into Change photo', async () => {
    mockPickPhoto.mockResolvedValueOnce('file:///tmp/me.jpg');
    await renderVibe();
    expect(screen.getByTestId('onboarding-photo-pick')).toHaveTextContent(enUS['photo.add']);

    await press('onboarding-photo-pick');

    expect(store().photoUri).toBe('file:///tmp/me.jpg');
    expect(screen.getByTestId('onboarding-photo-image', HIDDEN)).toBeOnTheScreen();
    expect(screen.getByTestId('onboarding-photo-pick')).toHaveTextContent(enUS['photo.change']);
    expect(screen.getByTestId('onboarding-photo-remove')).toBeOnTheScreen();
  });

  it('keeps the photo empty when the picker is cancelled', async () => {
    mockPickPhoto.mockResolvedValueOnce(null);
    await renderVibe();

    await press('onboarding-photo-pick');

    expect(store().photoUri).toBeNull();
    expect(screen.queryByTestId('onboarding-photo-image', HIDDEN)).not.toBeOnTheScreen();
    expect(screen.getByTestId('onboarding-photo-pick')).toHaveTextContent(enUS['photo.add']);
    expect(screen.queryByTestId('onboarding-photo-error')).not.toBeOnTheScreen();
  });

  for (const outcome of ['cancelled', 'denied'] as const) {
    it(`keeps the portrait and answers when a replacement is ${outcome}`, async () => {
      const router = await renderVibe();
      await fillValidAnswers();
      const original = 'file:///tmp/original.jpg';
      mockPickPhoto.mockResolvedValueOnce(original);
      await press('onboarding-photo-pick');
      const draft = { ...store() };

      if (outcome === 'denied') {
        mockPickPhoto.mockRejectedValueOnce(new Error('Media library access denied'));
      } else {
        mockPickPhoto.mockResolvedValueOnce(null);
      }
      await press('onboarding-photo-pick');

      expect(mockPickPhoto).toHaveBeenCalledTimes(2);
      expect(store()).toEqual(draft);
      expect(screen.getByTestId('onboarding-photo-image', HIDDEN).props.source).toEqual([
        { uri: original },
      ]);
      if (outcome === 'denied') {
        expect(screen.getByTestId('onboarding-photo-error')).toHaveTextContent(enUS['photo.error']);
      } else {
        expect(screen.queryByTestId('onboarding-photo-error')).toBeNull();
      }
      await press('onboarding-continue');
      expect(router.getPathname()).toBe('/values');
      expect(store().photoUri).toBe(original);
    });
  }

  it('clears a failed replacement message when the old photo is removed', async () => {
    mockPickPhoto.mockResolvedValueOnce('file:///tmp/me.jpg');
    await renderVibe();
    await press('onboarding-photo-pick');

    mockPickPhoto.mockRejectedValueOnce(new Error('picker broke'));
    await press('onboarding-photo-pick');
    expect(screen.getByTestId('onboarding-photo-error')).toBeOnTheScreen();
    const photo = screen.getByTestId('onboarding-photo-motion');
    await press('onboarding-photo-remove');
    expect(within(photo).getByTestId('onboarding-photo-pick')).toHaveTextContent(enUS['photo.add']);
    expect(screen.queryByTestId('onboarding-photo-error')).toBeNull();

    expect(store().photoUri).toBeNull();
    expect(screen.queryByTestId('onboarding-photo-image', HIDDEN)).not.toBeOnTheScreen();
    expect(screen.queryByTestId('onboarding-photo-remove')).not.toBeOnTheScreen();
  });

  it('explains a failed pick and clears the error on the next attempt', async () => {
    mockPickPhoto.mockRejectedValueOnce(new Error('picker broke'));
    await renderVibe();

    await press('onboarding-photo-pick');

    expect(screen.getByTestId('onboarding-photo-error')).toHaveTextContent(enUS['photo.error']);
    expect(screen.getByRole('alert')).toBeOnTheScreen();

    mockPickPhoto.mockResolvedValueOnce('file:///tmp/me.jpg');
    await press('onboarding-photo-pick');

    expect(screen.queryByTestId('onboarding-photo-error')).not.toBeOnTheScreen();
    expect(screen.getByTestId('onboarding-photo-image', HIDDEN)).toBeOnTheScreen();
  });

  it('does not require a photo to continue', async () => {
    await renderVibe();
    await fillValidAnswers();

    expect(store().photoUri).toBeNull();
    expect(screen.getByTestId('onboarding-continue')).toBeEnabled();
  });

  it('renders in the dark scheme', async () => {
    mockColorScheme = 'dark';

    await renderVibe();

    expect(screen.getByRole('header', { name: enUS['onboarding.vibe.title'] })).toBeOnTheScreen();
    expect(screen.getByTestId('vibe-outdoorsy')).toBeOnTheScreen();
  });
});
