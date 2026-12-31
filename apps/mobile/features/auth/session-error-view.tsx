import { StyleSheet, Text } from 'react-native';

import { DsPillButton } from '@/components/ds/primitives/DsPillButton';
import { DsScreen } from '@/components/ds/primitives/DsScreen';
import { DsSpace, DsTypography, getDsTheme } from '@/constants/design-system';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTranslation } from '@/localization';
import { backend } from '@/services/backend';

import { useSessionStore } from './session-store';

/** Shown when the user is signed in but their profile couldn't be read. */
export function SessionErrorView() {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const ds = getDsTheme(scheme);
  const { t } = useTranslation();
  // Retry the entire access check. A cached profile is never a substitute for a grant.
  const retryCount = useSessionStore((state) => state.retry);
  const retry = () =>
    useSessionStore.setState((state) =>
      state.status === 'error' ? { retry: state.retry + 1 } : state,
    );

  return (
    <DsScreen
      scheme={scheme}
      contentWidth="form"
      contentContainerStyle={styles.root}
      transitionKey={retryCount}
      testID="session-error"
    >
      <Text
        accessibilityRole="header"
        style={[DsTypography.title, { color: ds.color.textPrimary }]}
      >
        {t('session.error.title')}
      </Text>
      <Text
        accessibilityRole="alert"
        style={[DsTypography.body, { color: ds.color.textSecondary }]}
      >
        {t('session.error.body')}
      </Text>
      <DsPillButton
        label={t('session.error.retry')}
        onPress={retry}
        scheme={scheme}
        testID="session-error-retry"
      />
      <DsPillButton
        label={t('session.error.sign_out')}
        onPress={() => backend.signOut().catch(() => undefined)}
        scheme={scheme}
        testID="session-error-sign-out"
        variant="ghost"
      />
    </DsScreen>
  );
}

const styles = StyleSheet.create({
  root: { flexGrow: 1, gap: DsSpace.md, justifyContent: 'center', padding: DsSpace.xl },
});
