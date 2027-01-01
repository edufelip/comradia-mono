import { fireEvent, render, screen } from '@testing-library/react-native';
import * as Reanimated from 'react-native-reanimated';
import { LegalDrafts } from '@/features/auth/components/LegalDrafts';

let mockVariant = 'dev';
let mockLocale = 'en-US';
jest.mock('expo-constants', () => ({
  get expoConfig() {
    return {
      extra: {
        appVariant: mockVariant,
        legalDrafts: {
          en: { terms: 'Draft terms', privacy: 'Draft policy' },
          pt: { terms: 'Termos em revisão', privacy: 'Política em revisão' },
        },
      },
    };
  },
}));
jest.mock('@/localization', () => ({
  useTranslation: () => ({ locale: mockLocale, t: (key: string) => key }),
}));

it('opens and dismisses the draft without navigating away', async () => {
  await render(<LegalDrafts scheme="dark" />);
  await fireEvent.press(screen.getByTestId('draft-terms'));
  expect(screen.getByTestId('legal-sheet-modal')).toHaveProp(
    'accessibilityLabel',
    'auth.terms_link',
  );
  expect(screen.getByText('Draft terms')).toBeOnTheScreen();
  const timing = jest.spyOn(Reanimated, 'withTiming');
  await fireEvent.press(screen.getByTestId('legal-sheet-close'));
  expect(timing).toHaveBeenCalledWith(
    0,
    expect.objectContaining({ duration: 120 }),
    expect.any(Function),
  );
  timing.mockRestore();
  expect(screen.queryByText('Draft terms')).toBeNull();
});

it('shows the Portuguese policy alone at consent', async () => {
  mockLocale = 'pt-BR';
  await render(<LegalDrafts scheme="light" privacyOnly />);
  expect(screen.queryByTestId('draft-terms')).toBeNull();
  await fireEvent.press(screen.getByTestId('draft-privacy'));
  expect(screen.getByTestId('legal-sheet-modal')).toHaveProp(
    'accessibilityLabel',
    'onboarding.consent.privacy_link',
  );
  expect(screen.getByText('Política em revisão')).toBeOnTheScreen();
});

it('never offers draft documents in production', async () => {
  mockVariant = 'prod';
  await render(<LegalDrafts scheme="light" />);
  expect(screen.getByText('auth.legal_unavailable')).toBeOnTheScreen();
  expect(screen.queryByTestId('draft-privacy')).toBeNull();
});
