import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { DsStateFade } from '@/components/ds/motion/DsStateFade';
import { DsPillButton } from '@/components/ds/primitives/DsPillButton';
import { DsScreen } from '@/components/ds/primitives/DsScreen';
import { DsSpace, DsTypography, getDsTheme } from '@/constants/design-system';
import { pauseNotificationSession } from '@/features/notifications/notifications';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTranslation } from '@/localization';
import { backend } from '@/services/backend';
import { toBackendError } from '@/services/backend/errors';
import { LegalLinks } from './components/LegalLinks';
import { useSessionStore } from './session-store';

type Action = 'signOut' | 'delete';
type Failure = 'profile.sign_out.error' | 'profile.delete.error' | 'profile.delete.reauth';

export function PilotAccessView() {
  const user = useSessionStore((s) => s.user);
  // The restricted view replaces the navigator and its notification bridge.
  useEffect(() => {
    void pauseNotificationSession().catch(() => undefined);
  }, []);
  return user ? <RestrictedAccount key={user.uid} uid={user.uid} /> : null;
}

function RestrictedAccount({ uid }: { uid: string }) {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const { color } = getDsTheme(scheme);
  const { t } = useTranslation();
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState<Action | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const locked = useRef(false);

  async function run(action: Action) {
    const session = useSessionStore.getState();
    if (locked.current || session.status !== 'restricted' || session.user?.uid !== uid) return;
    locked.current = true;
    setPending(action);
    setFailure(null);
    try {
      if (action === 'delete') await backend.deleteRestrictedAccount(uid);
      else await backend.signOut();
      // Auth observation replaces this view. Keep actions locked until then.
    } catch (error) {
      locked.current = false;
      setPending(null);
      setConfirming(false);
      setFailure(
        action === 'signOut'
          ? 'profile.sign_out.error'
          : toBackendError(error).code === 'requires_recent_login'
            ? 'profile.delete.reauth'
            : 'profile.delete.error',
      );
    }
  }

  const button = { scheme, disabled: pending !== null } as const;
  const body = [DsTypography.body, { color: color.textSecondary }];
  return (
    <DsScreen
      scheme={scheme}
      withBlobs
      contentWidth="form"
      contentContainerStyle={styles.root}
      testID="pilot-restricted"
    >
      <Text accessibilityRole="header" style={[DsTypography.title, { color: color.textPrimary }]}>
        {t('pilot.title')}
      </Text>
      <Text style={body}>{t('pilot.body')}</Text>
      <Text style={body}>{t('pilot.switch')}</Text>
      {failure && (
        <DsStateFade enter stateKey={failure}>
          <Text
            accessibilityRole="alert"
            accessibilityLiveRegion="assertive"
            style={[DsTypography.body, { color: color.danger }]}
          >
            {t(failure)}
          </Text>
        </DsStateFade>
      )}
      <DsPillButton
        {...button}
        label={t('session.error.sign_out')}
        loading={pending === 'signOut'}
        onPress={() => void run('signOut')}
        testID="pilot-sign-out"
      />
      <LegalLinks scheme={scheme} screen="pilot" />
      <DsStateFade style={{ gap: DsSpace.md }} stateKey={confirming} testID="pilot-delete-motion">
        {confirming ? (
          <>
            <Text
              accessibilityRole="header"
              style={[DsTypography.cardTitle, { color: color.textPrimary }]}
            >
              {t('profile.delete.title')}
            </Text>
            <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={body}>
              {t('profile.delete.body')}
            </Text>
            <DsPillButton
              {...button}
              label={t('profile.delete.cancel')}
              variant="secondary"
              onPress={() => setConfirming(false)}
              testID="pilot-delete-cancel"
            />
            <DsPillButton
              {...button}
              label={t('profile.delete.confirm')}
              variant="outline"
              contentColor={color.danger}
              loading={pending === 'delete'}
              onPress={() => void run('delete')}
              testID="pilot-delete-confirm"
            />
          </>
        ) : (
          <DsPillButton
            {...button}
            label={t('profile.delete_account')}
            variant="outline"
            contentColor={color.danger}
            onPress={() => {
              setFailure(null);
              setConfirming(true);
            }}
            testID="pilot-delete"
          />
        )}
      </DsStateFade>
    </DsScreen>
  );
}

const styles = StyleSheet.create({
  root: { flexGrow: 1, gap: DsSpace.md, justifyContent: 'center', padding: DsSpace.xl },
});
